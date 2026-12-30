// Public entry point for @avioweave/shuttle's reference validator.

export { validateScript, decideHostLoad, evaluateFeatureAvailability } from "./validator.mjs";
export { SHUTTLE_SCHEMA, FEATURE_IDS, FEATURE_STATES, LANGUAGES, CRYPTO_FAMILIES, SECRET_SCOPES, SECRET_ACCESS_MODES, WAKE_TRIGGERS } from "./schema.mjs";
export { simulateDilation, hostDilation, finalTickInterval, CONSTANTS } from "./dilation.mjs";
export { validateCapabilities, negotiateCapability, negotiateCapabilities } from "./crypto.mjs";
export { validateSecretsDeclarations, checkAccessGrants } from "./secrets.mjs";
export { validateLowPowerConfig, applyLowPowerSignal } from "./low-power.mjs";
export { validateSleepWakeConfig, serializeSleepState, restoreSleepState, shouldWake } from "./sleep.mjs";

import { readFile } from "node:fs/promises";
import { validateScript } from "./validator.mjs";

/**
 * Load a .shuttle.json file from disk and validate it.
 * @param {string} path
 * @returns {Promise<{ path: string, doc: unknown|null, parseError: string|null } &
 *   import("./validator.mjs").ValidationResult>}
 */
export async function loadAndValidate(path) {
  let raw;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    return {
      path,
      doc: null,
      parseError: `could not read file: ${err.message}`,
      valid: false,
      errors: [`could not read file: ${err.message}`],
      requiredFeatures: [],
      optionalFeatures: [],
    };
  }

  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (err) {
    return {
      path,
      doc: null,
      parseError: `invalid JSON: ${err.message}`,
      valid: false,
      errors: [`invalid JSON: ${err.message}`],
      requiredFeatures: [],
      optionalFeatures: [],
    };
  }

  const result = validateScript(doc);
  return { path, doc, parseError: null, ...result };
}
