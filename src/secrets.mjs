// Secrets & variables access model (docs/SECRETS-AND-VARS.md).
// Scopes (client / script-instance / host) crossed with access modes (read-only /
// read-write / write-only), declared in the manifest the same way feature flags are.
// write-only exists specifically so a script can SET a value it can never read back.

import { SECRET_SCOPES, SECRET_ACCESS_MODES } from "./schema.mjs";

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @typedef {{ name: string, scope: "client"|"script-instance"|"host",
 *   mode: "read-only"|"read-write"|"write-only" }} SecretDeclaration
 */

/**
 * Validate a script manifest's top-level `secrets` array.
 * @param {unknown} secrets
 * @returns {{ errors: string[], normalized: SecretDeclaration[] }}
 */
export function validateSecretsDeclarations(secrets) {
  const errors = [];
  if (secrets === undefined) return { errors, normalized: [] };
  if (!Array.isArray(secrets)) {
    errors.push("secrets must be an array");
    return { errors, normalized: [] };
  }

  const normalized = [];
  const seen = new Set();
  secrets.forEach((decl, i) => {
    if (!isPlainObject(decl)) {
      errors.push(`secrets[${i}] must be an object`);
      return;
    }
    const { name, scope, mode } = decl;
    if (typeof name !== "string" || name.length === 0) {
      errors.push(`secrets[${i}].name must be a non-empty string`);
    }
    if (!SECRET_SCOPES.includes(scope)) {
      errors.push(`secrets[${i}].scope must be one of ${SECRET_SCOPES.join(", ")} (got ${JSON.stringify(scope)})`);
    }
    if (!SECRET_ACCESS_MODES.includes(mode)) {
      errors.push(`secrets[${i}].mode must be one of ${SECRET_ACCESS_MODES.join(", ")} (got ${JSON.stringify(mode)})`);
    }
    const key = `${scope}::${name}`;
    if (seen.has(key)) {
      errors.push(`secrets[${i}] duplicate declaration for "${name}" in scope "${scope}"`);
    }
    seen.add(key);
    normalized.push(decl);
  });

  return { errors, normalized };
}

/**
 * @typedef {"grant"|"deny"|"read-only"} GrantDecision a literal access mode means
 *   "granted, but downgraded to this mode" (e.g. a requested read-write downgraded to
 *   read-only).
 * @typedef {Record<string, Record<string, GrantDecision>>} HostGrantTable
 *   keyed scope -> name (or "*" default) -> decision.
 */

/**
 * Check every declared secret/variable against a host's scope x mode grant table.
 * @param {SecretDeclaration[]} declarations
 * @param {HostGrantTable} hostGrantTable
 * @returns {Array<{ name: string, scope: string, requestedMode: string,
 *   grantedMode: string|null, denied: boolean, downgraded: boolean }>}
 */
export function checkAccessGrants(declarations, hostGrantTable) {
  return declarations.map((decl) => {
    const scopeTable = (hostGrantTable && hostGrantTable[decl.scope]) || {};
    const decision = scopeTable[decl.name] ?? scopeTable["*"] ?? "deny";

    if (decision === "deny") {
      return { name: decl.name, scope: decl.scope, requestedMode: decl.mode, grantedMode: null, denied: true, downgraded: false };
    }
    if (decision === "grant") {
      return { name: decl.name, scope: decl.scope, requestedMode: decl.mode, grantedMode: decl.mode, denied: false, downgraded: false };
    }
    // Any other value is itself a mode: a downgrade to a less-privileged access mode.
    return {
      name: decl.name,
      scope: decl.scope,
      requestedMode: decl.mode,
      grantedMode: decision,
      denied: false,
      downgraded: decision !== decl.mode,
    };
  });
}
