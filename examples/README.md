# Example Shuttle scripts

Four realistic `.shuttle.json` packages, all valid against `docs/FORMAT.md` v0.1 and
`src/schema.mjs`. Validate all of them with `npm run validate:examples`.

| script | demonstrates |
|---|---|
| `door-touch-open.shuttle.json` | required `object-messaging-same-sim`; opens on touch, auto-closes via a scheduled same-sim message |
| `weather-sign.shuttle.json` | optional `http-request` + `persistent-storage`; degrades to static text when the host disallows HTTP, per `docs/FORMAT.md`'s degraded-mode rule |
| `client-particle-effect.shuttle.json` | no features declared at all — runs fully under the default client-side-only posture with zero server dependency |
| `cross-sim-beacon.shuttle.json` | required `object-messaging-cross-sim` (only loadable under a host-opted-in server-side posture, per `docs/MESSAGING.md`) plus optional `client-to-client-messaging` as a client-only fallback |

None of these scripts are executed by the reference validator — `language:
"shuttle-js-subset@1"` source text is checked for presence/non-emptiness only (see
`docs/LANGUAGE-CHOICE.md` for why the authoring language itself is still a
recommendation pending Lewis's sign-off, and `src/validator.mjs` for exactly what is and
isn't checked today).
