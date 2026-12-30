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
  },
  $defs: {
    featureState: { enum: FEATURE_STATES },
  },
});
