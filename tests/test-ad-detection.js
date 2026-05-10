const fs = require('fs');
const path = require('path');
const { extractFunction, extractConst } = require('./test-utils');

const cardsHtml = fs.readFileSync(
  path.join(__dirname, '../test-data/cards-list.html'),
  'utf8'
);

const parsePrice = extractFunction('parsePrice');
const extractOrderFromUrl = extractFunction('extractOrderFromUrl');
const BUNDLE_KEYWORDS = extractConst('BUNDLE_KEYWORDS');

console.log('Testing ad/sponsored detection from real cards HTML');
console.log('HTML length:', cardsHtml.length, 'chars');
console.log('');

function hasBundleDeals(html) {
  return html.includes('BundleDeals') || BUNDLE_KEYWORDS.some(k => html.includes(k));
}

console.log('=== Order Count Extraction Tests ===');
const urlMatches = cardsHtml.match(/href="([^"]*pdp_ext_f=[^"]*)"/g) || [];
console.log(`Found ${urlMatches.length} product URLs with pdp_ext_f parameter`);

urlMatches.forEach((match, i) => {
  const url = match.replace(/^href="/, '').replace(/"$/, '');
  const order = extractOrderFromUrl(url);
  if (order !== null) {
    console.log(`  URL ${i + 1}: order=${order} ${order > 0 && order < 10 ? '(WOULD BE HIDDEN as sponsored)' : ''}`);
  } else {
    console.log(`  URL ${i + 1}: No order data found`);
  }
});

console.log('\n=== Ad Detection Tests ===');
const adIndicators = [
  '>Ad</div>',
  'data-spm*="ad"',
  '.ad-badge',
  '.sponsored-badge'
];

adIndicators.forEach(indicator => {
  const found = cardsHtml.includes(indicator);
  console.log(`${found ? 'OK' : 'NO'} Indicator "${indicator}" ${found ? 'found' : 'NOT found'}`);
});

console.log('\n=== Bundle Deal Detection Tests ===');
const bundleFound = hasBundleDeals(cardsHtml);
console.log(`${bundleFound ? 'OK' : 'NO'} Bundle keywords found in cards HTML`);

const allLinks = cardsHtml.match(/href="([^"]*BundleDeals[^"]*)"/g) || [];
console.log(`Found ${allLinks.length} BundleDeals URLs`);
allLinks.forEach(link => console.log(`  ${link.substring(0, 100)}...`));

console.log('\n=== Card Structure Tests ===');
const cardClasses = [
  'search-item-card-wrapper-gallery',
  'search-item-card-wrapper',
  'search-card-item'
];

cardClasses.forEach(cls => {
  const count = (cardsHtml.match(new RegExp(cls, 'g')) || []).length;
  console.log(`${count > 0 ? 'OK' : 'NO'} Class "${cls}" found ${count} times`);
});

console.log('\n=== Verify parsePrice is from userscript ===');
const [price, prefix] = parsePrice('US $5.42');
console.log(`OK parsePrice('US $5.42') → [${price}, "${prefix}"]`);

console.log('\n--- Tests Complete ---');