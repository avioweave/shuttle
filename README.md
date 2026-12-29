# AvioWeave Shuttle

> **Working codename — not yet confirmed by Lewis.** See the `project-naming` convention:
> this name passed a quick collision check but hasn't been signed off.

AvioWeave Shuttle (working name): an object scripting language for sim/asset scripters — a declared-intent format, not directly-executed code.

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

Language choice is open: a from-scratch minimal language vs. an existing one (plain JS is the
safe default; newer options raised in discussion need a real licensing/fit check first, not
an assumption).
