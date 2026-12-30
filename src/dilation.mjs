// Time-dilation model (docs/TIME-DILATION.md), implemented as pure functions over a
// list of hypothetical per-tick resource samples. No live tick loop here — this is the
// formula and a way to demonstrate/test it against a script's declared budget.

const EWMA_ALPHA = 0.2;
const DEFAULT_MAX_DILATION = 16;
const DEFAULT_MAX_HOST_DILATION = 8;
const HOST_DILATION_EXPONENT = 1.5;
const SCRIPT_DILATION_EXPONENT = 2;

/**
 * @typedef {{ cpuMsUsed: number, memoryKBUsed: number }} TickSample
 * @typedef {{ cpuMsPerTick: number, memoryKB: number, tickHz: number }} Budget
 */

/**
 * Run the per-script EWMA + pressure + dilation model over a sequence of samples.
 * @param {Budget} budget
 * @param {TickSample[]} samples
 * @param {{ maxDilation?: number }} [options]
 * @returns {Array<{ tick: number, ewmaCpuMs: number, ewmaMemKB: number,
 *   cpuPressure: number, memPressure: number, pressure: number, dilation: number,
 *   effectiveTickHz: number, effectiveTickIntervalMs: number }>}
 */
export function simulateDilation(budget, samples, options = {}) {
  const maxDilation = options.maxDilation ?? DEFAULT_MAX_DILATION;
  if (!(budget && budget.cpuMsPerTick > 0 && budget.memoryKB > 0 && budget.tickHz > 0)) {
    throw new Error("simulateDilation: budget must have positive cpuMsPerTick, memoryKB, tickHz");
  }

  let ewmaCpuMs = null;
  let ewmaMemKB = null;
  const trace = [];

  samples.forEach((sample, index) => {
    ewmaCpuMs = ewmaCpuMs === null
      ? sample.cpuMsUsed
      : EWMA_ALPHA * sample.cpuMsUsed + (1 - EWMA_ALPHA) * ewmaCpuMs;
    ewmaMemKB = ewmaMemKB === null
      ? sample.memoryKBUsed
      : EWMA_ALPHA * sample.memoryKBUsed + (1 - EWMA_ALPHA) * ewmaMemKB;

    const cpuPressure = ewmaCpuMs / budget.cpuMsPerTick;
    const memPressure = ewmaMemKB / budget.memoryKB;
    const pressure = Math.max(cpuPressure, memPressure);

    const dilation = pressure <= 1
      ? 1
      : Math.min(pressure ** SCRIPT_DILATION_EXPONENT, maxDilation);

    const effectiveTickHz = budget.tickHz / dilation;
    const effectiveTickIntervalMs = 1000 / effectiveTickHz;

    trace.push({
      tick: index,
      ewmaCpuMs,
      ewmaMemKB,
      cpuPressure,
      memPressure,
      pressure,
      dilation,
      effectiveTickHz,
      effectiveTickIntervalMs,
    });
  });

  return trace;
}

/**
 * Host-wide pressure/dilation from the aggregate EWMA CPU of every active script.
 * @param {number} totalEwmaCpuMs sum of every active script's ewmaCpuMs this tick
 * @param {number} hostCpuCapacityMsPerTick
 * @param {{ maxHostDilation?: number }} [options]
 */
export function hostDilation(totalEwmaCpuMs, hostCpuCapacityMsPerTick, options = {}) {
  const maxHostDilation = options.maxHostDilation ?? DEFAULT_MAX_HOST_DILATION;
  if (!(hostCpuCapacityMsPerTick > 0)) {
    throw new Error("hostDilation: hostCpuCapacityMsPerTick must be > 0");
  }
  const hostPressure = totalEwmaCpuMs / hostCpuCapacityMsPerTick;
  const dilation = hostPressure <= 1
    ? 1
    : Math.min(hostPressure ** HOST_DILATION_EXPONENT, maxHostDilation);
  return { hostPressure, dilation };
}

/**
 * Combine a script's own dilation with the host-wide dilation to get the final
 * effective tick interval, per docs/TIME-DILATION.md's "Combining the two".
 * @param {Budget} budget
 * @param {number} scriptDilation
 * @param {number} hostDilationFactor
 */
export function finalTickInterval(budget, scriptDilation, hostDilationFactor) {
  const finalDilationFactor = Math.max(scriptDilation, hostDilationFactor);
  return (1000 / budget.tickHz) * finalDilationFactor;
}

export const CONSTANTS = Object.freeze({
  EWMA_ALPHA,
  DEFAULT_MAX_DILATION,
  DEFAULT_MAX_HOST_DILATION,
  HOST_DILATION_EXPONENT,
  SCRIPT_DILATION_EXPONENT,
});
