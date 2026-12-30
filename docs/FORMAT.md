# Shuttle script package format (v0.1)

A Shuttle script is **one JSON document** (a `.shuttle.json` file): a pure-data
manifest plus a `script` field holding the script body. The manifest is always
inspectable without executing anything — a host can validate features, budgets, and
metadata, and decide whether to run the script at all, before it ever looks at
`script`'s contents.

This is v0.1: deliberately small, covers what the vision calls out explicitly
(features required/optional, CPU/memory budget, metadata), and leaves room to grow
(see "Reserved / future" at the end) without a breaking format change.

## Top-level shape

```json
{
  "shuttleVersion": "0.1",
  "metadata": {
    "name": "door-touch-open",
    "version": "1.0.0",
    "author": "Lewis Moten",
    "description": "Opens a door object when touched, closes after a delay.",
    "targetEngineLevel": 1
  },
  "features": {
    "object-messaging-same-sim": "required",
    "object-messaging-cross-sim": "optional",
    "http-request": "optional",
    "client-to-client-messaging": "optional",
    "persistent-storage": "optional",
    "physics-write": "optional"
  },
  "budget": {
    "cpuMsPerTick": 2,
    "memoryKB": 64,
    "tickHz": 10
  },
  "language": "shuttle-js-subset@1",
  "script": "..."
}
```

## Fields

### `shuttleVersion` (string, required)
Format version this document conforms to. `"0.1"` for everything in this repo.

### `metadata` (object, required)

| field | type | required | notes |
|---|---|---|---|
| `name` | string | yes | short identifier, `[a-z0-9-]+` recommended |
| `version` | string | yes | semver string for the script itself |
| `author` | string | yes | free text |
| `description` | string | no | free text |
| `targetEngineLevel` | integer >= 1 | yes | minimum Shuttle engine capability level the author wrote/tested against (see "Engine capability levels" below) |

### `features` (object, required)

Keys are feature IDs from the fixed registry below. Values are exactly `"required"` or
`"optional"` — there is no third state; a feature not present in this object is treated
as **not used** (the host never needs to grant it, and the script must not attempt to
use it).

**Feature registry (v0.1 — fixed set, extending it is a format-version bump):**

| feature id | what it grants |
|---|---|
| `object-messaging-same-sim` | send/receive messages to other objects in the same sim |
| `object-messaging-cross-sim` | send/receive messages to objects in a different sim (via the host's server-side router) |
| `http-request` | make outbound HTTP(S) requests (subject to host allowlist) |
| `client-to-client-messaging` | message other objects loaded in the same client session, with no server involved |
| `persistent-storage` | read/write small persistent key-value state the host retains across sessions |
| `physics-write` | mutate physics state (velocity, applied force, collision shape) rather than read-only queries |

A host validates a script by walking `features`:

- Any `"required"` feature the host does not allow at all → **reject the script
  outright** (do not load it in any form).
- Any `"optional"` feature the host does not allow → **load in degraded mode**: the
  runtime binds that feature's API surface to a no-op/stub that the script can detect
  (see "Degraded mode" below) instead of refusing to load.
- A host may also cap which features it allows *at all*, independent of any one
  script's declarations (e.g. a static read-only sim host disallows `physics-write`
  and `persistent-storage` entirely, for every script).

#### Degraded mode

When an optional feature is disallowed by the host, the runtime still exposes the
feature's namespace, but every call synchronously returns a well-defined "unavailable"
result (e.g. `shuttle.http.request(...)` resolves to
`{ ok: false, reason: "feature-disabled" }` rather than throwing or hanging). Scripts
that gate their optional-feature use on a capability check (`shuttle.features.has(...)`,
available at runtime) can skip the call entirely; scripts that don't still get a safe,
defined response instead of a crash.

### `budget` (object, required)

| field | type | required | notes |
|---|---|---|---|
| `cpuMsPerTick` | number > 0 | yes | declared CPU budget per script tick, milliseconds |
| `memoryKB` | number > 0 | yes | declared resident memory budget, kilobytes |
| `tickHz` | number > 0 | yes | desired tick rate at full budget compliance |

See `docs/TIME-DILATION.md` for how overruns against this budget are handled (tick-rate
throttling, not failure).

### `language` (string, required)

Identifies how `script` should be interpreted. v0.1 defines one value:

- `"shuttle-js-subset@1"` — the restricted JavaScript subset from
  `docs/LANGUAGE-CHOICE.md` (no `eval`/`Function`, no dynamic `import()`, no ambient
  I/O — every engine capability arrives as a host-injected binding gated by `features`).

A `"shuttle-rules@1"` declarative/rules-only tier is reserved for later (see
"Reserved / future") but not implemented by the v0.1 validator.

### `script` (string, required)

The script body, as source text in whatever `language` names. The v0.1 reference
validator (`src/`) checks this field is a non-empty string and reports the declared
language; it does not parse or execute script bodies (that's the interpreter's job,
deferred per `docs/LANGUAGE-CHOICE.md`).

## Engine capability levels

`metadata.targetEngineLevel` is a small integer a host uses to decide if it can run the
script's intended feature set at all, independent of per-feature required/optional
logic — e.g. level 1 = the six features above; a future level 2 might add new feature
IDs. A host whose engine level is lower than a script's declared target can still
attempt to load it (required/optional per-feature logic still applies), but the
mismatch is useful host-side telemetry ("this script was authored against a newer
engine than I implement").

## JSON Schema (draft 2020-12)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://avioweave.dev/shuttle/schema/0.1/script.json",
  "title": "AvioWeave Shuttle script package",
  "type": "object",
  "required": ["shuttleVersion", "metadata", "features", "budget", "language", "script"],
  "additionalProperties": false,
  "properties": {
    "shuttleVersion": { "const": "0.1" },
    "metadata": {
      "type": "object",
      "required": ["name", "version", "author", "targetEngineLevel"],
      "additionalProperties": false,
      "properties": {
        "name": { "type": "string", "minLength": 1 },
        "version": { "type": "string", "minLength": 1 },
        "author": { "type": "string", "minLength": 1 },
        "description": { "type": "string" },
        "targetEngineLevel": { "type": "integer", "minimum": 1 }
      }
    },
    "features": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "object-messaging-same-sim": { "$ref": "#/$defs/featureState" },
        "object-messaging-cross-sim": { "$ref": "#/$defs/featureState" },
        "http-request": { "$ref": "#/$defs/featureState" },
        "client-to-client-messaging": { "$ref": "#/$defs/featureState" },
        "persistent-storage": { "$ref": "#/$defs/featureState" },
        "physics-write": { "$ref": "#/$defs/featureState" }
      }
    },
    "budget": {
      "type": "object",
      "required": ["cpuMsPerTick", "memoryKB", "tickHz"],
      "additionalProperties": false,
      "properties": {
        "cpuMsPerTick": { "type": "number", "exclusiveMinimum": 0 },
        "memoryKB": { "type": "number", "exclusiveMinimum": 0 },
        "tickHz": { "type": "number", "exclusiveMinimum": 0 }
      }
    },
    "language": { "enum": ["shuttle-js-subset@1", "shuttle-rules@1"] },
    "script": { "type": "string", "minLength": 1 }
  },
  "$defs": {
    "featureState": { "enum": ["required", "optional"] }
  }
}
```

`src/validator.mjs` implements this schema's rules directly in hand-written JS (no
external schema-validator dependency, matching the no-frills style of other AvioWeave
repos) — `src/schema.mjs` exports the JSON Schema object above as data so the two never
drift silently out of sync; the test suite checks both.

## Reserved / future (not in v0.1)

- `"shuttle-rules@1"` language tier: `script` becomes a JSON object (not a source-text
  string) of pure if/then rules, for scripts simple enough to want zero general
  computation (see `docs/LANGUAGE-CHOICE.md`).
- Additional feature IDs beyond the six above — adding one is a minor format version
  bump (`"0.2"`), not a breaking change, as long as old scripts keep validating.
- A `permissions.allowedHttpHosts` style allowlist sub-block for `http-request` — v0.1
  assumes the host enforces its own allowlist outside the manifest; a future version may
  let a script declare the specific hosts it intends to call, which a host can check
  against its own policy before even granting the feature.
