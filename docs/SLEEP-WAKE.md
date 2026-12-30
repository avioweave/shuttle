# Sleep / wake with state persistence (v0.1 extension)

A script should be able to voluntarily enter a sleep mode that serializes its full
state, stops consuming its CPU/memory budget while asleep, and resumes **exactly**
where it left off on a wake trigger. This is a deeper mechanism than time-dilation or
low-power mode (both of which keep a script ticking, just more slowly) — a sleeping
script consumes **zero** budget until it wakes.

## Wake trigger options

| trigger | meaning |
|---|---|
| `message` | an incoming message (any of the four channels in `docs/MESSAGING.md`) wakes the script |
| `scheduled-time` | a specific future timestamp (`wakeAtMs`) wakes the script automatically |
| `manual` | only an explicit host action wakes the script — never a self-check; this is deliberately the one trigger `shouldWake()` never resolves true for on its own |

A script declares exactly one wake trigger per sleep cycle (it can choose a different
one the next time it sleeps). `message` and `scheduled-time` are both legitimate to
combine conceptually (a script could re-enter sleep with a new trigger after waking),
but a single sleep snapshot carries one `wake` config at a time.

## Declaring opt-in

A top-level `sleepWake` field, mirroring `docs/LOW-POWER-MODE.md`'s opt-in shape:

```json
{ "sleepWake": true }
```

```json
{ "sleepWake": { "optIn": true, "idleTimeoutMs": 300000 } }
```

| field | type | notes |
|---|---|---|
| `optIn` | boolean | whether this script may voluntarily sleep at all |
| `idleTimeoutMs` | number > 0, optional | how long the script may sit idle before it decides to sleep on its own (a script-side policy value, not enforced by the host) |

## The state-serialization contract

What must round-trip through a sleep/wake cycle, byte for byte:

| field | contents |
|---|---|
| `variables` | every declared script variable the author wants preserved across sleep |
| `pendingTimers` | any timers that were in flight (not yet fired) when the script went to sleep — rescheduled relative to the original trigger time on wake, not lost |
| `pendingSecretReads` | any outstanding reads of a declared secret/variable (`docs/SECRETS-AND-VARS.md`) that hadn't resolved yet when the script slept |
| `sleptAt` | the timestamp the script went to sleep, so wake-time logic (e.g. "how long was I asleep") has a reference point |
| `wake` | the wake trigger config that will end this sleep |

`src/sleep.mjs`'s `serializeSleepState(state)` produces a plain JSON string from these
fields (so any host storage mechanism — a file, a database row, a key-value store — can
hold it with no special handling); `restoreSleepState(serialized)` parses it back into
the same shape. Both throw if the `wake` config is missing or has an unrecognized
`trigger`, so a malformed snapshot is caught at restore time rather than silently
producing a script with no way to ever wake.

## Deciding when to wake

`shouldWake(wakeConfig, { now, incomingMessage })`:

- `trigger: "scheduled-time"` — true once `now >= wakeConfig.wakeAtMs`.
- `trigger: "message"` — true the moment an `incomingMessage` is present.
- `trigger: "manual"` — **always false** from this function; a manually-woken script is
  woken by an explicit host action outside this check entirely, by design (so a script
  that opted into `manual` wake can't be accidentally woken by some other heuristic).

## Worked example

`examples/idle-sign-sleeper.shuttle.json` opts into `sleepWake: { optIn: true,
idleTimeoutMs: 60000 }` — a sign script that sleeps after 60 seconds of no touches, and
wakes on **either** a scheduled daily refresh time or an incoming touch message
(demonstrated as two separate sleep cycles, one per trigger, in the test below — a
single sleep snapshot still carries one `wake` config at a time per the contract above).

`test/sleep.test.mjs` round-trips a realistic snapshot (non-trivial `variables`, one
in-flight `pendingTimers` entry, one `pendingSecretReads` entry) through
`serializeSleepState()`/`restoreSleepState()` and asserts every field matches exactly
after the round trip, then verifies `shouldWake()` for both the `scheduled-time` and
`message` triggers used by the example script, and confirms `manual` never self-wakes.
