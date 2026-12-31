// AvioWeave Shuttle demo — calls the REAL vendored reference validator
// (docs/vendor/*.js, flat copies of src/*.mjs) against real examples/invalid
// fixtures. This page demonstrates the manifest/negotiation layer only —
// there is no live tick loop, sandboxed interpreter, or transport.

import { validateScript, decideHostLoad } from './vendor/validator.js';
import { FEATURE_IDS } from './vendor/schema.js';

const VALID_EXAMPLES = [
  'door-touch-open',
  'weather-sign',
  'client-particle-effect',
  'cross-sim-beacon',
  'forward-looking-greeter',
  'hashed-telemetry',
  'telemetry-and-config',
  'mailbox-poller',
  'idle-sign-sleeper',
];

const INVALID_FIXTURES = [
  'bad-feature-state',
  'empty-script-body',
  'missing-metadata',
  'negative-budget',
  'not-json',
  'unknown-feature-id',
];

const scriptSelect = document.getElementById('script-select');
const scriptTextarea = document.getElementById('script-json');
const validateBtn = document.getElementById('validate-btn');
const resultBadge = document.getElementById('result-badge');
const errorList = document.getElementById('error-list');
const requiredList = document.getElementById('required-list');
const optionalList = document.getElementById('optional-list');
const featureChecksEl = document.getElementById('feature-checks');
const loadDecisionEl = document.getElementById('load-decision');
const loadDetailEl = document.getElementById('load-detail');

let lastValidation = null;

function buildOptions() {
  const validGroup = document.createElement('optgroup');
  validGroup.label = 'Valid examples (examples/*.shuttle.json)';
  for (const id of VALID_EXAMPLES) {
    const opt = document.createElement('option');
    opt.value = `examples/${id}.shuttle.json`;
    opt.textContent = id;
    validGroup.appendChild(opt);
  }
  const invalidGroup = document.createElement('optgroup');
  invalidGroup.label = 'Invalid fixtures (test/fixtures/invalid/*.shuttle.json)';
  for (const id of INVALID_FIXTURES) {
    const opt = document.createElement('option');
    opt.value = `fixtures-invalid/${id}.shuttle.json`;
    opt.textContent = id;
    invalidGroup.appendChild(opt);
  }
  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = 'Paste your own…';

  scriptSelect.appendChild(validGroup);
  scriptSelect.appendChild(invalidGroup);
  scriptSelect.appendChild(customOpt);
}

function buildFeatureChecks() {
  featureChecksEl.innerHTML = '';
  for (const id of FEATURE_IDS) {
    const label = document.createElement('label');
    label.className = 'feature-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.dataset.feature = id;
    cb.addEventListener('change', runHostPolicy);
    label.appendChild(cb);
    label.appendChild(document.createTextNode(' ' + id));
    featureChecksEl.appendChild(label);
  }
}

function allowedFeatures() {
  const checks = featureChecksEl.querySelectorAll('input[type="checkbox"]');
  const allowed = [];
  for (const cb of checks) {
    if (cb.checked) allowed.push(cb.dataset.feature);
  }
  return allowed;
}

async function loadScriptInto(path) {
  const res = await fetch(path);
  const text = await res.text();
  scriptTextarea.value = text;
}

scriptSelect.addEventListener('change', async () => {
  const val = scriptSelect.value;
  if (val === '__custom__') {
    scriptTextarea.readOnly = false;
    scriptTextarea.value = scriptTextarea.value || '{\n  \n}';
    return;
  }
  scriptTextarea.readOnly = true;
  await loadScriptInto(val);
});

function clearResult() {
  resultBadge.textContent = '';
  resultBadge.className = 'badge';
  errorList.innerHTML = '';
  requiredList.innerHTML = '';
  optionalList.innerHTML = '';
  loadDecisionEl.textContent = '';
  loadDecisionEl.className = 'badge';
  loadDetailEl.innerHTML = '';
}

function runValidate() {
  clearResult();
  let doc;
  try {
    doc = JSON.parse(scriptTextarea.value);
  } catch (err) {
    lastValidation = {
      valid: false,
      errors: [`invalid JSON: ${err.message}`],
      requiredFeatures: [],
      optionalFeatures: [],
    };
    renderValidation(lastValidation);
    runHostPolicy();
    return;
  }

  const result = validateScript(doc);
  lastValidation = result;
  renderValidation(result);
  runHostPolicy();
}

function renderValidation(result) {
  resultBadge.textContent = result.valid ? 'VALID' : 'INVALID';
  resultBadge.className = 'badge ' + (result.valid ? 'badge-ok' : 'badge-bad');

  for (const err of result.errors) {
    const li = document.createElement('li');
    li.textContent = err;
    errorList.appendChild(li);
  }

  for (const f of result.requiredFeatures) {
    const li = document.createElement('li');
    const minVersion = result.featureRequirements?.[f]?.minVersion ?? 1;
    li.textContent = `${f} (minVersion ${minVersion})`;
    requiredList.appendChild(li);
  }
  for (const f of result.optionalFeatures) {
    const li = document.createElement('li');
    const minVersion = result.featureRequirements?.[f]?.minVersion ?? 1;
    li.textContent = `${f} (minVersion ${minVersion})`;
    optionalList.appendChild(li);
  }
  if (result.requiredFeatures.length === 0) {
    requiredList.innerHTML = '<li class="muted">none declared</li>';
  }
  if (result.optionalFeatures.length === 0) {
    optionalList.innerHTML = '<li class="muted">none declared</li>';
  }
}

function runHostPolicy() {
  loadDecisionEl.textContent = '';
  loadDecisionEl.className = 'badge';
  loadDetailEl.innerHTML = '';

  if (!lastValidation) return;

  if (!lastValidation.valid) {
    loadDecisionEl.textContent = 'N/A — script failed validation';
    loadDecisionEl.className = 'badge badge-bad';
    return;
  }

  const allowed = allowedFeatures();
  const decision = decideHostLoad(lastValidation, allowed);

  const modeClass = { full: 'badge-ok', degraded: 'badge-warn', rejected: 'badge-bad' }[decision.mode];
  loadDecisionEl.textContent = decision.mode.toUpperCase();
  loadDecisionEl.className = 'badge ' + modeClass;

  const detail = [];
  if (decision.missingRequired.length) {
    detail.push(`missing required: ${decision.missingRequired.join(', ')}`);
  }
  if (decision.degradedOptional.length) {
    detail.push(`degraded optional: ${decision.degradedOptional.join(', ')}`);
  }
  if (detail.length === 0) {
    detail.push('all declared features allowed by host policy');
  }
  // Built only from fixed strings and feature ids drawn from FEATURE_IDS
  // (validated against that allowlist before ever reaching here), so this
  // is never attacker-controlled HTML — still use textContent, not innerHTML.
  for (const d of detail) {
    const li = document.createElement('li');
    li.textContent = d;
    loadDetailEl.appendChild(li);
  }
}

validateBtn.addEventListener('click', runValidate);

buildOptions();
buildFeatureChecks();
scriptSelect.value = 'examples/door-touch-open.shuttle.json';
loadScriptInto(scriptSelect.value).then(runValidate);
