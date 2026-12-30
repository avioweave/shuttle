import { test } from "node:test";
import assert from "node:assert/strict";

import { validateScript } from "../src/validator.mjs";
import { negotiateCapability, negotiateCapabilities } from "../src/crypto.mjs";
import { loadAndValidate } from "../src/index.mjs";

test("hashed-telemetry validates and declares a hash capability with an ordered preference list", async () => {
  const result = await loadAndValidate(new URL("../examples/hashed-telemetry.shuttle.json", import.meta.url));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.capabilities.length, 1);
  assert.equal(result.capabilities[0].family, "hash");
  assert.deepEqual(
    result.capabilities[0].preferences.map((p) => p.alg),
    ["sha3-256", "sha-256"]
  );
});

test("capabilities manifest shape is validated: bad family, bad state, empty preferences", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: {},
    capabilities: [
      { family: "not-a-family", state: "optional", preferences: [{ alg: "sha-256", since: 1 }] },
      { family: "hash", state: "whenever", preferences: [{ alg: "sha-256", since: 1 }] },
      { family: "hash", state: "optional", preferences: [] },
    ],
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("family")));
  assert.ok(result.errors.some((e) => e.includes("state")));
  assert.ok(result.errors.some((e) => e.includes("preferences")));
});

test("negotiateCapability grants the first preference the host supports at >= the requested version", () => {
  const hostAlgorithmTable = { hash: [{ alg: "sha-256", since: 1 }] }; // no sha3-256 yet
  const grant = negotiateCapability(
    {
      family: "hash",
      state: "optional",
      preferences: [
        { alg: "sha3-256", since: 4 },
        { alg: "sha-256", since: 1 },
      ],
    },
    hostAlgorithmTable
  );
  assert.deepEqual(grant, { granted: true, family: "hash", alg: "sha-256", since: 1 });
});

test("negotiateCapability never falls back to a deprecated algorithm, even if it's the only one present", () => {
  const hostAlgorithmTable = { hash: [{ alg: "md5", since: 1, deprecated: true }] };
  const grant = negotiateCapability(
    {
      family: "hash",
      state: "optional",
      preferences: [
        { alg: "sha3-256", since: 4 },
        { alg: "sha-256", since: 1 },
      ],
    },
    hostAlgorithmTable
  );
  assert.equal(grant.granted, false);
  assert.equal(grant.state, "optional");
  assert.match(grant.reason, /deprecated|unavailable/);
});

test("a required capability with no acceptable algorithm rejects, an optional one just degrades", () => {
  const hostAlgorithmTable = { hash: [] };
  const requiredResult = negotiateCapabilities(
    [{ family: "hash", state: "required", preferences: [{ alg: "sha-256", since: 1 }] }],
    hostAlgorithmTable
  );
  assert.equal(requiredResult.rejected, true);
  assert.equal(requiredResult.missingRequired.length, 1);

  const optionalResult = negotiateCapabilities(
    [{ family: "hash", state: "optional", preferences: [{ alg: "sha-256", since: 1 }] }],
    hostAlgorithmTable
  );
  assert.equal(optionalResult.rejected, false);
  assert.equal(optionalResult.degradedOptional.length, 1);
});

test("negotiateCapability version-gates even a present, non-deprecated algorithm below 'since'", () => {
  const hostAlgorithmTable = { hash: [{ alg: "sha3-256", since: 2 }] }; // host only has v2, script needs v4
  const grant = negotiateCapability(
    { family: "hash", state: "optional", preferences: [{ alg: "sha3-256", since: 4 }] },
    hostAlgorithmTable
  );
  assert.equal(grant.granted, false);
});
