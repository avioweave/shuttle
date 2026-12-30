import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { validateScript, decideHostLoad } from "../src/validator.mjs";
import { SHUTTLE_SCHEMA, FEATURE_IDS } from "../src/schema.mjs";
import { loadAndValidate } from "../src/index.mjs";
import { simulateDilation, hostDilation, finalTickInterval } from "../src/dilation.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(__dirname, "..", "examples");
const invalidDir = join(__dirname, "fixtures", "invalid");

async function jsonFilesIn(dir) {
  const files = await readdir(dir);
  return files.filter((f) => f.endsWith(".shuttle.json")).sort();
}

test("schema.mjs feature registry matches validator's known feature ids", () => {
  const schemaFeatureIds = Object.keys(SHUTTLE_SCHEMA.properties.features.properties);
  assert.deepEqual([...schemaFeatureIds].sort(), [...FEATURE_IDS].sort());
});

test("every example script validates successfully", async () => {
  const files = await jsonFilesIn(examplesDir);
  assert.ok(files.length >= 3, "expected at least 3 example scripts");

  for (const file of files) {
    const result = await loadAndValidate(join(examplesDir, file));
    assert.equal(result.valid, true, `${file} should be valid, got errors: ${JSON.stringify(result.errors)}`);
    assert.equal(result.parseError, null);
  }
});

test("door-touch-open declares same-sim messaging as required", async () => {
  const result = await loadAndValidate(join(examplesDir, "door-touch-open.shuttle.json"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.requiredFeatures, ["object-messaging-same-sim"]);
  assert.deepEqual(result.optionalFeatures, []);
});

test("weather-sign declares http-request and persistent-storage as optional", async () => {
  const result = await loadAndValidate(join(examplesDir, "weather-sign.shuttle.json"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.requiredFeatures, []);
  assert.deepEqual(result.optionalFeatures.sort(), ["http-request", "object-messaging-same-sim", "persistent-storage"].sort());
});

test("client-particle-effect declares no features at all", async () => {
  const result = await loadAndValidate(join(examplesDir, "client-particle-effect.shuttle.json"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.requiredFeatures, []);
  assert.deepEqual(result.optionalFeatures, []);
});

test("cross-sim-beacon requires cross-sim messaging, which a client-only host must reject", async () => {
  const result = await loadAndValidate(join(examplesDir, "cross-sim-beacon.shuttle.json"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.requiredFeatures, ["object-messaging-cross-sim"]);

  const clientOnlyHost = decideHostLoad(result, ["client-to-client-messaging"]);
  assert.equal(clientOnlyHost.mode, "rejected");
  assert.deepEqual(clientOnlyHost.missingRequired, ["object-messaging-cross-sim"]);

  const serverHost = decideHostLoad(result, ["object-messaging-cross-sim", "client-to-client-messaging"]);
  assert.equal(serverHost.mode, "full");
});

test("weather-sign degrades instead of rejecting when http-request is disallowed", async () => {
  const result = await loadAndValidate(join(examplesDir, "weather-sign.shuttle.json"));
  const decision = decideHostLoad(result, ["object-messaging-same-sim"]); // http-request, persistent-storage disallowed
  assert.equal(decision.loadable, true);
  assert.equal(decision.mode, "degraded");
  assert.deepEqual(decision.degradedOptional.sort(), ["http-request", "persistent-storage"]);
});

test("every deliberately-malformed fixture fails validation", async () => {
  const files = await jsonFilesIn(invalidDir);
  assert.ok(files.length >= 3, "expected at least 3 invalid fixtures");

  for (const file of files) {
    const result = await loadAndValidate(join(invalidDir, file));
    assert.equal(result.valid, false, `${file} should be INVALID but passed validation`);
    assert.ok(result.errors.length > 0, `${file} should report at least one error`);
  }
});

test("not-json.shuttle.json reports a JSON parse error, not a schema error", async () => {
  const result = await loadAndValidate(join(invalidDir, "not-json.shuttle.json"));
  assert.equal(result.valid, false);
  assert.match(result.parseError, /invalid JSON/);
});

test("unknown feature id is rejected by name", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: { "teleport-anywhere": "required" },
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("teleport-anywhere")));
});

test("simulateDilation stays at full speed within budget", () => {
  const budget = { cpuMsPerTick: 2, memoryKB: 64, tickHz: 10 };
  const trace = simulateDilation(budget, [
    { cpuMsUsed: 1, memoryKBUsed: 20 },
    { cpuMsUsed: 1.2, memoryKBUsed: 25 },
  ]);
  for (const point of trace) {
    assert.equal(point.dilation, 1);
    assert.equal(point.effectiveTickHz, 10);
  }
});

test("simulateDilation throttles tick rate on sustained overrun, matching the worked example", () => {
  const budget = { cpuMsPerTick: 2, memoryKB: 999999, tickHz: 10 };
  // Feed enough identical over-budget samples that the EWMA converges near 5ms.
  const samples = Array.from({ length: 40 }, () => ({ cpuMsUsed: 5, memoryKBUsed: 1 }));
  const trace = simulateDilation(budget, samples);
  const last = trace[trace.length - 1];

  assert.ok(Math.abs(last.ewmaCpuMs - 5) < 0.05, `ewmaCpuMs should converge near 5, got ${last.ewmaCpuMs}`);
  assert.ok(Math.abs(last.cpuPressure - 2.5) < 0.05);
  assert.ok(Math.abs(last.dilation - 6.25) < 0.1, `dilation should converge near 6.25, got ${last.dilation}`);
  assert.ok(Math.abs(last.effectiveTickHz - 1.6) < 0.05);
  assert.ok(last.dilation > 1 && last.dilation < 16, "should throttle but stay under the default ceiling");
});

test("simulateDilation never throttles past the configured maxDilation ceiling", () => {
  const budget = { cpuMsPerTick: 1, memoryKB: 999999, tickHz: 10 };
  const samples = Array.from({ length: 100 }, () => ({ cpuMsUsed: 1000, memoryKBUsed: 1 }));
  const trace = simulateDilation(budget, samples, { maxDilation: 16 });
  const last = trace[trace.length - 1];
  assert.ok(last.dilation <= 16);
  assert.ok(last.effectiveTickHz >= 10 / 16);
});

test("simulateDilation recovers to full speed once load drops back under budget", () => {
  const budget = { cpuMsPerTick: 2, memoryKB: 999999, tickHz: 10 };
  const heavy = Array.from({ length: 30 }, () => ({ cpuMsUsed: 10, memoryKBUsed: 1 }));
  const light = Array.from({ length: 60 }, () => ({ cpuMsUsed: 0.5, memoryKBUsed: 1 }));
  const trace = simulateDilation(budget, [...heavy, ...light]);

  const midPoint = trace[heavy.length - 1];
  const endPoint = trace[trace.length - 1];
  assert.ok(midPoint.dilation > 1, "should be dilated during the heavy phase");
  assert.ok(endPoint.dilation < midPoint.dilation, "should recover after load drops");
  assert.equal(endPoint.dilation, 1, "should fully recover to full speed given enough light ticks");
});

test("hostDilation and finalTickInterval combine per docs/TIME-DILATION.md", () => {
  const budget = { cpuMsPerTick: 2, memoryKB: 999999, tickHz: 10 };
  const { dilation: hostD } = hostDilation(/* totalEwmaCpuMs */ 50, /* hostCpuCapacityMsPerTick */ 10);
  assert.ok(hostD > 1, "host should be under pressure when total load exceeds capacity");

  const interval = finalTickInterval(budget, /* scriptDilation */ 1, hostD);
  assert.ok(interval > 1000 / budget.tickHz, "final interval should be slower than the undilated interval");
});
