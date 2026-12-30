import { test } from "node:test";
import assert from "node:assert/strict";

import { validateScript } from "../src/validator.mjs";
import { serializeSleepState, restoreSleepState, shouldWake } from "../src/sleep.mjs";
import { loadAndValidate } from "../src/index.mjs";

test("idle-sign-sleeper validates and opts into sleepWake with a 60s idle timeout", async () => {
  const result = await loadAndValidate(new URL("../examples/idle-sign-sleeper.shuttle.json", import.meta.url));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.deepEqual(result.sleepWake, { optIn: true, idleTimeoutMs: 60000 });
});

test("bare-boolean sleepWake shorthand normalizes with a null idleTimeoutMs", () => {
  const result = validateScript({
    shuttleVersion: "0.1",
    metadata: { name: "x", version: "1.0.0", author: "a", targetEngineLevel: 1 },
    features: {},
    sleepWake: true,
    budget: { cpuMsPerTick: 1, memoryKB: 1, tickHz: 1 },
    language: "shuttle-js-subset@1",
    script: "noop();",
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.sleepWake, { optIn: true, idleTimeoutMs: null });
});

test("a full realistic sleep snapshot round-trips every field exactly through serialize/restore", () => {
  const originalState = {
    variables: { greetCount: 42, lastVisitor: "avatar-77" },
    pendingTimers: [{ id: "timer-1", fireAtMs: 1735660800000, type: "auto-close" }],
    pendingSecretReads: [{ name: "display-locale", scope: "client", requestedAtMs: 1735660700000 }],
    sleptAt: 1735660600000,
    wake: { trigger: "scheduled-time", wakeAtMs: 1735747000000 },
  };

  const serialized = serializeSleepState(originalState);
  assert.equal(typeof serialized, "string");

  const restored = restoreSleepState(serialized);
  assert.deepEqual(restored.variables, originalState.variables);
  assert.deepEqual(restored.pendingTimers, originalState.pendingTimers);
  assert.deepEqual(restored.pendingSecretReads, originalState.pendingSecretReads);
  assert.equal(restored.sleptAt, originalState.sleptAt);
  assert.deepEqual(restored.wake, originalState.wake);
});

test("serializeSleepState requires a valid wake trigger, rejects a malformed one up front", () => {
  assert.throws(() => serializeSleepState({ wake: { trigger: "whenever-i-feel-like-it" } }), /trigger/);
  assert.throws(() => serializeSleepState({}), /trigger/);
});

test("restoreSleepState rejects a snapshot that isn't actually a sleep snapshot", () => {
  assert.throws(() => restoreSleepState(JSON.stringify({ asleep: false })), /sleep snapshot/);
});

test("shouldWake: scheduled-time wakes once 'now' reaches wakeAtMs, not before", () => {
  const wake = { trigger: "scheduled-time", wakeAtMs: 1000 };
  assert.equal(shouldWake(wake, { now: 999 }), false);
  assert.equal(shouldWake(wake, { now: 1000 }), true);
  assert.equal(shouldWake(wake, { now: 1001 }), true);
});

test("shouldWake: message trigger wakes the instant an incoming message is present", () => {
  const wake = { trigger: "message" };
  assert.equal(shouldWake(wake, {}), false);
  assert.equal(shouldWake(wake, { incomingMessage: { type: "touch_start" } }), true);
});

test("shouldWake: manual trigger never self-wakes -- only an explicit host action wakes it", () => {
  const wake = { trigger: "manual" };
  assert.equal(shouldWake(wake, { now: Number.MAX_SAFE_INTEGER, incomingMessage: { type: "anything" } }), false);
});
