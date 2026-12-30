# Forward compatibility / graceful feature evolution (v0.1 extension)

A scripter should be able to write against a feature that only exists on their own
local test server build and have it run fine, today, on every other host — degraded,
not rejected — with **zero recompile step**. This doc extends `docs/FORMAT.md`'s
existing required/optional feature-flag system with per-feature **versioning**, so a
script can declare the *minimum version* of an optional feature it needs, and a host
can report exactly which optional features are unavailable or downlevel without
touching the rest of the script.

## Why this is a natural fit for Shuttle specifically

A Shuttle script is **data with declared intent**, not a compiled binary
(`docs/LANGUAGE-CHOICE.md`). There is no build/link step that bakes a fixed feature set
into an artifact ahead of time — a host reads the manifest fresh every time it loads the
script and decides what to grant *at load time*, against whatever it currently
supports. That means "forward compatibility" isn't a separate mechanism bolted on: it
falls straight out of the fact that scripts are re-validated against the host's live
capability table on every load, rather than against a fixed assumption baked in when
the script was "compiled." A compiled binary would need a new build per target feature
set; a Shuttle script just gets handed a different `hostFeatureVersions` table and
degrades accordingly, with the exact same bytes.

## Extending `features[id]`

`docs/FORMAT.md` v0.1 allows only the bare string `"required"` or `"optional"` as a
feature's value. This is still valid and unchanged — it's shorthand for "any version,
`minVersion: 1`." A script can now ALSO declare an object form:

```json
{
  "features": {
    "object-messaging-same-sim": "required",
    "persistent-storage": { "state": "optional", "minVersion": 2 }
  }
}
```

| field | type | notes |
|---|---|---|
| `state` | `"required"` \| `"optional"` | same meaning as the v0.1 bare-string form |
| `minVersion` | integer >= 1 | the minimum version of this feature the script needs; defaults to `1` if the object form omits it, identical to the plain-string shorthand |

A **required** feature at a `minVersion` the host doesn't meet still rejects the whole
script outright, same as a missing required feature always has — required features
don't get a forward-compat exemption, by design: a script that genuinely cannot run
correctly without a feature should say so plainly via `required`, not quietly degrade.

An **optional** feature is where this earns its keep: if the host doesn't support the
feature at all, or only supports an older version than the script's declared
`minVersion`, the script still loads — the feature's namespace resolves to the normal
v0.1 degraded-mode stub (`docs/FORMAT.md`'s "Degraded mode" section), and the host
reports *exactly* which optional feature(s) are unavailable or downlevel so the script
(and any diagnostics UI) knows precisely why.

## The host's own feature-version table

A host declares, independent of any one script, which features it supports and at what
version:

```js
const hostFeatureVersions = {
  "persistent-storage": 1,       // host has persistent-storage, but only v1
  "object-messaging-same-sim": 3,
  // "http-request" absent entirely -- host doesn't support it at any version
};
```

A feature id absent from this table is treated as **not supported at all** — the same
as being entirely unavailable, not version `0`.

## `evaluateFeatureAvailability` (reference validator)

`src/validator.mjs` exports `evaluateFeatureAvailability(featureRequirements,
hostFeatureVersions)`, taking the `featureRequirements` map that `validateScript()`
already returns (built from the normalized `{ state, minVersion }` per declared
feature) and a host's feature-version table. It reports, without ever rejecting the
whole script over an optional mismatch:

```js
{
  loadable: true,            // false only if a REQUIRED feature is missing/downlevel
  mode: "degraded",          // "full" | "degraded" | "rejected"
  missingRequired: [],       // required features absent entirely
  downlevelRequired: [],     // required features present but below minVersion
  unavailableOptional: [     // optional features absent entirely
    { feature: "fancy-particles", minVersion: 2, hostVersion: null }
  ],
  downlevelOptional: [],     // optional features present but below minVersion
  available: [ /* ... */ ],  // every feature fully satisfied
}
```

## Worked example: a feature at version 2 with a documented fallback

`examples/forward-looking-greeter.shuttle.json` declares `persistent-storage` optional
at `minVersion: 2` — a hypothetical v2 of that feature that adds a `ttlSeconds` option
to stored values, which only exists on the author's own local test server build at the
time the script is written:

```json
"features": {
  "object-messaging-same-sim": "required",
  "persistent-storage": { "state": "optional", "minVersion": 2 }
}
```

Documented fallback behavior, implemented in the script body itself:

- **Host at v2+** (`hostVersion >= 2`): the script stores its greeting counter with a
  24-hour TTL via the (hypothetical) `shuttle.storage.set(key, value, { ttlSeconds })`
  v2 call — counts auto-expire daily.
- **Host at v1, or missing `persistent-storage` entirely**: the script detects this via
  `shuttle.features.version("persistent-storage")` (returns `0` if absent, `1`/`2`/...
  if present) and falls back to calling the v1 `shuttle.storage.set(key, value)` form
  with no TTL — the counter persists indefinitely instead of expiring, a graceful
  (not silent) behavior difference the script's own `description` field documents.
- On a host with `persistent-storage` disallowed entirely (the v0.1 degraded-mode
  stub), the same fallback branch runs and simply no-ops, per `docs/FORMAT.md`.

The script loads and runs on all three kinds of host with the exact same bytes — no
recompile, no separate build per target version.
