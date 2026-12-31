# AvioWeave Shuttle

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


Name confirmed by Lewis (2026-12-29). Scoped to the AvioWeave namespace rather than a bare
standalone brand — every short dictionary-word candidate checked for a wider standalone name
(Loom, Spool, Sley, Vow, Behest, Thrum, Batten, Selvage) turned out to already be a real
programming language or AI-agent tool as of late 2026, so "AvioWeave Shuttle" it is.

AvioWeave Shuttle: an object scripting language for sim/asset scripters — a declared-intent format,
not directly-executed code.

Part of the [AvioWeave](https://github.com/avioweave) family. Tracked issues:
[avioweave/avioweave#9-#13](https://github.com/avioweave/avioweave/issues?q=is%3Aissue+%5BShuttle%5D).

**[Live demo: validate a script and simulate a host's load decision](https://avioweave.github.io/shuttle/)**
— pick one of the 9 real `examples/*.shuttle.json` scripts (or one of the 6 deliberately
malformed `test/fixtures/invalid/` ones, or paste your own), run the real
`validateScript()` against it, and toggle a hypothetical host's feature policy to see
the real `decideHostLoad()` result (full / degraded / rejected). This demonstrates the
**manifest/negotiation layer only** — there is still no live tick loop, sandboxed script
interpreter, or transport implementation, same as the rest of this README.

## Vision
What LSL was to Second Life objects, redesigned so hosts and clients are free to parse,
compile, or run a script however they choose — a script is a packaged declaration of intent,
never code that runs as-is. Each script declares which engine features it needs, marked
required or optional, so a host can run a degraded version instead of refusing it outright;
a sim host can also cap which features it allows at all. Scripts carry CPU/memory budgets;
too many active scripts cause time dilation (slower script time) instead of failures.
Covers object messaging same-sim, cross-sim, and over HTTP, plus client-side object-to-object
messaging (new — SL never had this). Default posture: client-side execution only for static,
self-hosted sims; a host opts in to server-side processing and can restrict it further.

## Design docs (first concrete pass)

| doc | covers |
|---|---|
| [`docs/LANGUAGE-CHOICE.md`](docs/LANGUAGE-CHOICE.md) | **Confirmed by Lewis.** A constrained, ECMAScript-based subset over plain full JS, a from-scratch declarative format, Blood, and Rust — plus a precise note on the real (and minor) JavaScript-trademark vs. ECMAScript-standard distinction. |
| [`docs/FORMAT.md`](docs/FORMAT.md) | The actual script package format: metadata, a features block (required/optional per feature id), CPU/memory budget, and a JSON Schema. |
| [`docs/TIME-DILATION.md`](docs/TIME-DILATION.md) | The concrete formula mapping budget overrun → tick-rate throttle (EWMA pressure, quadratic per-script backoff, host-wide aggregate pressure), not just the vision sentence restated. |
| [`docs/MESSAGING.md`](docs/MESSAGING.md) | The four messaging channels (same-sim, cross-sim, HTTP, client-to-client) as a protocol sketch: envelope shape, addressing, and availability by host posture. |
| [`docs/FORWARD-COMPAT.md`](docs/FORWARD-COMPAT.md) | Graceful feature evolution: a script can depend on an optional feature at a declared minimum version and keep working, degraded, on hosts that haven't shipped it yet — zero recompile step, since scripts are data. |
| [`docs/CRYPTO.md`](docs/CRYPTO.md) | Built-in hashing/KDF/symmetric/asymmetric primitives as host-provided capabilities (never scripter-reimplemented, unlike LSL's hand-ported XTEA), with a versioned algorithm-preference negotiation that never silently falls back to a deprecated algorithm. |
| [`docs/SECRETS-AND-VARS.md`](docs/SECRETS-AND-VARS.md) | Scoped (client / script-instance / host) x access-mode (read-only / read-write / write-only) secrets and variables, declared like feature flags, with write-only covering "set but never read back." |
| [`docs/LOW-POWER-MODE.md`](docs/LOW-POWER-MODE.md) | A scripter-opted-in cooperative low-power signal layered on top of time-dilation — a script may widen its own poll interval further when the host signals overload, strictly additive, never a replacement for mandatory time-dilation. |
| [`docs/SLEEP-WAKE.md`](docs/SLEEP-WAKE.md) | Voluntary sleep with full state serialization (variables, in-flight timers, pending secret reads) and resume-exactly-where-it-left-off wake triggers (message, scheduled time, or manual/host-triggered). |

The language choice is now **confirmed**, not a pending recommendation — everything else
above (format, budgets, messaging, and the five newer specs) is written to hold regardless,
since the manifest layer is pure data independent of what the script body turns out to be.

## Reference validator (working proof of concept)

`src/` is a minimal, dependency-free JS validator for the format in `docs/FORMAT.md` and its
five extensions below. **All five newer capabilities are specified and prototyped in the
validator here, not yet a running host/client implementation** — there is no live tick loop,
sandboxed interpreter, or transport yet; what's real and tested is the manifest/capability
validation and the negotiation/decision logic a future host and interpreter would call into.

- `src/schema.mjs` — the JSON Schema (as data) and the fixed feature-id/crypto-family/
  secret-scope/secret-mode/wake-trigger registries.
- `src/validator.mjs` — `validateScript(doc)` checks a parsed script package against the
  schema (including the five extensions below) and reports which features it declares
  required vs. optional (plus a `featureRequirements` map with per-feature minVersion);
  `decideHostLoad(validation, allowedFeatures)` simulates a host's load decision
  (full / degraded / rejected) given its own feature policy;
  `evaluateFeatureAvailability(featureRequirements, hostFeatureVersions)` is the versioned,
  forward-compatible counterpart (docs/FORWARD-COMPAT.md).
- `src/dilation.mjs` — `simulateDilation(budget, samples)` runs the EWMA-pressure
  time-dilation formula from `docs/TIME-DILATION.md` over a list of hypothetical
  per-tick CPU/memory samples; `hostDilation()` and `finalTickInterval()` cover the
  host-wide aggregate case.
- `src/crypto.mjs` — `validateCapabilities()`, `negotiateCapability()`,
  `negotiateCapabilities()` (docs/CRYPTO.md): algorithm-preference negotiation against a
  host's algorithm table, never silently downgrading to a deprecated algorithm.
- `src/secrets.mjs` — `validateSecretsDeclarations()`, `checkAccessGrants()`
  (docs/SECRETS-AND-VARS.md): scope x mode grant/deny/downgrade decisions.
- `src/low-power.mjs` — `validateLowPowerConfig()`, `applyLowPowerSignal()`
  (docs/LOW-POWER-MODE.md): the cooperative voluntary throttle layered on time-dilation.
- `src/sleep.mjs` — `validateSleepWakeConfig()`, `serializeSleepState()`,
  `restoreSleepState()`, `shouldWake()` (docs/SLEEP-WAKE.md): full-state sleep snapshots
  and wake-trigger evaluation.
- `src/index.mjs` — `loadAndValidate(path)` reads and validates a `.shuttle.json` file
  from disk; re-exports every function above.

Nine realistic example scripts live in [`examples/`](examples/README.md): the original four
(a door, a weather sign, a client-side particle effect, a cross-sim beacon) plus five new ones,
one per newer spec — a forward-looking greeter, hashed telemetry, a write-only/read-only
secrets example, a low-power mailbox poller, and a sleeping/waking sign. Six deliberately
malformed fixtures live in `test/fixtures/invalid/` (bad feature state, unknown feature id,
negative budget, missing metadata, empty script body, invalid JSON).

### Run it

```sh
npm test                  # node --test over test/*.test.mjs (49 tests)
npm run validate:examples # validates every examples/*.shuttle.json from the CLI
npm run test:demo         # headless browser test of docs/index.html (real validateScript/decideHostLoad)
```

`validate:examples` prints each script's declared required/optional features and
budget, and exits non-zero if anything fails validation — it also accepts explicit
paths (`node bin/validate-examples.mjs path/to/one.shuttle.json ...`) to check any
other script, including the invalid fixtures.

## Status

First concrete design pass, not a finished engine. There is no live tick loop, no real
sandboxed script interpreter, and no transport implementation for the four messaging
channels yet. The language choice (`docs/LANGUAGE-CHOICE.md`) is now confirmed by Lewis,
and five further capabilities (forward-compatible optional features, built-in versioned
crypto, scoped secrets/variables access control, cooperative low-power mode, and
sleep/wake with state persistence) are **specified and prototyped in the validator, not
yet a running host/client implementation**. What exists today: a validated script package
format covering all of the above, a formula-backed time-dilation model, a messaging
protocol sketch, and a working reference validator with 49 passing tests, all real and
runnable, not vision prose. The [live demo](https://avioweave.github.io/shuttle/) runs
that same real validator in the browser — again, manifest/negotiation only, not a running
engine.
