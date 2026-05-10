/**
 * Test: Selector Audit against Real AliExpress HTML
 * Verifies our CSS selectors still match the latest test-data fixtures.
 * Checks ALL available test data files.
 * 
 * Run: node tests/test-selectors.js
 */

const fs = require('fs');
const path = require('path');

const testDataDir = path.join(__dirname, '../test-data');
const files = fs.readdirSync(testDataDir).filter(f => f.endsWith('.html'));

const testData = {};
files.forEach(file => {
  testData[file] = fs.readFileSync(path.join(testDataDir, file), 'utf8');
});

console.log('=== SELECTOR AUDIT ===');
console.log(`Test data files: ${files.join(', ')}\n`);

function checkSelector(selector, files) {
  const className = selector
    .replace(/^\./, '')           // Remove leading dot
    .replace(/^\w+\./, '')        // Remove element prefix (e.g., "a.")
    .replace(/\[.*$/, '')         // Remove attribute selectors
    .replace(/\^=.*$/, '')        // Remove ^= suffix
    .replace(/\*=".*"\]/, '')     // Remove *= "value" ]
    .trim();
  
  let foundAnywhere = false;
  
  for (const html of Object.values(files)) {
    if (html.includes(className)) {
      foundAnywhere = true;
      break;
    }
  }
  
  return foundAnywhere;
}

// PDP Selectors (for total price)
const pdpSelectors = [
  { selector: 'span[class^="price-default--current--"]', critical: true, desc: 'Current price span' },
  { selector: '.dynamic-shipping-line', critical: true, desc: 'Shipping info' },
  { selector: 'div[ae_button_type="sku_shipmethod_click"]', critical: false, desc: 'Shipping button fallback' },
  { selector: 'div[class*="quantity--picker"] input', critical: true, desc: 'Quantity input' },
];

console.log('PDP Page Selectors:');
let pdpWorking = 0;
pdpSelectors.forEach(({ selector, critical, desc }) => {
  const foundAnywhere = checkSelector(selector, testData);
  const status = foundAnywhere ? 'PASS' : (critical ? 'FAIL CRITICAL' : 'WARN');
  console.log(`  ${status} ${selector}`);
  console.log(`     ${desc}`);
  if (!foundAnywhere && critical) console.log('     [BROKEN - not found in any test data]');
  if (foundAnywhere) pdpWorking++;
});

console.log(`\nPDP: ${pdpWorking}/${pdpSelectors.length} selectors found in test data\n`);

// Search Card Selectors
const cardSelectors = [
  { selector: '.search-item-card-wrapper-gallery', critical: true, desc: 'Gallery card wrapper' },
  { selector: '.search-item-card-wrapper', critical: true, desc: 'Card wrapper' },
  { selector: '[class*="search-card"]', critical: false, desc: 'Generic search card' },
  { selector: '[class*="product-card"]', critical: false, desc: 'Generic product card' },
  { selector: '[class*="item-card"]', critical: false, desc: 'Generic item card' },
  { selector: 'a.search-card-item', critical: true, desc: 'Card link' },
  { selector: 'a[href*="/item/"]', critical: false, desc: 'Item link fallback' },
];

console.log('Search Card Selectors:');
let cardWorking = 0;
cardSelectors.forEach(({ selector, critical, desc }) => {
  const foundAnywhere = checkSelector(selector, testData);
  const status = foundAnywhere ? 'PASS' : (critical ? 'FAIL CRITICAL' : 'WARN');
  console.log(`  ${status} ${selector}`);
  console.log(`     ${desc}`);
  if (!foundAnywhere && critical) console.log('     [BROKEN - not found in any test data]');
  if (foundAnywhere) cardWorking++;
});

console.log(`\nCards: ${cardWorking}/${cardSelectors.length} selectors found in test data\n`);

// Ad detection patterns
console.log('Ad Detection Patterns:');
const adPatterns = [
  { pattern: '>Ad</div>', check: (html) => html.includes('>Ad</div>') },
  { pattern: 'data-spm*="ad"', check: (html) => html.includes('data-spm') && html.includes('"ad"') },
  { pattern: 'class="ad-badge"', check: (html) => html.includes('ad-badge') },
  { pattern: 'class="sponsored-badge"', check: (html) => html.includes('sponsored-badge') },
  { pattern: 'Bundle deals text', check: (html) => html.includes('Bundle deals') },
];

adPatterns.forEach(({ pattern, check }) => {
  let foundAnywhere = false;
  for (const html of Object.values(testData)) {
    if (check(html)) {
      foundAnywhere = true;
      break;
    }
  }
  console.log(`  ${foundAnywhere ? 'PASS' : 'WARN'} ${pattern} ${foundAnywhere ? '' : '[not in current samples]'}`);
});

// CSS injection selectors (internal AliExpress classes)
console.log('\nInternal CSS Classes (for hiding crossed-out prices):');
const internalClasses = ['l2_lq', 'k9_k1'];
internalClasses.forEach(cls => {
  let foundAnywhere = false;
  for (const html of Object.values(testData)) {
    if (html.includes(cls)) {
      foundAnywhere = true;
      break;
    }
  }
  console.log(`  ${foundAnywhere ? 'PASS' : 'WARN'} .${cls} ${!foundAnywhere ? '[not in samples - may have changed]' : ''}`);
});

// Summary
console.log('\n=== AUDIT SUMMARY ===');
const allSelectors = [...pdpSelectors, ...cardSelectors];
const criticalSelectors = allSelectors.filter(s => s.critical);
const totalCritical = criticalSelectors.length;
const workingCritical = criticalSelectors.filter(s => {
  return checkSelector(s.selector, testData);
}).length;

console.log(`Critical selectors working: ${workingCritical}/${totalCritical}`);

if (workingCritical < totalCritical) {
  console.log('WARN  Some critical selectors are broken. Update userscript selectors or add fresh test-data.');
  console.log('   To add new test data:');
  console.log('   1. Open AliExpress in browser');
  console.log('   2. DevTools → Elements → right-click element → Copy → Copy element');
  console.log('   3. Paste into test-data/ directory');
  process.exit(1);
} else {
  console.log('PASS All critical selectors match current test data.');
}
