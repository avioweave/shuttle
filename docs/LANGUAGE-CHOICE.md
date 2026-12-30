# Shuttle language choice

> **Status: confirmed by Lewis (2026-12-30).** A constrained, ECMAScript-based subset is
> the language Shuttle scripts are written in — see "A licensing note: ECMAScript vs.
> the JavaScript trademark" below for a correction on a common misconception about who
> owns what here. Everything else in this repo (format, time-dilation model, messaging,
> reference validator) was already written to be compatible with this choice, and now
> depends on it rather than merely anticipating it.

## Recommendation

**A constrained subset of JavaScript for the script body, wrapped in a declarative
JSON/YAML manifest for everything that needs to be inspectable without running the
script.** Not "plain JS, run as-is" — a deliberately restricted subset, parsed and
statically checked before anything executes, with the manifest (features, budgets,
metadata) always a separate, pure-data block the host can read without touching the
script body at all.

This directly serves the vision's core constraint: "a script is a packaged declaration
of intent, never code that runs as-is." A full general-purpose language (JS, Rust,
Blood) run as-is fails that test by definition — the host would have to execute
arbitrary code to know what the script does. The fix isn't abandoning JS, it's never
treating the script body as more trustworthy than data: the manifest stays pure JSON,
and the script body is restricted enough that a host *can* statically analyze it
(enumerate which engine calls it makes, reject disallowed ones) before running it in a
sandbox, instead of trusting the author's own required/optional feature declarations.

## Options considered

### Plain JavaScript (unrestricted) — rejected as unrestricted, kept as the restricted subset's base

**For:** Enormous tooling (editors, linters, formatters, debuggers all exist already),
every scripter already knows it, trivially embeddable via mature engines.

**Against:** Full JS can do anything the host's JS engine allows — dynamic `eval`,
closures that hide intent, arbitrary network/storage calls not declared anywhere. That
directly contradicts "declared-intent, never run as-is": a host can't trust a script's
own `requiredFeatures` list if the language lets it do more than declared. Running it
safely needs a real sandbox (separate realm, no ambient authority, feature gates
enforced by the host's bindings, not the script's goodwill) — solvable, but only if the
language actually stays restricted.

**Verdict:** JS is the right *base* language (tooling, familiarity) but only as a
restricted subset, never as an unrestricted "just run it" guest.

### A small from-scratch declarative/data format

**For:** Safest by construction — if the format has no general computation, there's no
sandbox-escape surface to worry about at all. Pairs naturally with "declared intent":
a pure state-machine/rule format (if touched → send message X) genuinely *is* just a
declaration.

**Against:** Doors and signs are rule-shaped; particle effects, physics interactions,
and anything with real arithmetic or loops are not. A purely declarative format pushes
scripters into either a very limited expressiveness ceiling or an ad-hoc pile of
special-cased primitives that ends up reinventing a programming language badly, one
feature request at a time. It also has zero existing tooling — no editors, no linters,
no community familiarity — all of which has to be built from scratch, which is a lot of
scope for a project Lewis wants to see real progress on.

**Verdict:** Worth keeping as an *option within* the format (a script's `script` field
can be pure JSON rules for the simple cases — see `docs/FORMAT.md`), not as the sole
language. It doesn't need to win outright; the manifest format already gives most of its
safety benefit (features/budgets are pure data regardless of what the script body is).

### Blood (anomalyco/blood)

Checked directly (repo, official site, and secondary coverage, December 2026):

- MIT licensed (`anomalyco/blood`, copyright 2026 Anomaly) — license itself is fine,
  no blocker there.
- **Early pre-alpha.** The project's own site says so explicitly ("early pre-alpha...
  do not use [crypto/TLS] in production"), created December 12, 2026 (about two weeks
  old at the time of this check), no 1.0, no backward-compatibility guarantee yet.
- It's a systems language: compile-time ownership/borrow checking, no GC, typed
  effects, compiles to native code/WASM. That's a reasonable profile for writing a
  *host engine* in, someday — but it is not a scripting/config language for end-user
  sim scripters, and a two-week-old pre-alpha compiler is not something to build a
  scripter-facing authoring format on top of regardless of license.

**Verdict:** No real fit or urgency here. Not rejected forever — if Blood matures into a
real option for writing the *host-side sandboxed interpreter* (a Rust-like memory-safety
story without a GC could suit a sim-host runtime), that's worth revisiting in a year.
Not viable today as the scripter-facing language.

### Rust

**For:** MIT/Apache-2.0 dual license is fine, mature tooling, genuinely excellent fit
*for building the host's sandbox/interpreter* — e.g. embedding QuickJS via `rquickjs`
(MIT) is a proven, fast way to run an untrusted JS subset safely inside a Rust host
process, with the host controlling exactly what APIs the sandboxed script can reach.

**Against:** As the *scripter-facing authoring language*, Rust is a poor fit — sim/asset
scripters (the target audience, per the vision: "sim/asset scripters", not systems
programmers) do not want ownership/borrow-checker ergonomics to open a door on touch.
It's also not naturally "declared-intent, not executed code" — Rust code is exactly
"code that runs as-is" once compiled.

**Verdict:** Good candidate for implementing a *host engine's* sandbox someday (Rust +
`rquickjs`/QuickJS is a reasonable reference architecture), not for what scripters
write.

## Why the constrained JS subset wins

1. **Tooling and familiarity are real, not nice-to-haves.** This project wants adoption
   from sim/asset scripters, who already know JS from everywhere else. A from-scratch
   or unfamiliar language is extra friction with no matching safety payoff once the
   subset is restricted.
2. **The safety problem is solved by restriction + sandboxing, not by language choice.**
   Blood and Rust don't solve "declared-intent, not executed code" any better than a
   restricted JS subset does — none of the three are declarative by default. The actual
   fix is: no `eval`/dynamic `Function`, no ambient I/O (every engine capability is a
   function injected by the host only if the matching feature was declared and allowed,
   per `docs/FORMAT.md`), and running in a real sandboxed realm (a separate V8 isolate,
   a Worker, or a QuickJS instance embedded in a non-JS host) so a script's reach is
   exactly what the host's bindings expose.
3. **The declarative option isn't excluded, it's demoted to a script style.** A script
   whose `script` body is itself plain JSON rules (see the door example in
   `docs/FORMAT.md`/`examples/`) is valid under this recommendation — the constrained-JS
   runtime can special-case a rules-only body into a non-Turing-complete fast path. This
   gets the from-scratch format's safety for the scripts simple enough to want it,
   without forcing every script into that ceiling.
4. **Blood and Rust fit the host, not the guest.** Both remain live options for how a
   *future* native/server-side Shuttle host implements its sandbox (Rust+QuickJS is the
   concrete reference point found in research), but neither is what scripters write.

## A licensing note: ECMAScript vs. the JavaScript trademark

Lewis raised "I think Oracle owns it" about JavaScript during review. This is a common
mix-up worth correcting precisely rather than glossing over, because the two halves of
it have genuinely different answers:

- **The JavaScript LANGUAGE is an open standard with no single owner.** It is specified
  by Ecma International as **ECMAScript**, maintained by the open TC39 committee (any
  interested party, including browser vendors and independent contributors, can propose
  and ratify changes). Anyone can implement the spec: V8 (Google), SpiderMonkey
  (Mozilla), and JavaScriptCore (Apple) are all open-source implementations under
  permissive licenses. There is **no copyright or licensing claim on the language
  itself** that would affect Shuttle basing a scripting subset on it. Genuinely no
  licensing risk here.
- **Oracle does hold one real thing: a US registered trademark on the NAME
  "JavaScript"** (inherited via Oracle's acquisition of Sun Microsystems, which
  originally partnered with Netscape on the name). That is a trademark on a brand word,
  not a copyright on the language, the spec, or any implementation of it — a genuinely
  different kind of right with a much narrower effect. It is a real, well-known
  historical oddity, and Node.js and countless other open-source JS projects have
  navigated it for decades simply by not using "JavaScript" as their own product/project
  brand name.

**Net effect for Shuttle:** describe the dialect as **"an ECMAScript-based/compatible
subset"** in product-facing language, not as "Shuttle's own JavaScript" or similar
brand-name usage. This is a real but minor trademark consideration — not a licensing
blocker (there isn't one), and not something to wave away as "all clear" either, since
the trademark is genuinely Oracle's to enforce if a product branded itself with the word
"JavaScript." Staying in the lane every other open-source JS runtime already walks
(describe it accurately, don't brand with the trademarked word) fully resolves it.

## What this doesn't decide yet (flagged for Lewis, not assumed)

- The exact restricted-JS grammar (which subset of ES2020+ is in: likely no `eval`, no
  `Function` constructor, no dynamic `import()`, no raw timers/`Promise` outside
  host-provided scheduling hooks — needs its own pass once this direction is confirmed).
- Whether the from-scratch declarative "rules" style becomes a first-class sibling
  language tier (`"language": "shuttle-rules@1"`) or purely sugar compiled to the JS
  subset. The format in `docs/FORMAT.md` already reserves a `language` field for this.
- Which concrete sandbox the reference host implementation should use (QuickJS via
  `rquickjs` in a Rust host process is the strongest lead from this research pass, but
  a browser `Worker`/iframe sandbox is the obvious default for the client-side-only
  posture and doesn't need Rust at all).

**This language choice is now confirmed, not a standing recommendation.** The reference
validator in `src/` was already written to be useful regardless of how this landed (it
validates the manifest shape and feature/budget declarations, which don't change under
any of the options above) — the eventual script *interpreter* is the piece that actually
depends on this call, and can now proceed against a constrained ECMAScript-based subset
without further hedging.
