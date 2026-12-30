// Hand-written validator for the Shuttle script package format (docs/FORMAT.md).
// No external schema-validator dependency, matching the no-frills style used across
// other AvioWeave repos (e.g. decals). Mirrors src/schema.mjs's JSON Schema by hand;
// test/validator.test.mjs cross-checks the two don't drift.

import { FEATURE_IDS, FEATURE_STATES, LANGUAGES } from "./schema.mjs";
import { validateCapabilities } from "./crypto.mjs";
import { validateSecretsDeclarations } from "./secrets.mjs";
import { validateLowPowerConfig } from "./low-power.mjs";
import { validateSleepWakeConfig } from "./sleep.mjs";

/**
 * @typedef {{ valid: boolean, errors: string[], requiredFeatures: string[],
 *   optionalFeatures: string[] }} ValidationResult
 */

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function isPositiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Normalize a single `features[id]` entry into { state, minVersion }. Accepts the v0.1
 * plain string form ("required"/"optional", implying minVersion 1, unchanged) or the
 * forward-compatibility object form { state, minVersion } from docs/FORWARD-COMPAT.md.
 * Returns null if the shape is invalid.
 */
function normalizeFeatureEntry(raw) {
  if (raw === "required" || raw === "optional") {
    return { state: raw, minVersion: 1 };
  }
  if (isPlainObject(raw) && FEATURE_STATES.includes(raw.state)) {
    const minVersion = raw.minVersion === undefined ? 1 : raw.minVersion;
    return { state: raw.state, minVersion };
  }
  return null;
}

/**
 * Validate a parsed Shuttle script package object against the v0.1 format.
 * Does not execute or parse `script` — only checks the manifest shape.
 * @param {unknown} doc
 * @returns {ValidationResult}
 */
export function validateScript(doc) {
  const errors = [];
  const requiredFeatures = [];
  const optionalFeatures = [];

  if (!isPlainObject(doc)) {
    return { valid: false, errors: ["document must be a JSON object"], requiredFeatures, optionalFeatures };
  }

  const allowedTopLevel = new Set([
    "shuttleVersion",
    "metadata",
    "features",
    "budget",
    "language",
    "script",
    "capabilities",
    "secrets",
    "lowPower",
    "sleepWake",
  ]);
  for (const key of Object.keys(doc)) {
    if (!allowedTopLevel.has(key)) {
      errors.push(`unexpected top-level field "${key}"`);
    }
  }

  if (doc.shuttleVersion !== "0.1") {
    errors.push(`shuttleVersion must be "0.1" (got ${JSON.stringify(doc.shuttleVersion)})`);
  }

  // metadata
  if (!isPlainObject(doc.metadata)) {
    errors.push("metadata must be an object");
  } else {
    const m = doc.metadata;
    const allowedMeta = new Set(["name", "version", "author", "description", "targetEngineLevel"]);
    for (const key of Object.keys(m)) {
      if (!allowedMeta.has(key)) errors.push(`unexpected metadata field "${key}"`);
    }
    if (!isNonEmptyString(m.name)) errors.push("metadata.name must be a non-empty string");
    if (!isNonEmptyString(m.version)) errors.push("metadata.version must be a non-empty string");
    if (!isNonEmptyString(m.author)) errors.push("metadata.author must be a non-empty string");
    if (m.description !== undefined && typeof m.description !== "string") {
      errors.push("metadata.description must be a string");
    }
    if (!(Number.isInteger(m.targetEngineLevel) && m.targetEngineLevel >= 1)) {
      errors.push("metadata.targetEngineLevel must be an integer >= 1");
    }
  }

  // features
  const featureRequirements = {};
  if (doc.features !== undefined) {
    if (!isPlainObject(doc.features)) {
      errors.push("features must be an object");
    } else {
      for (const [key, value] of Object.entries(doc.features)) {
        if (!FEATURE_IDS.includes(key)) {
          errors.push(`unknown feature id "${key}" (known: ${FEATURE_IDS.join(", ")})`);
          continue;
        }
        const normalized = normalizeFeatureEntry(value);
        if (!normalized) {
          errors.push(
            `features["${key}"] must be one of ${FEATURE_STATES.join(", ")}, or an object { state, minVersion } (got ${JSON.stringify(value)})`
          );
          continue;
        }
        if (!(Number.isInteger(normalized.minVersion) && normalized.minVersion >= 1)) {
          errors.push(`features["${key}"].minVersion must be an integer >= 1 (got ${JSON.stringify(normalized.minVersion)})`);
          continue;
        }
        featureRequirements[key] = normalized;
        if (normalized.state === "required") requiredFeatures.push(key);
        else optionalFeatures.push(key);
      }
    }
  }

  // budget
  if (!isPlainObject(doc.budget)) {
    errors.push("budget must be an object");
  } else {
    const b = doc.budget;
    const allowedBudget = new Set(["cpuMsPerTick", "memoryKB", "tickHz"]);
    for (const key of Object.keys(b)) {
      if (!allowedBudget.has(key)) errors.push(`unexpected budget field "${key}"`);
    }
    if (!isPositiveNumber(b.cpuMsPerTick)) errors.push("budget.cpuMsPerTick must be a number > 0");
    if (!isPositiveNumber(b.memoryKB)) errors.push("budget.memoryKB must be a number > 0");
    if (!isPositiveNumber(b.tickHz)) errors.push("budget.tickHz must be a number > 0");
  }

  // language
  if (!LANGUAGES.includes(doc.language)) {
    errors.push(`language must be one of ${LANGUAGES.join(", ")} (got ${JSON.stringify(doc.language)})`);
  }

  // script
  if (!isNonEmptyString(doc.script)) {
    errors.push("script must be a non-empty string");
  }

  // capabilities (docs/CRYPTO.md)
  const capabilitiesResult = validateCapabilities(doc.capabilities);
  errors.push(...capabilitiesResult.errors);

  // secrets (docs/SECRETS-AND-VARS.md)
  const secretsResult = validateSecretsDeclarations(doc.secrets);
  errors.push(...secretsResult.errors);

  // lowPower (docs/LOW-POWER-MODE.md)
  const lowPowerResult = validateLowPowerConfig(doc.lowPower);
  errors.push(...lowPowerResult.errors);

  // sleepWake (docs/SLEEP-WAKE.md)
  const sleepWakeResult = validateSleepWakeConfig(doc.sleepWake);
  errors.push(...sleepWakeResult.errors);

  return {
    valid: errors.length === 0,
    errors,
    requiredFeatures: requiredFeatures.sort(),
    optionalFeatures: optionalFeatures.sort(),
    featureRequirements,
    capabilities: capabilitiesResult.normalized,
    secrets: secretsResult.normalized,
    lowPower: lowPowerResult.normalized,
    sleepWake: sleepWakeResult.normalized,
  };
}

/**
 * Given a host's feature policy (which feature ids it allows at all), decide whether a
 * validated script can load, and in what mode.
 * @param {ValidationResult} validation
 * @param {Set<string>|string[]} allowedFeatures feature ids the host permits
 * @returns {{ loadable: boolean, mode: "full"|"degraded"|"rejected",
 *   missingRequired: string[], degradedOptional: string[] }}
 */
export function decideHostLoad(validation, allowedFeatures) {
  const allowed = new Set(allowedFeatures);
  const missingRequired = validation.requiredFeatures.filter((f) => !allowed.has(f));
  const degradedOptional = validation.optionalFeatures.filter((f) => !allowed.has(f));

  if (missingRequired.length > 0) {
    return { loadable: false, mode: "rejected", missingRequired, degradedOptional };
  }
  if (degradedOptional.length > 0) {
    return { loadable: true, mode: "degraded", missingRequired, degradedOptional };
  }
  return { loadable: true, mode: "full", missingRequired, degradedOptional };
}

/**
 * Forward-compatibility (docs/FORWARD-COMPAT.md): evaluate a script's declared feature
 * requirements (with per-feature minVersion) against a host's own feature-version
 * table, WITHOUT rejecting the whole script over an optional feature the host hasn't
 * shipped yet (or has only shipped at a lower version). A required feature that is
 * missing or downlevel still rejects the script outright, same as the non-versioned
 * decideHostLoad above.
 * @param {Record<string, { state: "required"|"optional", minVersion: number }>} featureRequirements
 * @param {Record<string, number>} hostFeatureVersions feature id -> highest version the
 *   host supports; a feature absent from this table is treated as unsupported.
 * @returns {{ loadable: boolean, mode: "full"|"degraded"|"rejected",
 *   missingRequired: string[],
 *   downlevelRequired: Array<{ feature: string, minVersion: number, hostVersion: number }>,
 *   unavailableOptional: Array<{ feature: string, minVersion: number, hostVersion: null }>,
 *   downlevelOptional: Array<{ feature: string, minVersion: number, hostVersion: number }>,
 *   available: Array<{ feature: string, minVersion: number, hostVersion: number }> }}
 */
export function evaluateFeatureAvailability(featureRequirements, hostFeatureVersions) {
  const hostVersions = hostFeatureVersions || {};
  const missingRequired = [];
  const downlevelRequired = [];
  const unavailableOptional = [];
  const downlevelOptional = [];
  const available = [];

  for (const [id, req] of Object.entries(featureRequirements || {})) {
    const hostVersion = hostVersions[id];
    const supported = typeof hostVersion === "number" && hostVersion >= 1;

    if (!supported) {
      if (req.state === "required") missingRequired.push(id);
      else unavailableOptional.push({ feature: id, minVersion: req.minVersion, hostVersion: null });
      continue;
    }
    if (hostVersion < req.minVersion) {
      if (req.state === "required") {
        downlevelRequired.push({ feature: id, minVersion: req.minVersion, hostVersion });
      } else {
        downlevelOptional.push({ feature: id, minVersion: req.minVersion, hostVersion });
      }
      continue;
    }
    available.push({ feature: id, minVersion: req.minVersion, hostVersion });
  }

  const rejected = missingRequired.length > 0 || downlevelRequired.length > 0;
  const degraded = unavailableOptional.length > 0 || downlevelOptional.length > 0;

  return {
    loadable: !rejected,
    mode: rejected ? "rejected" : degraded ? "degraded" : "full",
    missingRequired,
    downlevelRequired,
    unavailableOptional,
    downlevelOptional,
    available,
  };
}
