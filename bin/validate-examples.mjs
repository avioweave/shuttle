#!/usr/bin/env node
// CLI: validate every example script (or a given glob of paths) through the reference
// validator and print a report. Exits non-zero if any file fails validation.
//
// Usage:
//   node bin/validate-examples.mjs                # validates examples/*.shuttle.json
//   node bin/validate-examples.mjs path/to/a.json path/to/b.json

import { readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadAndValidate } from "../src/index.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function defaultTargets() {
  const examplesDir = join(__dirname, "..", "examples");
  const files = await readdir(examplesDir);
  return files
    .filter((f) => f.endsWith(".shuttle.json"))
    .sort()
    .map((f) => join(examplesDir, f));
}

async function main() {
  const argTargets = process.argv.slice(2);
  const targets = argTargets.length > 0 ? argTargets : await defaultTargets();

  if (targets.length === 0) {
    console.error("No script files found to validate.");
    process.exit(1);
  }

  let anyInvalid = false;

  for (const target of targets) {
    const result = await loadAndValidate(target);
    const header = `${result.valid ? "VALID  " : "INVALID"}  ${target}`;
    console.log(header);

    if (!result.valid) {
      anyInvalid = true;
      for (const err of result.errors) console.log(`  - ${err}`);
      continue;
    }

    const name = result.doc?.metadata?.name ?? "(unnamed)";
    const engineLevel = result.doc?.metadata?.targetEngineLevel;
    console.log(`  name: ${name}  targetEngineLevel: ${engineLevel}`);
    console.log(`  required features: ${result.requiredFeatures.join(", ") || "(none)"}`);
    console.log(`  optional features: ${result.optionalFeatures.join(", ") || "(none)"}`);
    console.log(
      `  budget: cpuMsPerTick=${result.doc.budget.cpuMsPerTick} memoryKB=${result.doc.budget.memoryKB} tickHz=${result.doc.budget.tickHz}`
    );
  }

  console.log("");
  console.log(anyInvalid ? "Result: one or more scripts FAILED validation." : "Result: all scripts valid.");
  process.exit(anyInvalid ? 1 : 0);
}

main().catch((err) => {
  console.error("validate-examples failed:", err);
  process.exit(1);
});
