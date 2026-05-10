const { extractFunction, extractConst } = require('./test-utils');

console.log('=== ROBUSTNESS & ERROR INJECTION TESTS ===\n');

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
    console.log(`   ${e.stack?.split('\n')[1]?.trim() || ''}`);
  }
}

function assertEqual(actual, expected, msg = '') {
  if (actual !== expected) {
    throw new Error(`${msg} Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertNoThrow(name, fn) {
  try {
    fn();
  } catch (e) {
    throw new Error(`${name} threw: ${e.message}`);
  }
}

global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: (tag) => ({
    tagName: tag,
    style: {},
    textContent: '',
    id: '',
    className: '',
    dataset: {},
    isConnected: false,
    remove: () => {},
    addEventListener: () => {},
    appendChild: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    setAttribute: () => {},
    getAttribute: () => null,
    parentNode: {
      parentNode: { appendChild: () => {} }
    }
  }),
  head: { appendChild: () => {} },
  body: { appendChild: () => {}, querySelector: () => null },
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

global.history = { pushState: () => {}, replaceState: () => {} };
global.window = { addEventListener: () => {}, fetch: () => Promise.resolve({ clone: () => ({ json: () => Promise.resolve({}) }) }) };
global.location = { pathname: '', search: '', href: '', origin: 'https://www.aliexpress.com', replace: () => {} };
global.XMLHttpRequest = function() {};
global.XMLHttpRequest.prototype = { open: () => {}, addEventListener: () => {} };

// Mock log function
global.log = () => {};

global.BUNDLE_KEYWORDS = extractConst('BUNDLE_KEYWORDS');
global.PRODUCT_CARD_SELECTORS = extractConst('PRODUCT_CARD_SELECTORS');
global.CSS_ID = 'alioverlord-css';
global.STORAGE_KEY = 'aliexpress_optimizer_filter';
global.searchObserver = null;
global.totalPriceInterval = null;
global.totalPriceElement = null;
global.FilterConfig = {
  hideSponsored: true,
  hideBundles: true,
  orderThreshold: 10,
  autoCollect: false,
  highlightDuplicates: true,
  debug: false
};

// ============================================================
// TEST 1: parsePrice with garbage/edge cases
// ============================================================
const parsePrice = extractFunction('parsePrice');

test('parsePrice: undefined input', () => {
  const [price] = parsePrice(undefined);
  assertEqual(price, 0);
});

test('parsePrice: number input', () => {
  const [price] = parsePrice(123);
  assertEqual(price, 0, 'Should return 0 for bare number - ambiguous without currency');
});

test('parsePrice: no digits', () => {
  const [price] = parsePrice('Free shipping worldwide');
  assertEqual(price, 0);
});

test('parsePrice: currency only', () => {
  const [price] = parsePrice('USD ');
  assertEqual(price, 0);
});

test('parsePrice: extremely long number', () => {
  const [price] = parsePrice('$999999999999.99');
  assertEqual(typeof price, 'number');
  assertEqual(isNaN(price), false, 'Should not return NaN');
});

test('parsePrice: malformed unicode', () => {
  const [price] = parsePrice('💰 10.99');
  assertEqual(price, 10.99);
});

test('parsePrice: multiple currency symbols', () => {
  const [price, prefix] = parsePrice('$$$10.99');
  assertEqual(price, 10.99);
});

// ============================================================
// TEST 2: extractOrderFromUrl with garbage
// ============================================================
const extractOrderFromUrl = extractFunction('extractOrderFromUrl');

test('extractOrderFromUrl: null input', () => {
  assertEqual(extractOrderFromUrl(null), null);
});

test('extractOrderFromUrl: empty string', () => {
  assertEqual(extractOrderFromUrl(''), null);
});

test('extractOrderFromUrl: no pdp_ext_f', () => {
  assertEqual(extractOrderFromUrl('https://aliexpress.com/item/123.html'), null);
});

test('extractOrderFromUrl: invalid JSON in pdp_ext_f', () => {
  const url = 'https://aliexpress.com/item/123.html?pdp_ext_f=not-json';
  assertEqual(extractOrderFromUrl(url), null);
});

test('extractOrderFromUrl: XSS attempt in pdp_ext_f', () => {
  const url = 'https://aliexpress.com/item/123.html?pdp_ext_f=%3Cscript%3Ealert(1)%3C/script%3E';
  assertEqual(extractOrderFromUrl(url), null);
});

test('extractOrderFromUrl: negative order number', () => {
  const url = 'https://aliexpress.com/item/123.html?pdp_ext_f=%7B%22order%22%3A%22-1%22%7D';
  assertEqual(extractOrderFromUrl(url), -1);
});

test('extractOrderFromUrl: order is string not number', () => {
  const url = 'https://aliexpress.com/item/123.html?pdp_ext_f=%7B%22order%22%3A%22abc%22%7D';
  assertEqual(extractOrderFromUrl(url), null, 'Should return null for non-numeric order');
});

// ============================================================
// TEST 3: getPageType with edge case URLs
// ============================================================
const getPageType = extractFunction('getPageType');

test('getPageType: null pathname', () => {
  location.pathname = null;
  location.search = '';
  const type = getPageType();
  assertEqual(type, 'unknown');
});

test('getPageType: empty pathname', () => {
  location.pathname = '';
  location.search = '';
  assertEqual(getPageType(), 'search');
});

test('getPageType: bundle URL without productIds', () => {
  location.pathname = '/ssr/300000512/BundleDeals2';
  location.search = '?foo=bar';
  assertEqual(getPageType(), 'unknown');
});

test('getPageType: item URL with query params', () => {
  location.pathname = '/item/1005007169868464.html';
  location.search = '?spm=a2g0o.detail.1000016.1.1234';
  assertEqual(getPageType(), 'product');
});

test('getPageType: order URL with subpath', () => {
  location.pathname = '/p/order/detail/index.html';
  location.search = '';
  assertEqual(getPageType(), 'order');
});

// ============================================================
// TEST 4: DOM-dependent functions with MISSING elements
// ============================================================

// Simulate injectGlobalCSS when no document.head
global.document.head = null;

test('injectGlobalCSS: missing head element', () => {
  const injectGlobalCSS = extractFunction('injectGlobalCSS');
  assertNoThrow('injectGlobalCSS with no head', () => {
    injectGlobalCSS();
  });
});

global.document.head = { appendChild: () => {} };

// Simulate hideSearchAds when card-list doesn't exist
test('hideSearchAds: missing card-list', () => {
  const hideSearchAds = extractFunction('hideSearchAds');
  assertNoThrow('hideSearchAds with no card-list', () => {
    hideSearchAds();
  });
});

// Simulate highlightDuplicates when no cards
test('highlightDuplicates: empty page', () => {
  const highlightDuplicates = extractFunction('highlightDuplicates');
  assertNoThrow('highlightDuplicates with no cards', () => {
    highlightDuplicates();
  });
});

// ============================================================
// TEST 5: State lifecycle - init cleanup
// ============================================================

console.log('SKIP init lifecycle - requires full closure (tested in integration)');

// ============================================================
// TEST 6: localStorage failure modes
// ============================================================

test('loadFilterConfig: corrupted localStorage', () => {
  localStorage._data['aliexpress_optimizer_filter'] = 'not-json{{{[';
  const loadFilterConfig = extractFunction('loadFilterConfig');
  const config = loadFilterConfig();
  assertEqual(typeof config, 'object');
  assertEqual(config.hideSponsored, true, 'Should return defaults on corrupt data');
});

test('loadFilterConfig: null localStorage', () => {
  localStorage._data = {};
  const loadFilterConfig = extractFunction('loadFilterConfig');
  const config = loadFilterConfig();
  assertEqual(typeof config, 'object');
  assertEqual(config.hideSponsored, true);
});

test('saveFilterConfig: quota exceeded', () => {
  const saveFilterConfig = extractFunction('saveFilterConfig');
  global.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  assertNoThrow('saveFilterConfig with quota error', () => {
    saveFilterConfig();
  });
});

global.localStorage.setItem = function(key, val) { this._data[key] = val; };

// ============================================================
// TEST 7: MutationObserver safety
// ============================================================

test('startSearchObserver: no body element', () => {
  const startSearchObserver = extractFunction('startSearchObserver');
  global.document.body = null;
  assertNoThrow('startSearchObserver with no body', () => {
    startSearchObserver();
  });
});

global.document.body = { appendChild: () => {}, querySelector: () => null };

// ============================================================
// TEST 8: Feature interaction safety
// ============================================================

console.log('SKIP processSearchResults with broken card - requires full closure');

test('hasBundleDealCheck: card with no link or text', () => {
  const hasBundleDealCheck = extractFunction('hasBundleDealCheck');
  const emptyCard = {
    querySelector: () => null,
    textContent: ''
  };
  const result = hasBundleDealCheck(emptyCard);
  assertEqual(result, false);
});

// ============================================================
// TEST 9: Numeric edge cases
// ============================================================

test('parsePrice: scientific notation', () => {
  const [price] = parsePrice('1.23e2');
  assertEqual(isNaN(price), false, 'Should handle scientific notation');
});

test('parsePrice: zero price', () => {
  const [price, prefix] = parsePrice('$0.00');
  assertEqual(price, 0);
});

test('parsePrice: price with spaces', () => {
  const [price, prefix] = parsePrice('CA $ 10.84');
  assertEqual(price, 10.84);
});

// ============================================================
// TEST 10: Performance guardrails
// ============================================================

test('debounce: rapid fire should not crash', () => {
  const debounce = extractFunction('debounce');
  let count = 0;
  const fn = debounce(() => count++, 1);
  
  assertNoThrow('1000 rapid debounced calls', () => {
    for (let i = 0; i < 1000; i++) {
      fn();
    }
  });
  
  assertEqual(count, 0, 'Should not execute immediately');
});

// ============================================================
// SUMMARY
// ============================================================

setTimeout(() => {
  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    console.log('\nFAIL Some robustness tests failed');
    process.exit(1);
  } else {
    console.log('\nPASS All robustness tests passed');
  }
}, 100);
