const fs = require('fs');
const path = require('path');
const { extractFunction } = require('./test-utils');

const bundleUrl = fs.readFileSync(
  path.join(__dirname, '../test-data/bundle-product-link.url'),
  'utf8'
).trim();

const parsePrice = extractFunction('parsePrice');

console.log('Testing bundle detection with real URL:');
console.log('URL:', bundleUrl);
console.log('');

function isBundleUrl(url) {
  return url.includes('/BundleDeals') || url.includes('/BundleDeals2');
}

function extractProductId(url) {
  const params = new URL(url).searchParams;
  const ids = params.get('productIds');
  if (!ids) return null;
  return ids.split(':')[0];
}

console.log('OK URL includes BundleDeals:', isBundleUrl(bundleUrl));

try {
  const productId = extractProductId(bundleUrl);
  console.log('OK Extracted productId:', productId);
  console.log('  Expected: 1005009786830872');
  console.log('  Match:', productId === '1005009786830872');
} catch (e) {
  console.log('NO Failed to extract productId:', e.message);
}

try {
  const url = new URL(bundleUrl);
  console.log('OK URL parsed successfully');
  console.log('  Pathname:', url.pathname);
  console.log('  Has productIds:', url.searchParams.has('productIds'));
} catch (e) {
  console.log('NO Invalid URL:', e.message);
}

console.log('\n=== parsePrice() from userscript ===');
const priceTests = [
  ['CA$10.84', 10.84, 'CA$', ''],
  ['US $5.42', 5.42, 'US $', ''],
];

priceTests.forEach(([input, expectedPrice, expectedPrefix, expectedSuffix]) => {
  const [price, prefix, suffix] = parsePrice(input);
  const ok = price === expectedPrice && prefix === expectedPrefix && suffix === expectedSuffix;
  console.log(`${ok ? 'OK' : 'NO'} "${input}" → [${price}, "${prefix}", "${suffix}"]`);
});

console.log('\n--- Tests Complete ---');