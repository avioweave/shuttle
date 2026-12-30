// Built-in encryption capability declarations (docs/CRYPTO.md).
// Scripts never reimplement crypto primitives themselves (unlike LSL, which had zero
// built-in crypto and forced hand-ported XTEA). A script declares the ALGORITHM FAMILY
// it needs (hash/kdf/symmetric/asymmetric) plus an ordered, most-preferred-first list
// of { alg, since } preferences; the host negotiates against its own algorithm table
// and never silently substitutes a weaker algorithm than what matched.

import { CRYPTO_FAMILIES, FEATURE_STATES } from "./schema.mjs";

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @typedef {{ family: string, state: "required"|"optional",
 *   preferences: Array<{ alg: string, since: number }> }} CapabilityDeclaration
 */

/**
 * Validate a script manifest's top-level `capabilities` array.
 * @param {unknown} capabilities
 * @returns {{ errors: string[], normalized: CapabilityDeclaration[] }}
 */
export function validateCapabilities(capabilities) {
  const errors = [];
  if (capabilities === undefined) return { errors, normalized: [] };
  if (!Array.isArray(capabilities)) {
    errors.push("capabilities must be an array");
    return { errors, normalized: [] };
  }

  const normalized = [];
  capabilities.forEach((cap, i) => {
    if (!isPlainObject(cap)) {
      errors.push(`capabilities[${i}] must be an object`);
      return;
    }
    const { family, state, preferences } = cap;
    if (!CRYPTO_FAMILIES.includes(family)) {
      errors.push(`capabilities[${i}].family must be one of ${CRYPTO_FAMILIES.join(", ")} (got ${JSON.stringify(family)})`);
    }
    if (!FEATURE_STATES.includes(state)) {
      errors.push(`capabilities[${i}].state must be one of ${FEATURE_STATES.join(", ")} (got ${JSON.stringify(state)})`);
    }
    if (!Array.isArray(preferences) || preferences.length === 0) {
      errors.push(`capabilities[${i}].preferences must be a non-empty array, most-preferred algorithm first`);
    } else {
      preferences.forEach((pref, j) => {
        if (
          !isPlainObject(pref) ||
          typeof pref.alg !== "string" ||
          pref.alg.length === 0 ||
          !(Number.isInteger(pref.since) && pref.since >= 1)
        ) {
          errors.push(`capabilities[${i}].preferences[${j}] must be { alg: non-empty string, since: integer >= 1 }`);
        }
      });
    }
    normalized.push(cap);
  });

  return { errors, normalized };
}

/**
 * @typedef {{ alg: string, since: number, deprecated?: boolean }} HostAlgorithmEntry
 * @typedef {Record<string, HostAlgorithmEntry[]>} HostAlgorithmTable keyed by family
 */

/**
 * Negotiate one capability declaration against a host's algorithm table. Walks the
 * script's preference list in order (most-preferred first) and grants the FIRST
 * algorithm the host supports at >= the script's requested `since` version and that
 * the host has not flagged `deprecated`. Never falls back past a deprecated/insecure
 * entry to "whatever's available" — an unmatched preference list means no grant, not a
 * silent downgrade to something weak.
 * @param {CapabilityDeclaration} capability
 * @param {HostAlgorithmTable} hostAlgorithmTable
 * @returns {{ granted: true, family: string, alg: string, since: number } |
 *   { granted: false, family: string, state: "required"|"optional", reason: string }}
 */
export function negotiateCapability(capability, hostAlgorithmTable) {
  const hostList = (hostAlgorithmTable && hostAlgorithmTable[capability.family]) || [];

  for (const pref of capability.preferences) {
    const hostEntry = hostList.find(
      (entry) => entry.alg === pref.alg && !entry.deprecated && entry.since >= pref.since
    );
    if (hostEntry) {
      return { granted: true, family: capability.family, alg: pref.alg, since: hostEntry.since };
    }
  }

  return {
    granted: false,
    family: capability.family,
    state: capability.state,
    reason:
      capability.state === "required"
        ? "no acceptable algorithm available on this host at the requested version; script must be rejected (never silently downgraded to a legacy/deprecated algorithm)"
        : "no acceptable algorithm available on this host at the requested version; capability degrades to unavailable",
  };
}

/**
 * Negotiate every declared capability at once.
 * @param {CapabilityDeclaration[]} capabilities
 * @param {HostAlgorithmTable} hostAlgorithmTable
 */
export function negotiateCapabilities(capabilities, hostAlgorithmTable) {
  const results = capabilities.map((cap) => negotiateCapability(cap, hostAlgorithmTable));
  const missingRequired = results.filter((r) => !r.granted && r.state === "required");
  const degradedOptional = results.filter((r) => !r.granted && r.state === "optional");
  return {
    results,
    rejected: missingRequired.length > 0,
    missingRequired,
    degradedOptional,
  };
}
