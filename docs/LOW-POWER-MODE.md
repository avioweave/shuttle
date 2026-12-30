# Low-power / degraded-operation mode (v0.1 extension)

`docs/TIME-DILATION.md` already covers CPU/memory budget pressure forcing a tick-rate
throttle on every script, whether it wants it or not. This doc adds a second,
**voluntary** tier on top: an explicit, scripter-**opted-in** low-power signal a host
can send when it's overloaded, which an opted-in script may respond to by reducing its
*own* operation frequency beyond whatever time-dilation already forced — e.g. checking
mail/polling less often, skipping non-critical timer events.

## This is additive, not a replacement

**Time dilation always applies, to every script, opted in or not** — that mechanism is
unconditional and unaffected by anything in this doc. Low-power mode is a second,
independent, opt-in lever:

- A script that does **not** declare `lowPower` just keeps running at whatever tick rate
  time-dilation's EWMA-pressure model already gives it. Nothing changes for it; it isn't
  penalized for not opting in.
- A script that **does** opt in gets an *additional* multiplier applied on top of the
  time-dilation-adjusted interval, but **only while the host is actively signalling
  low-power** — the moment the signal clears, the script runs at whatever time-dilation
  alone would give it, same as always.

## Declaring opt-in

A top-level `lowPower` field, bare boolean shorthand or an explicit object:

```json
{ "lowPower": true }
```

```json
{ "lowPower": { "optIn": true, "pollMultiplier": 6 } }
```

| field | type | notes |
|---|---|---|
| `optIn` | boolean | whether this script responds to the low-power signal at all |
| `pollMultiplier` | number >= 1 | how much further to widen the effective tick interval while the signal is active; defaults to `4` |

The bare-boolean shorthand `true` is equivalent to `{ "optIn": true, "pollMultiplier": 4
}`; `false` is equivalent to not declaring `lowPower` at all.

## Applying the signal

`src/low-power.mjs`'s `applyLowPowerSignal(effectiveTickIntervalMs, lowPowerConfig,
signalActive)` takes the **already time-dilation-adjusted** interval
(`docs/TIME-DILATION.md`'s `finalTickInterval()` output) and multiplies it further, only
when both `lowPowerConfig.optIn` is true and `signalActive` is true:

```js
applyLowPowerSignal(625 /* ms, from time-dilation */, { optIn: true, pollMultiplier: 6 }, true)
// => 3750  (625 * 6)

applyLowPowerSignal(625, { optIn: true, pollMultiplier: 6 }, false)
// => 625  (signal not active -- unchanged)

applyLowPowerSignal(625, null, true)
// => 625  (script never opted in -- unchanged regardless of the signal)
```

## What the reference validator checks

`src/low-power.mjs`'s `validateLowPowerConfig(lowPower)` checks the manifest shape
(bare boolean, or `{ optIn: boolean, pollMultiplier?: number >= 1 }`);
`src/validator.mjs`'s `validateScript()` calls this automatically for any script
declaring a top-level `lowPower` field, and returns the normalized config on the
validation result.

## Worked example

`examples/mailbox-poller.shuttle.json` declares `lowPower: { optIn: true,
pollMultiplier: 8 }` and polls for new mail on every tick under normal conditions. Its
documented handler behavior:

- **Signal inactive** (the common case): polls mail at whatever interval time-dilation
  currently gives it — unaffected by anything in this doc.
- **Signal active**: widens its own poll interval by `8x` on top of whatever
  time-dilation already forced, so a script that would otherwise poll every 100ms
  (full speed) polls roughly every 800ms while the host is overloaded, cooperatively
  easing off further than the mandatory throttle alone would have required.

`test/low-power.test.mjs` verifies the manifest validates, and that
`applyLowPowerSignal()` produces the documented widened interval only while the signal
is active, leaving a non-opted-in script's interval untouched under the same signal.
