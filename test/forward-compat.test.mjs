import { test } from "node:test";
import assert from "node:assert/strict";

import { validateScript, evaluateFeatureAvailability } from "../src/validator.mjs";
import { loadAndValidate } from "../src/index.mjs";

test("forward-looking-greeter validates and declares persistent-storage optional at minVersion 2", async () => {
  const result = await loadAndValidate(
    new URL("../examples/forward-looking-greeter.shuttle.json", import.meta.url)
  );
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.deepEqual(result.requiredFeatures, ["object-messaging-same-sim"]);
  assert.deepEqual(result.optionalFeatures, ["persistent-storage"]);
  assert.deepEqual(result.featureRequirements["persistent-storage"], { state: "optional", minVersion: 2 });
  assert.deepEqual(result.featureRequirements["object-messaging-same-sim"], { state: "required", minVersion: 1 });
});

test("bare-string feature values still default to minVersion 1 (v0.1 shorthand unchanged)", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: { "object-messaging-same-sim": "required" },
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.featureRequirements["object-messaging-same-sim"], { state: "required", minVersion: 1 });
});

test("object-form feature entries reject a non-integer or zero minVersion", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: { "persistent-storage": { state: "optional", minVersion: 0 } },
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("minVersion")));
});

test("evaluateFeatureAvailability: required feature missing entirely rejects the whole script", () => {
  const decision = evaluateFeatureAvailability(
    { "object-messaging-same-sim": { state: "required", minVersion: 1 } },
    {} // host supports nothing
  );
  assert.equal(decision.loadable, false);
  assert.equal(decision.mode, "rejected");
  assert.deepEqual(decision.missingRequired, ["object-messaging-same-sim"]);
});

test("evaluateFeatureAvailability: required feature present but downlevel also rejects", () => {
  const decision = evaluateFeatureAvailability(
    { "object-messaging-same-sim": { state: "required", minVersion: 3 } },
    { "object-messaging-same-sim": 2 }
  );
  assert.equal(decision.loadable, false);
  assert.equal(decision.mode, "rejected");
  assert.deepEqual(decision.downlevelRequired, [
    { feature: "object-messaging-same-sim", minVersion: 3, hostVersion: 2 },
  ]);
});

test("evaluateFeatureAvailability: optional feature missing entirely degrades, does not reject", () => {
  const decision = evaluateFeatureAvailability(
    {
      "object-messaging-same-sim": { state: "required", minVersion: 1 },
      "persistent-storage": { state: "optional", minVersion: 2 },
    },
    { "object-messaging-same-sim": 1 } // persistent-storage absent entirely
  );
  assert.equal(decision.loadable, true);
  assert.equal(decision.mode, "degraded");
  assert.deepEqual(decision.unavailableOptional, [
    { feature: "persistent-storage", minVersion: 2, hostVersion: null },
  ]);
});

test("evaluateFeatureAvailability: optional feature present but downlevel degrades, does not reject", () => {
  const decision = evaluateFeatureAvailability(
    {
      "object-messaging-same-sim": { state: "required", minVersion: 1 },
      "persistent-storage": { state: "optional", minVersion: 2 },
    },
    { "object-messaging-same-sim": 1, "persistent-storage": 1 } // v1 only, script wants v2
  );
  assert.equal(decision.loadable, true);
  assert.equal(decision.mode, "degraded");
  assert.deepEqual(decision.downlevelOptional, [
    { feature: "persistent-storage", minVersion: 2, hostVersion: 1 },
  ]);
});

test("evaluateFeatureAvailability: everything satisfied is mode 'full'", () => {
  const decision = evaluateFeatureAvailability(
    {
      "object-messaging-same-sim": { state: "required", minVersion: 1 },
      "persistent-storage": { state: "optional", minVersion: 2 },
    },
    { "object-messaging-same-sim": 1, "persistent-storage": 2 }
  );
  assert.equal(decision.loadable, true);
  assert.equal(decision.mode, "full");
  assert.deepEqual(decision.available.map((a) => a.feature).sort(), [
    "object-messaging-same-sim",
    "persistent-storage",
  ]);
});
