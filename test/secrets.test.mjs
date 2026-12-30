import { test } from "node:test";
import assert from "node:assert/strict";

import { validateScript } from "../src/validator.mjs";
import { checkAccessGrants } from "../src/secrets.mjs";
import { loadAndValidate } from "../src/index.mjs";

test("telemetry-and-config validates and declares a write-only host secret and a read-only client variable", async () => {
  const result = await loadAndValidate(new URL("../examples/telemetry-and-config.shuttle.json", import.meta.url));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.secrets.length, 2);
  const telemetry = result.secrets.find((s) => s.name === "telemetry-counter");
  assert.deepEqual(telemetry, { name: "telemetry-counter", scope: "host", mode: "write-only" });
  const locale = result.secrets.find((s) => s.name === "display-locale");
  assert.deepEqual(locale, { name: "display-locale", scope: "client", mode: "read-only" });
});

test("secrets manifest shape is validated: bad scope, bad mode, duplicate (scope, name)", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: {},
    secrets: [
      { name: "a", scope: "nowhere", mode: "read-only" },
      { name: "b", scope: "host", mode: "edit-everything" },
      { name: "c", scope: "host", mode: "read-only" },
      { name: "c", scope: "host", mode: "write-only" },
    ],
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("scope")));
  assert.ok(result.errors.some((e) => e.includes("mode")));
  assert.ok(result.errors.some((e) => e.includes("duplicate")));
});

test("checkAccessGrants grants a write-only host secret exactly as requested", () => {
  const declarations = [{ name: "telemetry-counter", scope: "host", mode: "write-only" }];
  const hostGrantTable = { host: { "telemetry-counter": "grant" } };
  const [decision] = checkAccessGrants(declarations, hostGrantTable);
  assert.deepEqual(decision, {
    name: "telemetry-counter",
    scope: "host",
    requestedMode: "write-only",
    grantedMode: "write-only",
    denied: false,
    downgraded: false,
  });
});

test("checkAccessGrants downgrades a requested read-write to read-only per the host's grant table", () => {
  const declarations = [{ name: "shared-config", scope: "host", mode: "read-write" }];
  const hostGrantTable = { host: { "shared-config": "read-only" } };
  const [decision] = checkAccessGrants(declarations, hostGrantTable);
  assert.equal(decision.grantedMode, "read-only");
  assert.equal(decision.downgraded, true);
  assert.equal(decision.denied, false);
});

test("checkAccessGrants denies a secret with no matching grant-table entry at all", () => {
  const declarations = [{ name: "admin-override", scope: "host", mode: "read-write" }];
  const [decision] = checkAccessGrants(declarations, { host: {} });
  assert.equal(decision.denied, true);
  assert.equal(decision.grantedMode, null);
});

test("checkAccessGrants falls back to a scope-wide '*' default when no name-specific entry exists", () => {
  const declarations = [{ name: "display-locale", scope: "client", mode: "read-only" }];
  const [decision] = checkAccessGrants(declarations, { client: { "*": "read-only" } });
  assert.equal(decision.denied, false);
  assert.equal(decision.grantedMode, "read-only");
});
