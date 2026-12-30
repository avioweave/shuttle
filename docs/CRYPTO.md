# Encryption support (v0.1 extension)

LSL had **zero built-in crypto** — Lewis had to hand-port XTEA himself, made painful by
LSL's combined 16KB code+memory limit. Shuttle must not repeat that: hashing, key
generation, and symmetric/asymmetric primitives are **host-provided capabilities**,
declared the same way as feature flags, never something a scripter reimplements from
scratch inside a sandboxed script body.

## Why host-provided, not scripter-reimplemented

- **Scripters are sim/asset authors, not cryptographers** (`docs/LANGUAGE-CHOICE.md`'s
  target audience). Asking them to hand-roll crypto primitives in a constrained
  ECMAScript-based subset is exactly how LSL ended up with hand-ported XTEA — a correct
  implementation is hard, and an incorrect one is a silent vulnerability nobody notices
  until it's exploited.
- **A host-provided primitive can be fixed/upgraded centrally.** If a crypto primitive
  turns out to be broken, the host ships a fix; a scripter's own hand-rolled copy baked
  into a thousand scripts cannot be patched centrally at all.

## Algorithm-identifier + version scheme

A script never asks for "hashing" in the abstract — it declares a **capability
request**: a `family`, a `state` (`required`/`optional`, same vocabulary as
`docs/FORMAT.md` feature flags), and an ordered **preference list, most-preferred
first**, where each entry names a specific algorithm and the minimum version ("since")
at which that algorithm must be available:

```json
{
  "capabilities": [
    {
      "family": "hash",
      "state": "optional",
      "preferences": [
        { "alg": "sha3-256", "since": 4 },
        { "alg": "sha-256", "since": 1 }
      ]
    }
  ]
}
```

| field | notes |
|---|---|
| `family` | one of `"hash"`, `"kdf"`, `"symmetric"`, `"asymmetric"` |
| `state` | `"required"` or `"optional"` |
| `preferences` | non-empty array, **most-preferred algorithm first**; each entry is `{ alg, since }` |
| `preferences[].alg` | a stable algorithm identifier string (e.g. `"sha-256"`, `"sha3-256"`, `"aes-256-gcm"`) |
| `preferences[].since` | the version at which the script needs that specific algorithm to be available — this is per-algorithm, not a single manifest-wide version |

This directly supports **multiple algorithm versions/types from day one**, which is the
actual, real-world problem: MD5 and SHA-1 are the historical examples Lewis named —
both were once the default hash and both are now considered broken/deprecated for
security purposes. A script written against a future `sha3-256` can list it first and
`sha-256` second as a graceful fallback; a host can retire `md5`/`sha-1` outright by
simply never listing them in its own algorithm table, with zero breaking change to any
script that already prefers a stronger algorithm.

## Host negotiation

A host declares, per family, every algorithm it actually implements, with a
`deprecated` flag for anything it still technically runs but refuses to grant to new
negotiations:

```js
const hostAlgorithmTable = {
  hash: [
    { alg: "sha-256", since: 1 },
    { alg: "md5", since: 1, deprecated: true },   // still technically present, never granted
  ],
};
```

`src/crypto.mjs`'s `negotiateCapability(capability, hostAlgorithmTable)` walks the
script's preference list **in order** and grants the first algorithm the host supports
at `>= since` and has not flagged `deprecated`:

```js
negotiateCapability(
  { family: "hash", state: "optional", preferences: [
    { alg: "sha3-256", since: 4 },
    { alg: "sha-256", since: 1 },
  ]},
  hostAlgorithmTable
)
// => { granted: true, family: "hash", alg: "sha-256", since: 1 }
// (sha3-256 wasn't in the host's table at all, so sha-256 -- the next preference -- was granted)
```

If **no** preference matches (every candidate is absent or deprecated), the capability
is **not granted** — never silently substituted with whatever the host happens to have,
even a deprecated one. A `required` capability with no match rejects the whole script
(the host must say so, not pretend); an `optional` capability with no match simply
degrades to unavailable, same as any other optional feature.

## What the reference validator checks

- `src/crypto.mjs`'s `validateCapabilities(capabilities)` checks the manifest shape:
  valid `family`, valid `state`, a non-empty ordered `preferences` array with valid
  `{ alg, since }` entries. `src/validator.mjs`'s `validateScript()` calls this
  automatically for any script declaring a top-level `capabilities` array, and returns
  the normalized list on the validation result.
- `negotiateCapability()` / `negotiateCapabilities()` simulate a host's actual grant
  decision against a given algorithm table — used by the worked example and tests below
  to demonstrate real negotiation outcomes, not just manifest-shape checking.

## Worked example

`examples/hashed-telemetry.shuttle.json` declares a `hash` capability preferring
`sha3-256` (a hypothetical future algorithm, `since: 4`) with `sha-256` (`since: 1`) as
a documented fallback, and uses the granted algorithm to hash an outbound telemetry
payload before sending it. Two host negotiation scenarios, both demonstrated in
`test/crypto.test.mjs`:

- **A host that only implements `sha-256`** (no `sha3-256` entry at all): negotiation
  falls through to the second preference and grants `sha-256` — the script keeps
  working, using a documented, deliberately-chosen fallback, not an arbitrary one.
- **A host that still runs `md5` but has flagged it `deprecated`, with no `sha-256` or
  `sha3-256` at all**: negotiation finds nothing acceptable and the capability degrades
  to unavailable (or rejects the script outright if declared `required`) — it never
  falls back to the deprecated `md5` entry just because it's technically present.
