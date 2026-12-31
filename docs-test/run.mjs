// Headless browser test for docs/index.html — proves the demo actually calls
// the real vendored validateScript()/decideHostLoad() and shows correct
// results, not just that the page loads.
//
// Usage: node docs-test/run.mjs <base-url>
// Requires `npx playwright install chromium` once, and a static server
// already serving docs/ at <base-url>.

import { chromium } from 'playwright';

const BASE = process.argv[2] || 'http://localhost:8793';

let pass = 0;
let fail = 0;

function check(name, cond, detail) {
  if (cond) {
    pass++;
    console.log(`  ok - ${name}`);
  } else {
    fail++;
    console.log(`  FAIL - ${name}${detail ? ` (${detail})` : ''}`);
  }
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  console.log('== load page ==');
  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  check('page title mentions Shuttle', (await page.title()).includes('Shuttle'));

  // Default state: door-touch-open selected, requires object-messaging-same-sim,
  // all host feature checkboxes start checked (host allows everything) => full.
  console.log('== default valid example (door-touch-open) ==');
  await page.waitForSelector('#result-badge:not(:empty)');
  const badge1 = await page.textContent('#result-badge');
  check('door-touch-open validates as VALID', badge1.trim() === 'VALID', badge1);
  const required1 = await page.textContent('#required-list');
  check(
    'required features list shows object-messaging-same-sim',
    required1.includes('object-messaging-same-sim'),
    required1
  );
  const loadDecision1 = await page.textContent('#load-decision');
  check('default host policy (all allowed) => FULL', loadDecision1.trim() === 'FULL', loadDecision1);

  // Case: required feature NOT allowed by host policy -> rejected.
  console.log('== required feature disallowed => rejected ==');
  await page.uncheck('input[data-feature="object-messaging-same-sim"]');
  await page.waitForTimeout(100);
  const loadDecision2 = await page.textContent('#load-decision');
  check('unchecking required feature => REJECTED', loadDecision2.trim() === 'REJECTED', loadDecision2);
  const detail2 = await page.textContent('#load-detail');
  check(
    'rejection detail names the missing required feature',
    detail2.includes('object-messaging-same-sim'),
    detail2
  );
  // re-check it for cleanliness of subsequent steps
  await page.check('input[data-feature="object-messaging-same-sim"]');

  // Case: switch to weather-sign (optional http-request + persistent-storage),
  // disallow one optional feature -> degraded.
  console.log('== optional feature missing => degraded ==');
  await page.selectOption('#script-select', 'examples/weather-sign.shuttle.json');
  await page.waitForTimeout(150);
  await page.click('#validate-btn');
  await page.waitForTimeout(100);
  const badge3 = await page.textContent('#result-badge');
  check('weather-sign validates as VALID', badge3.trim() === 'VALID', badge3);
  const optional3 = await page.textContent('#optional-list');
  check(
    'optional features list shows http-request',
    optional3.includes('http-request'),
    optional3
  );
  await page.uncheck('input[data-feature="http-request"]');
  await page.waitForTimeout(100);
  const loadDecision3 = await page.textContent('#load-decision');
  check('disallowing optional feature => DEGRADED', loadDecision3.trim() === 'DEGRADED', loadDecision3);
  const detail3 = await page.textContent('#load-detail');
  check('degraded detail names the degraded optional feature', detail3.includes('http-request'), detail3);
  await page.check('input[data-feature="http-request"]');

  // Case: invalid fixture shows real validator error messages.
  console.log('== invalid fixture shows real error ==');
  await page.selectOption('#script-select', 'fixtures-invalid/unknown-feature-id.shuttle.json');
  await page.waitForTimeout(150);
  await page.click('#validate-btn');
  await page.waitForTimeout(100);
  const badge4 = await page.textContent('#result-badge');
  check('unknown-feature-id fixture validates as INVALID', badge4.trim() === 'INVALID', badge4);
  const errors4 = await page.textContent('#error-list');
  check(
    'error list names the unknown feature id',
    errors4.includes('teleport-anywhere') && errors4.includes('unknown feature id'),
    errors4
  );
  const loadDecision4 = await page.textContent('#load-decision');
  check(
    'invalid script shows N/A load decision, not a fake full/degraded/rejected',
    loadDecision4.includes('N/A'),
    loadDecision4
  );

  // Case: not-json fixture (genuinely malformed JSON) is handled too.
  console.log('== not-json fixture (bad JSON) ==');
  await page.selectOption('#script-select', 'fixtures-invalid/not-json.shuttle.json');
  await page.waitForTimeout(150);
  await page.click('#validate-btn');
  await page.waitForTimeout(100);
  const badge5 = await page.textContent('#result-badge');
  check('not-json fixture validates as INVALID', badge5.trim() === 'INVALID', badge5);
  const errors5 = await page.textContent('#error-list');
  check('error list reports a JSON parse error', errors5.toLowerCase().includes('json'), errors5);

  console.log('== console errors ==');
  check('no uncaught page/console errors', consoleErrors.length === 0, consoleErrors.join(' | '));

  await browser.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
