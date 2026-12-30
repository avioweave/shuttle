# Example Shuttle scripts

Nine realistic `.shuttle.json` packages, all valid against `docs/FORMAT.md` v0.1 and
`src/schema.mjs`. Validate all of them with `npm run validate:examples`.

| script | demonstrates |
|---|---|
| `door-touch-open.shuttle.json` | required `object-messaging-same-sim`; opens on touch, auto-closes via a scheduled same-sim message |
| `weather-sign.shuttle.json` | optional `http-request` + `persistent-storage`; degrades to static text when the host disallows HTTP, per `docs/FORMAT.md`'s degraded-mode rule |
| `client-particle-effect.shuttle.json` | no features declared at all — runs fully under the default client-side-only posture with zero server dependency |
| `cross-sim-beacon.shuttle.json` | required `object-messaging-cross-sim` (only loadable under a host-opted-in server-side posture, per `docs/MESSAGING.md`) plus optional `client-to-client-messaging` as a client-only fallback |
| `forward-looking-greeter.shuttle.json` | `docs/FORWARD-COMPAT.md` — optional `persistent-storage` at `minVersion: 2`, with a documented fallback for hosts on v1 or missing the feature entirely |
| `hashed-telemetry.shuttle.json` | `docs/CRYPTO.md` — a `hash` capability with an ordered, most-preferred-first algorithm list (`sha3-256` then `sha-256`), negotiated against a host's algorithm table |
| `telemetry-and-config.shuttle.json` | `docs/SECRETS-AND-VARS.md` — a host-scoped write-only telemetry value the script can set but never read back, plus a client-scoped read-only configuration value |
| `mailbox-poller.shuttle.json` | `docs/LOW-POWER-MODE.md` — opts into the cooperative low-power signal, widening its own poll interval 8x on top of whatever time-dilation already forced |
| `idle-sign-sleeper.shuttle.json` | `docs/SLEEP-WAKE.md` — opts into sleep after 60s of inactivity, waking on a scheduled time or an incoming message, with full state round-tripped |

None of these scripts are executed by the reference validator — `language:
"shuttle-js-subset@1"` source text is checked for presence/non-emptiness only (the
authoring language itself is confirmed per `docs/LANGUAGE-CHOICE.md`, but there is no
live interpreter yet; see `src/validator.mjs` for exactly what is and isn't checked
today).
