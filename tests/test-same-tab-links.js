const fs = require('fs');
const path = require('path');
const { extractFunction } = require('./test-utils');

console.log('=== SAME-TAB LINK DETECTION TESTS ===\n');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}`);
    console.log(`   ${e.message}`);
  }
}

function assertEqual(actual, expected, msg = '') {
  if (actual !== expected) {
    throw new Error(`${msg} Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// ============================================================
// TEST 1: isBundleLink (actual function from userscript)
// ============================================================
const isBundleLink = extractFunction('isBundleLink');

test('isBundleLink: BundleDeals URL', () => {
  assertEqual(isBundleLink('/ssr/300000512/BundleDeals2?productIds=123:456'), true);
});

test('isBundleLink: lowercase bundle', () => {
  assertEqual(isBundleLink('/some/bundle/link'), true);
});

test('isBundleLink: item URL (not bundle)', () => {
  assertEqual(isBundleLink('/item/1005007169868464.html'), false);
});

test('isBundleLink: category /p/ URL (not bundle)', () => {
  assertEqual(isBundleLink('/p/calp-plus/index.html'), false);
});

test('isBundleLink: empty string', () => {
  assertEqual(isBundleLink(''), false);
});

test('isBundleLink: null/undefined', () => {
  assertEqual(isBundleLink(null), false);
  assertEqual(isBundleLink(undefined), false);
});

// ============================================================
// TEST 2: extractProductId (actual function from userscript)
// ============================================================
const extractProductId = extractFunction('extractProductId');

test('extractProductId: valid item URL', () => {
  assertEqual(extractProductId('/item/1005007169868464.html'), '1005007169868464');
});

test('extractProductId: URL with query params', () => {
  assertEqual(extractProductId('/item/1005007169868464.html?gps-id=test'), '1005007169868464');
});

test('extractProductId: category /p/ URL (no item)', () => {
  assertEqual(extractProductId('/p/calp-plus/index.html'), null);
});

test('extractProductId: random URL', () => {
  assertEqual(extractProductId('https://example.com/page'), null);
});

// ============================================================
// TEST 3: Homepage HTML has links that need same-tab treatment
// ============================================================
console.log('\n=== Homepage HTML Audit ===');

const homepageHtml = fs.readFileSync(
  path.join(__dirname, '../test-data/full-html-homepage1.html'),
  'utf8'
);

const hasItemLinksWithTargetBlank = homepageHtml.includes('href="') &&
  /href="[^"]*\/item\/[^"]*"[^>]*target="_blank"/.test(homepageHtml);

const hasCategoryLinksWithTargetBlank = homepageHtml.includes('href="') &&
  /href="[^"]*\/p\/[^"]*"[^>]*target="_blank"/.test(homepageHtml);

if (hasItemLinksWithTargetBlank) {
  console.log('PASS Homepage has /item/ links with target="_blank"');
  passed++;
} else {
  console.log('FAIL Homepage missing /item/ links with target="_blank"');
  failed++;
}

if (hasCategoryLinksWithTargetBlank) {
  console.log('PASS Homepage has /p/ (category) links with target="_blank"');
  passed++;
} else {
  console.log('FAIL Homepage missing /p/ (category) links with target="_blank"');
  failed++;
}

// ============================================================
// RESULTS
// ============================================================
console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);