// Cooperative low-power / degraded-operation mode (docs/LOW-POWER-MODE.md).
// A scripter-OPTED-IN voluntary tier on top of time-dilation (docs/TIME-DILATION.md):
// time dilation always applies regardless of opt-in; a script that also opts into
// lowPower additionally widens its own poll/check interval when the host signals it is
// overloaded. A script that never opts in just keeps running at whatever tick rate
// time-dilation already gives it -- this never replaces that mechanism.

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @typedef {{ optIn: boolean, pollMultiplier: number }} LowPowerConfig
 */

const DEFAULT_POLL_MULTIPLIER = 4;

/**
 * Validate a script manifest's top-level `lowPower` field. Accepts a bare boolean
 * (shorthand for { optIn: value, pollMultiplier: 4 }) or an explicit object.
 * @param {unknown} lowPower
 * @returns {{ errors: string[], normalized: LowPowerConfig|null }}
 */
export function validateLowPowerConfig(lowPower) {
  const errors = [];
  if (lowPower === undefined) return { errors, normalized: null };

  if (typeof lowPower === "boolean") {
    return { errors, normalized: { optIn: lowPower, pollMultiplier: DEFAULT_POLL_MULTIPLIER } };
  }

  if (isPlainObject(lowPower)) {
    const optIn = lowPower.optIn;
    const pollMultiplier = lowPower.pollMultiplier === undefined ? DEFAULT_POLL_MULTIPLIER : lowPower.pollMultiplier;
    if (typeof optIn !== "boolean") errors.push("lowPower.optIn must be a boolean");
    if (!(typeof pollMultiplier === "number" && pollMultiplier >= 1)) {
      errors.push("lowPower.pollMultiplier must be a number >= 1");
    }
    return { errors, normalized: { optIn, pollMultiplier } };
  }

  errors.push("lowPower must be a boolean or { optIn: boolean, pollMultiplier?: number }");
  return { errors, normalized: null };
}

/**
 * Apply a host's low-power signal ON TOP of whatever interval time-dilation already
 * computed. A script that didn't opt in (no lowPowerConfig, or optIn: false) is
 * returned unchanged regardless of whether the signal is active.
 * @param {number} effectiveTickIntervalMs output of docs/TIME-DILATION.md's model
 * @param {LowPowerConfig|null} lowPowerConfig
 * @param {boolean} signalActive whether the host is currently signalling low-power
 * @returns {number} the final tick interval, widened further if applicable
 */
export function applyLowPowerSignal(effectiveTickIntervalMs, lowPowerConfig, signalActive) {
  if (!lowPowerConfig || !lowPowerConfig.optIn || !signalActive) {
    return effectiveTickIntervalMs;
  }
  return effectiveTickIntervalMs * lowPowerConfig.pollMultiplier;
}
