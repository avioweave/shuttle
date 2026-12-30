# AvioWeave Shuttle

Name confirmed by Lewis (2026-12-29). Scoped to the AvioWeave namespace rather than a bare
standalone brand — every short dictionary-word candidate checked for a wider standalone name
(Loom, Spool, Sley, Vow, Behest, Thrum, Batten, Selvage) turned out to already be a real
programming language or AI-agent tool as of late 2026, so "AvioWeave Shuttle" it is.

AvioWeave Shuttle: an object scripting language for sim/asset scripters — a declared-intent format,
not directly-executed code.

Part of the [AvioWeave](https://github.com/avioweave) family. Tracked issues:
[avioweave/avioweave#9-#13](https://github.com/avioweave/avioweave/issues?q=is%3Aissue+%5BShuttle%5D).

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
| [`docs/LANGUAGE-CHOICE.md`](docs/LANGUAGE-CHOICE.md) | **Recommendation, awaiting Lewis's sign-off** — a constrained JS subset over plain full JS, a from-scratch declarative format, Blood, and Rust. Not yet final. |
| [`docs/FORMAT.md`](docs/FORMAT.md) | The actual script package format: metadata, a features block (required/optional per feature id), CPU/memory budget, and a JSON Schema. |
| [`docs/TIME-DILATION.md`](docs/TIME-DILATION.md) | The concrete formula mapping budget overrun → tick-rate throttle (EWMA pressure, quadratic per-script backoff, host-wide aggregate pressure), not just the vision sentence restated. |
| [`docs/MESSAGING.md`](docs/MESSAGING.md) | The four messaging channels (same-sim, cross-sim, HTTP, client-to-client) as a protocol sketch: envelope shape, addressing, and availability by host posture. |

The language choice is explicitly **a recommendation, not a final decision** — everything
else above (format, budgets, messaging) is written to hold regardless of how that call lands,
since the manifest layer is pure data independent of what the script body turns out to be.

## Reference validator (working proof of concept)

`src/` is a minimal, dependency-free JS validator for the format in `docs/FORMAT.md`:

- `src/schema.mjs` — the JSON Schema (as data) and the fixed feature-id registry.
- `src/validator.mjs` — `validateScript(doc)` checks a parsed script package against the
  schema and reports which features it declares required vs. optional;
  `decideHostLoad(validation, allowedFeatures)` simulates a host's load decision
  (full / degraded / rejected) given its own feature policy.
- `src/dilation.mjs` — `simulateDilation(budget, samples)` runs the EWMA-pressure
  time-dilation formula from `docs/TIME-DILATION.md` over a list of hypothetical
  per-tick CPU/memory samples; `hostDilation()` and `finalTickInterval()` cover the
  host-wide aggregate case.
- `src/index.mjs` — `loadAndValidate(path)` reads and validates a `.shuttle.json` file
  from disk.

Four realistic example scripts live in [`examples/`](examples/README.md): a door that
opens on touch with required same-sim messaging, a sign with optional HTTP weather
(degrades to static text when disallowed), a client-side-only particle effect with zero
declared features, and a cross-sim beacon that's only loadable under a host-opted-in
server-side posture. Six deliberately malformed fixtures live in
`test/fixtures/invalid/` (bad feature state, unknown feature id, negative budget,
missing metadata, empty script body, invalid JSON).

### Run it

```sh
npm test                  # node --test over test/validator.test.mjs (15 tests)
npm run validate:examples # validates every examples/*.shuttle.json from the CLI
```

`validate:examples` prints each script's declared required/optional features and
budget, and exits non-zero if anything fails validation — it also accepts explicit
paths (`node bin/validate-examples.mjs path/to/one.shuttle.json ...`) to check any
other script, including the invalid fixtures.

## Status

First concrete design pass, not a finished engine. There is no live tick loop, no real
sandboxed script interpreter, and no transport implementation for the four messaging
channels yet — those are the next steps once the language choice in
`docs/LANGUAGE-CHOICE.md` gets Lewis's sign-off. What exists today: a validated script
package format, a formula-backed time-dilation model, a messaging protocol sketch, and
a working reference validator with tests, all real and runnable, not vision prose.
