const fs = require('fs');
const path = require('path');
const { extractFunction } = require('./test-utils');

// Read the real PDP HTML
const pdpHtml = fs.readFileSync(
  path.join(__dirname, '../test-data/pdp-page-wrap.html'),
  'utf8'
);

// Extract the ACTUAL parsePrice function from the userscript
const parsePrice = extractFunction('parsePrice');

console.log('Testing total price extraction from real PDP HTML');
console.log('HTML length:', pdpHtml.length, 'chars');
console.log('');

// Test parsePrice with various formats
const testCases = [
  ['CA$10.84', 10.84, 'CA$', ''],
  ['US $5.42', 5.42, 'US $', ''],
  ['€15.99', 15.99, '€', ''],
  ['£8.50', 8.50, '£', ''],
  ['1 234,56 ₽', 1234.56, '', '₽'],
  ['FREE', 0, '', ''],
  ['', 0, '', ''],
];

console.log('=== parsePrice() from userscript ===');
let passed = 0;
let failed = 0;

for (const [input, expectedPrice, expectedPrefix, expectedSuffix] of testCases) {
  const [price, prefix, suffix] = parsePrice(input);
  const ok = price === expectedPrice && prefix === expectedPrefix && suffix === expectedSuffix;
  if (ok) {
    passed++;
    console.log(`OK "${input}" → [${price}, "${prefix}", "${suffix}"]`);
  } else {
    failed++;
    console.log(`NO "${input}" → [${price}, "${prefix}", "${suffix}"] (expected [${expectedPrice}, "${expectedPrefix}", "${expectedSuffix}"])`);
  }
}

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);

// Test 2: Check if PDP HTML contains expected selectors
console.log('=== PDP HTML Selector Tests ===');

const selectors = [
  '.product-price-current',
  '.dcss-price-first', 
  '.pdp-comp-price-current',
  'span[class^="price-default--current--"]',
  '.dynamic-shipping-line',
  'div[ae_button_type="sku_shipmethod_click"]',
  'div[class*="quantity--picker"] input'
];

// Simple check: does the raw HTML contain these class names?
selectors.forEach(selector => {
  const className = selector.replace(/^\./, '').replace(/\[.*$/, '');
  const found = pdpHtml.includes(className);
  console.log(`${found ? 'OK' : 'NO'} Selector "${selector}" ${found ? 'found' : 'NOT found'} in PDP HTML`);
});

// Extract and test any price-like strings from the HTML
console.log('\n=== Price Strings Found in PDP HTML ===');
const priceMatches = pdpHtml.match(/[A-Z]{0,3}\$?\s*\d+[.,]\d{2}/g) || [];
const uniquePrices = [...new Set(priceMatches)].slice(0, 10);
if (uniquePrices.length > 0) {
  uniquePrices.forEach(price => {
    const [parsed] = parsePrice(price);
    console.log(`  "${price}" → ${parsed}`);
  });
} else {
  console.log('  (No price strings found - HTML may be truncated)');
}

console.log('\n--- Tests Complete ---');