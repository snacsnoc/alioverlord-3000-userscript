/**
 * Test: Core Functions
 * Tests getPageType, debounce, extractOrderFromUrl, and other utilities
 * using the ACTUAL functions from the userscript.
 * 
 * Run: node tests/test-core-functions.js
 */

const { extractFunction } = require('./test-utils');

console.log('=== CORE FUNCTIONS TESTS ===\n');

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

global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: (tag) => ({
    tagName: tag,
    style: {},
    addEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: () => {},
    remove: () => {},
    setAttribute: () => {},
    getAttribute: () => null,
    dataset: {},
    textContent: '',
    innerHTML: '',
    href: '',
    parentNode: {
      parentNode: {
        appendChild: () => {}
      }
    }
  }),
  head: { appendChild: () => {} },
  body: { appendChild: () => {} },
  documentElement: { appendChild: () => {}, firstChild: null },
  addEventListener: () => {},
  readyState: 'complete'
};

global.localStorage = {
  _data: {},
  getItem(key) { return this._data[key] || null; },
  setItem(key, val) { this._data[key] = val; },
  removeItem(key) { delete this._data[key]; }
};

global.history = {
  pushState: () => {},
  replaceState: () => {}
};

global.window = {
  addEventListener: () => {},
  fetch: () => Promise.resolve({ clone: () => ({ json: () => Promise.resolve({}) }) })
};

global.location = {
  pathname: '',
  search: '',
  href: '',
  origin: 'https://www.aliexpress.com',
  replace: () => {}
};

global.XMLHttpRequest = function() {};
global.XMLHttpRequest.prototype = {
  open: () => {},
  addEventListener: () => {}
};

// Test parsePrice
const parsePrice = extractFunction('parsePrice');

test('parsePrice: CA$10.84', () => {
  const [price, prefix] = parsePrice('CA$10.84');
  assertEqual(price, 10.84);
  assertEqual(prefix, 'CA$');
});

test('parsePrice: US $5.42', () => {
  const [price, prefix] = parsePrice('US $5.42');
  assertEqual(price, 5.42);
  assertEqual(prefix, 'US $');
});

test('parsePrice: €15.99', () => {
  const [price, prefix] = parsePrice('€15.99');
  assertEqual(price, 15.99);
  assertEqual(prefix, '€');
});

test('parsePrice: suffix currency ₽', () => {
  const [price, , suffix] = parsePrice('1 234,56 ₽');
  assertEqual(price, 1234.56);
  assertEqual(suffix, '₽');
});

test('parsePrice: FREE shipping', () => {
  const [price] = parsePrice('FREE');
  assertEqual(price, 0);
});

test('parsePrice: empty string', () => {
  const [price] = parsePrice('');
  assertEqual(price, 0);
});

test('parsePrice: null input', () => {
  const [price] = parsePrice(null);
  assertEqual(price, 0);
});

// Test debounce
const debounce = extractFunction('debounce');

test('debounce: delays execution', (done) => {
  let called = false;
  const fn = debounce(() => { called = true; }, 50);
  fn();
  assertEqual(called, false, 'Should not be called immediately');
  setTimeout(() => {
    assertEqual(called, true, 'Should be called after delay');
  }, 100);
});

test('debounce: resets timer on rapid calls', () => {
  let count = 0;
  const fn = debounce(() => count++, 50);
  fn();
  fn();
  fn();
  assertEqual(count, 0, 'Should not be called yet');
});

// Test getPageType
const getPageType = extractFunction('getPageType');

test('getPageType: order page', () => {
  location.pathname = '/p/order/index.html';
  assertEqual(getPageType(), 'order');
});

test('getPageType: bundle redirect (ssr)', () => {
  location.pathname = '/ssr/300000512/BundleDeals2';
  location.search = '?productIds=123:456';
  assertEqual(getPageType(), 'bundle_redirect');
});

test('getPageType: bundle redirect (gcp)', () => {
  location.pathname = '/gcp/something';
  location.search = '?productIds=123';
  assertEqual(getPageType(), 'bundle_redirect');
});

test('getPageType: search (wholesale)', () => {
  location.pathname = '/w/wholesale-iphone.html';
  location.search = '';
  assertEqual(getPageType(), 'search');
});

test('getPageType: search (root)', () => {
  location.pathname = '/';
  assertEqual(getPageType(), 'search');
});

test('getPageType: product page', () => {
  location.pathname = '/item/1005007169868464.html';
  assertEqual(getPageType(), 'product');
});

test('getPageType: unknown page', () => {
  location.pathname = '/some-random-page';
  location.search = '';
  assertEqual(getPageType(), 'unknown');
});

// Test extractOrderFromUrl
const extractOrderFromUrl = extractFunction('extractOrderFromUrl');

test('extractOrderFromUrl: valid URL with order', () => {
  const url = 'https://www.aliexpress.com/item/123.html?pdp_ext_f=%7B%22order%22%3A%22317435%22%7D';
  assertEqual(extractOrderFromUrl(url), 317435);
});

test('extractOrderFromUrl: URL without order param', () => {
  const url = 'https://www.aliexpress.com/item/123.html';
  assertEqual(extractOrderFromUrl(url), null);
});

test('extractOrderFromUrl: malformed JSON', () => {
  const url = 'https://www.aliexpress.com/item/123.html?pdp_ext_f=invalid';
  assertEqual(extractOrderFromUrl(url), null);
});

test('extractOrderFromUrl: order=0', () => {
  const url = 'https://www.aliexpress.com/item/123.html?pdp_ext_f=%7B%22order%22%3A%220%22%7D';
  assertEqual(extractOrderFromUrl(url), 0);
});

test('extractOrderFromUrl: order=5 (low order)', () => {
  const url = 'https://www.aliexpress.com/item/123.html?pdp_ext_f=%7B%22order%22%3A%225%22%7D';
  assertEqual(extractOrderFromUrl(url), 5);
});

setTimeout(() => {
  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}, 200);
