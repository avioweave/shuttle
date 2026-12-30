# Secrets and variables access model (v0.1 extension)

Scripts may depend on secrets and variables they cannot necessarily read or set
directly. This doc defines a scope x access-mode model, declared in the manifest the
same way feature flags are, so a host can grant, deny, or downgrade access per
declaration — never implicitly.

## Scopes

| scope | meaning |
|---|---|
| `client` | held on the end user's own client — e.g. a locally-stored display preference |
| `script-instance` | held per running instance of this specific script — not shared with other scripts or other instances of the same script |
| `host` | held server/host-side, outside the client and outside any single script instance — e.g. a shared sim-wide configuration value |

## Access modes

| mode | meaning |
|---|---|
| `read-only` | the script may read the current value, never set it |
| `read-write` | the script may read and set the value |
| `write-only` | the script may SET the value but can never read it back — the specific case of submitting a value without exposing an existing stored one (e.g. a telemetry counter a script increments blind, or a secret a script rotates without ever seeing the current one) |

Every scope x mode combination is a legitimate declaration (9 total) — a host decides
per combination (and per named secret/variable) whether to grant, deny, or downgrade.

## Declaring secrets/variables in the manifest

A top-level `secrets` array, declared the same way `features` is:

```json
{
  "secrets": [
    { "name": "telemetry-counter", "scope": "host", "mode": "write-only" },
    { "name": "display-locale", "scope": "client", "mode": "read-only" }
  ]
}
```

| field | notes |
|---|---|
| `name` | a script-chosen identifier for the secret/variable |
| `scope` | one of `client`, `script-instance`, `host` |
| `mode` | one of `read-only`, `read-write`, `write-only` |

A duplicate `(scope, name)` pair within the same manifest is a validation error — each
combination is declared exactly once.

## Host grant decisions

A host maintains a grant table per scope, keyed by name (or `"*"` as a scope-wide
default), whose value is either `"grant"` (give exactly the requested mode),
`"deny"`, or a literal access mode string (a **downgrade** to a lower-privileged mode
than requested — e.g. a script asking for `read-write` on a host-held value gets back
only `read-only`):

```js
const hostGrantTable = {
  host: {
    "telemetry-counter": "grant",           // write-only granted exactly as requested
    "admin-override": "deny",
  },
  client: {
    "*": "read-only",                       // default: client-scope values are read-only unless named explicitly
  },
};
```

`src/secrets.mjs`'s `checkAccessGrants(declarations, hostGrantTable)` resolves every
declared secret/variable against this table and reports, per declaration, whether it
was denied, granted as requested, or downgraded to a lesser mode:

```js
checkAccessGrants(
  [{ name: "telemetry-counter", scope: "host", mode: "write-only" }],
  hostGrantTable
)
// => [{ name: "telemetry-counter", scope: "host", requestedMode: "write-only",
//       grantedMode: "write-only", denied: false, downgraded: false }]
```

A script must check its actual granted mode at runtime before assuming any access —
exactly parallel to checking `shuttle.features.has(...)` before using an optional
feature (`docs/FORMAT.md`).

## What the reference validator checks

`src/secrets.mjs`'s `validateSecretsDeclarations(secrets)` checks manifest shape (valid
`scope`, valid `mode`, non-empty `name`, no duplicate `(scope, name)` pairs);
`src/validator.mjs`'s `validateScript()` calls this automatically for any script
declaring a top-level `secrets` array. `checkAccessGrants()` simulates the host-side
grant/deny/downgrade decision described above.

## Worked example

`examples/telemetry-and-config.shuttle.json` declares exactly the two motivating cases:

- `telemetry-counter` (`scope: "host"`, `mode: "write-only"`) — the script increments
  and submits a server-held counter on every tick, and never reads the existing stored
  value back, by design (so one script instance can't infer another's contribution from
  a shared counter it only ever writes to).
- `display-locale` (`scope: "client"`, `mode: "read-only"`) — the script reads a
  client-held locale preference to decide which static text to show, and never attempts
  to set it (that value belongs to the end user's own client settings, not the script).

`test/secrets.test.mjs` verifies both declarations validate, and demonstrates a host
granting the write-only submit exactly as requested while downgrading a *different*
hypothetical `read-write` request on a host-scoped value down to `read-only`.
