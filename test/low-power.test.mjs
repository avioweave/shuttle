import { test } from "node:test";
import assert from "node:assert/strict";

import { validateScript } from "../src/validator.mjs";
import { applyLowPowerSignal } from "../src/low-power.mjs";
import { loadAndValidate } from "../src/index.mjs";

test("mailbox-poller validates and opts into low-power with an 8x poll multiplier", async () => {
  const result = await loadAndValidate(new URL("../examples/mailbox-poller.shuttle.json", import.meta.url));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.deepEqual(result.lowPower, { optIn: true, pollMultiplier: 8 });
});

test("bare-boolean lowPower shorthand normalizes to the default pollMultiplier of 4", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: {},
    lowPower: true,
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.lowPower, { optIn: true, pollMultiplier: 4 });
});

test("lowPower manifest shape is validated: non-boolean optIn, pollMultiplier < 1", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: {},
    lowPower: { optIn: "yes", pollMultiplier: 0.5 },
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("optIn")));
  assert.ok(result.errors.some((e) => e.includes("pollMultiplier")));
});

test("applyLowPowerSignal widens the already-dilated interval only while the signal is active", () => {
  const widened = applyLowPowerSignal(625, { optIn: true, pollMultiplier: 8 }, true);
  assert.equal(widened, 5000);

  const unaffectedBySignalClearing = applyLowPowerSignal(625, { optIn: true, pollMultiplier: 8 }, false);
  assert.equal(unaffectedBySignalClearing, 625);
});

test("applyLowPowerSignal leaves a non-opted-in script's interval untouched regardless of the signal", () => {
  assert.equal(applyLowPowerSignal(625, null, true), 625);
  assert.equal(applyLowPowerSignal(625, { optIn: false, pollMultiplier: 8 }, true), 625);
});

test("time dilation alone (no lowPower opt-in) still applies -- this is additive, never a replacement", () => {
  // A script that never declares lowPower keeps whatever time-dilation gave it.
  const timeDilatedInterval = 1600; // e.g. already-throttled per docs/TIME-DILATION.md
  assert.equal(applyLowPowerSignal(timeDilatedInterval, undefined, true), timeDilatedInterval);
});
