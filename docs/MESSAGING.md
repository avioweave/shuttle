# Messaging model (v0.1)

The vision names four messaging channels. This doc gives each a real envelope shape, an
addressing scheme, and states exactly which channels exist under which host posture.
None of this is implemented as a live transport in this repo yet — it's the protocol
sketch the reference validator and future interpreter build against.

## Host postures (recap from the README vision)

- **Client-side-only (default)** — a static, self-hosted sim with no authoritative
  server. The client's own JS runtime is the only place scripts run.
- **Host-opted-in server-side** — the sim host runs a server-side Shuttle engine too,
  and can further restrict (never widen beyond what client-side-only already allows)
  which features/channels it permits, exactly like the per-feature required/optional
  capping in `docs/FORMAT.md`.

## The four channels

| channel id | direction | what it is |
|---|---|---|
| `same-sim` | object ↔ object | messaging between objects the host considers part of the same simulation |
| `cross-sim` | object ↔ object | messaging between objects in *different* simulations, routed by server-side infrastructure |
| `http` | object → external service | outbound HTTP(S) request/response, same shape as `fetch` |
| `client-client` | object ↔ object | messaging between objects loaded in the same client session/scene graph, with **no server round trip at all** — this is the capability the vision calls out as new, SL never had it |

Each maps to a `docs/FORMAT.md` feature ID: `object-messaging-same-sim`,
`object-messaging-cross-sim`, `http-request`, `client-to-client-messaging`
respectively. A script can only use a channel if its manifest declares the matching
feature (required or optional) and the host allows it.

## Addressing scheme

Every address is a URI-shaped string so logs/debugging tools can treat it uniformly:

```
sim://<simId>/<objectId>                 # same-sim or cross-sim target
client://<sessionId>/<objectId>          # client-client target, scoped to one loaded session
http://... or https://...                # http channel target (a real URL, not a Shuttle address)
```

- `simId` is a host-assigned stable identifier for a simulation instance.
- `objectId` is unique within its sim (same-sim/cross-sim) or within its client session
  (client-client) — the two namespaces are deliberately separate; a `client://` address
  has no meaning to a server and vice versa, because a client-side object may not exist
  server-side at all (the default posture has no server).
- `cross-sim` addressing is identical in shape to `same-sim` (`sim://<simId>/<objectId>`)
  — what makes it "cross" is simply that `simId` differs from the sending object's own
  sim; the same envelope and address format cover both, only the routing differs
  (same-sim delivery is local to one host process; cross-sim delivery goes through the
  server-side router).

## Message envelope

One shape for `same-sim`, `cross-sim`, and `client-client` (they differ only in
transport/routing, not in message structure):

```json
{
  "id": "msg-3f9a1c2d",
  "channel": "same-sim",
  "from": "sim://sim-42/door-01",
  "to": "sim://sim-42/light-controller-03",
  "type": "touch_start",
  "payload": { "toucherAvatarId": "avatar-77" },
  "timestamp": 1735574400123,
  "ttlMs": 5000
}
```

| field | notes |
|---|---|
| `id` | unique per message, for dedup/logging/replay-detection |
| `channel` | one of the four channel ids above |
| `from` / `to` | addresses per the scheme above |
| `type` | script-defined string, e.g. `touch_start`, `weather_response`, `particle_burst` |
| `payload` | arbitrary JSON, script-defined shape |
| `timestamp` | ms since epoch, host-stamped at send time (not script-settable, to prevent spoofed ordering) |
| `ttlMs` | optional; host may drop undelivered messages older than this rather than queue indefinitely |

### `http` channel is different in shape — it's just HTTP

The `http` channel is not an envelope between two Shuttle addresses; it's a
host-mediated outbound request with the same shape as `fetch`, gated by the
`http-request` feature and whatever URL allowlist the host enforces independent of the
manifest (see `docs/FORMAT.md`'s "Reserved / future" note on a possible declared
allowlist). Conceptually:

```json
{
  "channel": "http",
  "request": { "method": "GET", "url": "https://api.example.com/weather?zip=12345" },
  "response": { "status": 200, "body": { "tempF": 41 } }
}
```

The response is handed back into the script's own runtime as a normal call result, not
routed through the object-messaging envelope above — there's no `to` address, because
the "other end" isn't a Shuttle object at all.

## Channel availability by posture

| channel | client-side-only (default) | host-opted-in server-side |
|---|---|---|
| `same-sim` | **available**, but "same-sim" means "same loaded client scene" — there is no authoritative server reconciling state between two different clients' views, since there is no server at all in this posture | available, host-authoritative |
| `cross-sim` | **unavailable** — crossing sims requires a server-side router; nothing to route through in a pure client-only posture | available, if the host allows `object-messaging-cross-sim` |
| `http` | available only if the *host's own* client-side policy allows outbound requests at all (independent of Shuttle — ordinary browser CORS/CSP still applies); gated by `http-request` same as always | available, additionally subject to the host's server-side allowlist |
| `client-client` | **always available when declared** — this is the one channel the default posture is specifically designed to support, per the vision | still available; a host doesn't need to opt into anything to keep this one, though it can still disable the feature per-script like any other |

Note the asymmetry: `client-client` is the one channel that does NOT get *more*
available under server-side opt-in — it's already maximally available client-side,
because it was designed not to need a server in the first place. `cross-sim` is the
mirror case: it does not exist at all without a server, under any posture, because
routing between two different simulations is inherently a server-side concern — this
isn't a client-side restriction. `same-sim` sits in between: it exists in both
postures, but only gains cross-client authoritative consistency once a real server is
involved.

## What the reference validator checks

`src/validator.mjs` and the examples in `examples/` demonstrate the manifest-level
feature declarations each channel depends on (`object-messaging-same-sim`,
`http-request`, `client-to-client-messaging`) and which examples are valid under a
client-side-only vs. server-opted-in host (see `examples/README.md`). There is no live
transport implementation in this repo — this doc and the examples are the protocol
sketch a future interpreter/runtime builds against.
