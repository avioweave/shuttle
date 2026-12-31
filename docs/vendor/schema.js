// Shuttle script package JSON Schema (draft 2020-12), as data.
// Kept in sync with docs/FORMAT.md's published schema block — the two must not drift;
// test/validator.test.mjs checks the hand-written validator in validator.mjs agrees
// with this object's constraints.

export const FEATURE_IDS = Object.freeze([
  "object-messaging-same-sim",
  "object-messaging-cross-sim",
  "http-request",
  "client-to-client-messaging",
  "persistent-storage",
  "physics-write",
]);

export const FEATURE_STATES = Object.freeze(["required", "optional"]);

export const LANGUAGES = Object.freeze(["shuttle-js-subset@1", "shuttle-rules@1"]);

// --- Forward-compatibility (docs/FORWARD-COMPAT.md) ---------------------------------
// A features[] value can still be the plain "required"/"optional" string (implying
// minVersion 1, unchanged from v0.1), or an object { state, minVersion } declaring the
// minimum version of that feature the script needs. See docs/FORWARD-COMPAT.md.

// --- Crypto capabilities (docs/CRYPTO.md) --------------------------------------------
export const CRYPTO_FAMILIES = Object.freeze(["hash", "kdf", "symmetric", "asymmetric"]);

// --- Secrets & variables access model (docs/SECRETS-AND-VARS.md) --------------------
export const SECRET_SCOPES = Object.freeze(["client", "script-instance", "host"]);
export const SECRET_ACCESS_MODES = Object.freeze(["read-only", "read-write", "write-only"]);

// --- Sleep/wake (docs/SLEEP-WAKE.md) -------------------------------------------------
export const WAKE_TRIGGERS = Object.freeze(["message", "scheduled-time", "manual"]);

export const SHUTTLE_SCHEMA = Object.freeze({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://avioweave.dev/shuttle/schema/0.1/script.json",
  title: "AvioWeave Shuttle script package",
  type: "object",
  required: ["shuttleVersion", "metadata", "features", "budget", "language", "script"],
  additionalProperties: false,
  properties: {
    shuttleVersion: { const: "0.1" },
    metadata: {
      type: "object",
      required: ["name", "version", "author", "targetEngineLevel"],
      additionalProperties: false,
      properties: {
        name: { type: "string", minLength: 1 },
        version: { type: "string", minLength: 1 },
        author: { type: "string", minLength: 1 },
        description: { type: "string" },
        targetEngineLevel: { type: "integer", minimum: 1 },
      },
    },
    features: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(
        FEATURE_IDS.map((id) => [id, { $ref: "#/$defs/featureState" }])
      ),
    },
    budget: {
      type: "object",
      required: ["cpuMsPerTick", "memoryKB", "tickHz"],
      additionalProperties: false,
      properties: {
        cpuMsPerTick: { type: "number", exclusiveMinimum: 0 },
        memoryKB: { type: "number", exclusiveMinimum: 0 },
        tickHz: { type: "number", exclusiveMinimum: 0 },
      },
    },
    language: { enum: LANGUAGES },
    script: { type: "string", minLength: 1 },
    capabilities: {
      type: "array",
      items: {
        type: "object",
        required: ["family", "state", "preferences"],
        properties: {
          family: { enum: CRYPTO_FAMILIES },
          state: { enum: FEATURE_STATES },
          preferences: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              required: ["alg", "since"],
              properties: {
                alg: { type: "string", minLength: 1 },
                since: { type: "integer", minimum: 1 },
              },
            },
          },
        },
      },
    },
    secrets: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "scope", "mode"],
        properties: {
          name: { type: "string", minLength: 1 },
          scope: { enum: SECRET_SCOPES },
          mode: { enum: SECRET_ACCESS_MODES },
        },
      },
    },
    lowPower: {
      oneOf: [
        { type: "boolean" },
        {
          type: "object",
          properties: {
            optIn: { type: "boolean" },
            pollMultiplier: { type: "number", minimum: 1 },
          },
        },
      ],
    },
    sleepWake: {
      oneOf: [
        { type: "boolean" },
        {
          type: "object",
          properties: {
            optIn: { type: "boolean" },
            idleTimeoutMs: { type: "number", exclusiveMinimum: 0 },
          },
        },
      ],
    },
  },
  $defs: {
    featureState: {
      oneOf: [
        { enum: FEATURE_STATES },
        {
          type: "object",
          required: ["state"],
          properties: {
            state: { enum: FEATURE_STATES },
            minVersion: { type: "integer", minimum: 1 },
          },
        },
      ],
    },
  },
});
