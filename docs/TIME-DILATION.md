# Time dilation model (v0.1)

The vision's rule: too many active scripts, or one script running over its declared
budget, causes **time dilation** (the script's effective tick rate slows down) instead
of a hard failure (kill, suspend, refuse). This doc defines the actual formula, not just
that sentence. `src/dilation.mjs` implements it; `src/validator.mjs` exposes a
`simulateDilation()` helper the reference validator uses to sanity-check a script's
declared budget is at least internally consistent.

## Inputs

Per script, every tick the host measures:

- `cpuMsUsed` — actual CPU time the script's tick took, milliseconds.
- `memoryKBUsed` — actual resident memory the script is holding, kilobytes.

Against the script's declared budget (`docs/FORMAT.md`'s `budget` block):

- `cpuMsPerTick` — declared CPU budget per tick.
- `memoryKB` — declared memory budget.
- `tickHz` — desired tick rate at full compliance.

Both measured values are smoothed with an exponential moving average (EWMA, `alpha =
0.2`) before computing pressure, so one single-tick spike doesn't yank the tick rate
around — dilation responds to sustained overrun, not noise:

```
ewma_cpu[t]  = alpha * cpuMsUsed[t]    + (1 - alpha) * ewma_cpu[t-1]
ewma_mem[t]  = alpha * memoryKBUsed[t] + (1 - alpha) * ewma_mem[t-1]
```

(`ewma_cpu[0]`/`ewma_mem[0]` seed from the first real sample, not zero, so a script
doesn't get artificially throttled on its very first tick.)

## Per-script pressure and dilation

```
cpuPressure = ewma_cpu / budget.cpuMsPerTick
memPressure = ewma_mem / budget.memoryKB
pressure    = max(cpuPressure, memPressure)

if pressure <= 1.0:
    dilation = 1.0                      # full speed, within budget
else:
    dilation = min(pressure ^ 2, maxDilation)   # quadratic backoff past budget
```

`maxDilation` is a host-configured ceiling (default **16**) — the slowest a single
script is ever throttled to, relative to its own declared `tickHz`. This guarantees a
script is never driven effectively to zero: at `dilation = 16` a script asking for
`tickHz = 10` still ticks at `10/16 ≈ 0.625 Hz`, roughly once every 1.6 seconds, rather
than stalling outright.

The quadratic (`pressure^2`) is deliberate: a script running 2x its budget loses 4x its
tick rate, so a script trivially over budget is nudged hard without yet hitting the
ceiling, while one running merely 10% over (`pressure = 1.1`) only loses ~21% of its
rate — proportionate, not a cliff.

```
effectiveTickHz       = budget.tickHz / dilation
effectiveTickIntervalMs = 1000 / effectiveTickHz
```

## Host-wide pressure (too many active scripts)

Per-script dilation alone doesn't cover "too many active scripts" collectively
exceeding a sim host's real capacity even though each individual script is within its
own declared budget. The host tracks its own aggregate pressure per simulation tick
window:

```
hostPressure = sum(ewma_cpu for every active script) / hostCpuCapacityMsPerTick

if hostPressure <= 1.0:
    hostDilation = 1.0
else:
    hostDilation = min(hostPressure ^ 1.5, maxHostDilation)   # default maxHostDilation = 8
```

The host-wide exponent (1.5) is gentler than the per-script one (2) on purpose — an
individual misbehaving script should feel its own overrun sharply, but a host simply
running *many compliant* scripts should degrade more gracefully across all of them
rather than punishing any one disproportionately.

## Combining the two

A script's actual tick interval is driven by whichever pressure (its own, or the host's
shared load) is currently worse:

```
finalDilation         = max(scriptDilation, hostDilation)
finalTickIntervalMs   = (1000 / budget.tickHz) * finalDilation
```

This is time *dilation*, not suspension: a script never stops ticking, it just ticks
less often, directly matching the vision's "slower script time... instead of failures."

## Recovery

Dilation is symmetric and automatic, not a one-way penalty: as `ewma_cpu`/`ewma_mem`
(or host-wide load) fall back under budget over subsequent ticks, `pressure` drops below
1.0 again and `dilation` returns to `1.0` on its own — no explicit "reset" action, no
manual host intervention, and no permanent penalty for a script that had one busy
period and then behaved.

## Worked example

A door script declares `cpuMsPerTick: 2, tickHz: 10` (so normally ticks every 100ms).
It briefly does heavier work opening/closing and its `ewma_cpu` settles at 5ms (2.5x
budget):

```
cpuPressure = 5 / 2 = 2.5
dilation    = min(2.5^2, 16) = 6.25
effectiveTickHz        = 10 / 6.25 = 1.6
effectiveTickIntervalMs = 625ms
```

It keeps running, just checking for new touches roughly every 0.6s instead of every
0.1s, until its workload settles back down and `ewma_cpu` drops toward 2ms again.

## What the reference validator checks (not full simulation)

`src/dilation.mjs`'s `simulateDilation(budget, samples)` runs the exact formulas above
over a list of hypothetical `{ cpuMsUsed, memoryKBUsed }` samples and returns the
resulting `effectiveTickHz` trajectory. The CLI/test suite use it to demonstrate the
model against each example script's declared budget with a synthetic overrun, not to
claim a real running engine — there is no live tick loop in this repo yet, only the
formula and its demonstration.
