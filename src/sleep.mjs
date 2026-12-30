// Sleep / wake with state persistence (docs/SLEEP-WAKE.md).
// A script may voluntarily serialize its full state, stop consuming CPU/memory budget,
// and resume exactly where it left off on a wake trigger (an incoming message, a
// scheduled wake time, or a manual/host-triggered wake).

import { WAKE_TRIGGERS } from "./schema.mjs";

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @typedef {{ trigger: "message"|"scheduled-time"|"manual", wakeAtMs?: number,
 *   messageFilter?: string }} WakeConfig
 * @typedef {{ variables: Record<string, unknown>, pendingTimers: Array<unknown>,
 *   pendingSecretReads: Array<unknown>, sleptAt: number, wake: WakeConfig }} SleepState
 */

/**
 * Validate a script manifest's top-level `sleepWake` opt-in field. Shorthand boolean
 * or an explicit object, matching docs/LOW-POWER-MODE.md's opt-in style.
 * @param {unknown} sleepWake
 */
export function validateSleepWakeConfig(sleepWake) {
  const errors = [];
  if (sleepWake === undefined) return { errors, normalized: null };

  if (typeof sleepWake === "boolean") {
    return { errors, normalized: { optIn: sleepWake, idleTimeoutMs: null } };
  }

  if (isPlainObject(sleepWake)) {
    const optIn = sleepWake.optIn;
    const idleTimeoutMs = sleepWake.idleTimeoutMs ?? null;
    if (typeof optIn !== "boolean") errors.push("sleepWake.optIn must be a boolean");
    if (idleTimeoutMs !== null && !(typeof idleTimeoutMs === "number" && idleTimeoutMs > 0)) {
      errors.push("sleepWake.idleTimeoutMs must be a number > 0 when present");
    }
    return { errors, normalized: { optIn, idleTimeoutMs } };
  }

  errors.push("sleepWake must be a boolean or { optIn: boolean, idleTimeoutMs?: number }");
  return { errors, normalized: null };
}

/**
 * Serialize a script's full runtime state into a sleep snapshot (a plain JSON string,
 * so it round-trips through any host storage with no special handling). Everything
 * that must round-trip per docs/SLEEP-WAKE.md: declared variables, timers in flight,
 * and any pending secrets/var reads that hadn't resolved yet.
 * @param {{ variables?: Record<string, unknown>, pendingTimers?: unknown[],
 *   pendingSecretReads?: unknown[], wake: WakeConfig }} state
 * @returns {string}
 */
export function serializeSleepState(state) {
  if (!isPlainObject(state) || !isPlainObject(state.wake) || !WAKE_TRIGGERS.includes(state.wake.trigger)) {
    throw new Error(`serializeSleepState: state.wake.trigger must be one of ${WAKE_TRIGGERS.join(", ")}`);
  }
  return JSON.stringify({
    asleep: true,
    variables: state.variables ?? {},
    pendingTimers: state.pendingTimers ?? [],
    pendingSecretReads: state.pendingSecretReads ?? [],
    sleptAt: state.sleptAt ?? Date.now(),
    wake: state.wake,
  });
}

/**
 * Restore a sleep snapshot produced by serializeSleepState back into a plain state
 * object, with every field round-tripped byte-for-byte through JSON.
 * @param {string} serialized
 * @returns {SleepState}
 */
export function restoreSleepState(serialized) {
  const parsed = JSON.parse(serialized);
  if (!isPlainObject(parsed) || parsed.asleep !== true) {
    throw new Error("restoreSleepState: not a valid Shuttle sleep snapshot");
  }
  return {
    variables: parsed.variables,
    pendingTimers: parsed.pendingTimers,
    pendingSecretReads: parsed.pendingSecretReads,
    sleptAt: parsed.sleptAt,
    wake: parsed.wake,
  };
}

/**
 * Decide whether a sleeping script should wake, given its wake config and the current
 * moment. "manual" never self-wakes here -- it is only ever woken by an explicit host
 * action outside this function, by design.
 * @param {WakeConfig} wakeConfig
 * @param {{ now?: number, incomingMessage?: unknown }} [context]
 * @returns {boolean}
 */
export function shouldWake(wakeConfig, context = {}) {
  if (!wakeConfig || !WAKE_TRIGGERS.includes(wakeConfig.trigger)) return false;
  if (wakeConfig.trigger === "manual") return false;
  if (wakeConfig.trigger === "scheduled-time") {
    const now = context.now ?? Date.now();
    return typeof wakeConfig.wakeAtMs === "number" && now >= wakeConfig.wakeAtMs;
  }
  if (wakeConfig.trigger === "message") {
    return context.incomingMessage !== undefined && context.incomingMessage !== null;
  }
  return false;
}
