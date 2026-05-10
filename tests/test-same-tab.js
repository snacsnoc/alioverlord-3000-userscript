const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('=== SAME-TAB NAVIGATION TESTS ===\n');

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

function assert(condition, msg) {
  if (!condition) throw new Error(msg);
}

function createElement(tag) {
  return {
    tagName: String(tag || '').toUpperCase(),
    nodeType: 1,
    style: {},
    dataset: {},
    children: [],
    isConnected: false,
    textContent: '',
    innerHTML: '',
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
      child.isConnected = true;
      return child;
    },
    remove() {
      this.isConnected = false;
    },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    setAttribute(name, value) { this[name] = value; },
    getAttribute(name) { return this[name] ?? null; },
    closest() { return null; },
    contains() { return false; }
  };
}

function createAnchor(href, target = '_blank') {
  return {
    tagName: 'A',
    nodeType: 1,
    href: href.startsWith('http') ? href : `https:${href}`,
    _hrefAttr: href,
    _targetAttr: target,
    style: {},
    dataset: {},
    isConnected: true,
    querySelectorAll() { return []; },
    closest(selector) {
      return selector === 'a[href]' ? this : null;
    },
    setAttribute(name, value) {
      if (name === 'target') this._targetAttr = value;
      if (name === 'href') {
        this._hrefAttr = value;
        this.href = value.startsWith('http') ? value : `https:${value}`;
      }
    },
    getAttribute(name) {
      if (name === 'target') return this._targetAttr;
      if (name === 'href') return this._hrefAttr;
      return null;
    }
  };
}

function loadUserscriptHarness() {
  const userscriptPath = path.join(__dirname, '..', 'alioverlord-3000.user.js');
  const source = fs.readFileSync(userscriptPath, 'utf8');
  const instrumented = source.replace(
    /\}\)\(\);\s*$/,
    'window.__ao3_test_exports = { isBundleLink, isSameTabLink, extractPrimaryProductId, resolveSameTabUrl, preventNewTabs };})();'
  );

  const windowListeners = {};
  const documentListeners = {};
  const observedMutations = [];
  const blankTargetLink = createAnchor('//www.aliexpress.com/item/1005007169868464.html?foo=1', '_blank');

  const location = {
    pathname: '/noop',
    search: '',
    href: 'https://www.aliexpress.com/noop',
    origin: 'https://www.aliexpress.com',
    replace(url) {
      this.href = url;
      this.lastReplace = url;
    }
  };

  const document = {
    readyState: 'complete',
    head: createElement('head'),
    body: createElement('body'),
    documentElement: createElement('html'),
    createElement,
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector === 'a[target="_blank"]') return [blankTargetLink];
      return [];
    },
    addEventListener(name, handler) {
      documentListeners[name] = handler;
    },
    removeEventListener() {}
  };
  document.body.querySelectorAll = document.querySelectorAll.bind(document);
  document.documentElement.querySelectorAll = document.querySelectorAll.bind(document);

  function MutationObserver(callback) {
    this.callback = callback;
  }
  MutationObserver.prototype.observe = function(target, options) {
    observedMutations.push({ target, options });
  };
  MutationObserver.prototype.disconnect = function() {};

  const sandbox = {
    console,
    URL,
    URLSearchParams,
    MutationObserver,
    document,
    location,
    history: {
      pushState() {},
      replaceState() {}
    },
    localStorage: {
      _data: {},
      getItem(key) { return this._data[key] || null; },
      setItem(key, value) { this._data[key] = String(value); },
      removeItem(key) { delete this._data[key]; }
    },
    setTimeout(fn) {
      if (typeof fn === 'function') fn();
      return 1;
    },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {},
    window: {
      addEventListener(name, handler) {
        windowListeners[name] = handler;
      },
      removeEventListener() {},
      fetch() {
        return Promise.resolve({
          clone() {
            return { json: () => Promise.resolve({}) };
          }
        });
      },
      open(url) {
        return { openedUrl: url };
      }
    },
    XMLHttpRequest: function() {}
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = document;
  sandbox.window.location = location;
  sandbox.window.history = sandbox.history;
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.setTimeout = sandbox.setTimeout;
  sandbox.window.clearTimeout = sandbox.clearTimeout;
  sandbox.window.setInterval = sandbox.setInterval;
  sandbox.window.clearInterval = sandbox.clearInterval;
  sandbox.window.MutationObserver = MutationObserver;
  sandbox.window.URL = URL;
  sandbox.window.URLSearchParams = URLSearchParams;
  sandbox.window.console = console;
  sandbox.XMLHttpRequest.prototype = { open() {}, addEventListener() {} };

  vm.createContext(sandbox);
  vm.runInContext(instrumented, sandbox);

  return {
    blankTargetLink,
    documentListeners,
    exports: sandbox.window.__ao3_test_exports,
    location,
    observedMutations,
    sandbox,
    windowListeners
  };
}

test('userscript boots without startup crash', () => {
  const harness = loadUserscriptHarness();
  assert(harness.exports, 'Expected test exports to be attached');
});

test('preventNewTabs strips item targets and registers early click listeners', () => {
  const harness = loadUserscriptHarness();
  assertEqual(harness.blankTargetLink.getAttribute('target'), '_self', 'Expected target=_blank to be rewritten');
  assert(typeof harness.windowListeners.click === 'function', 'Expected window capture click handler');
  assert(typeof harness.documentListeners.click === 'function', 'Expected document capture click handler');
  assertEqual(harness.observedMutations.length > 0, true, 'Expected MutationObserver to be installed');
});

test('clicking an item link routes through same-tab navigation', () => {
  const harness = loadUserscriptHarness();
  const anchor = createAnchor('//www.aliexpress.com/item/1005007169868464.html?foo=1', '_blank');
  const target = {
    tagName: 'SPAN',
    parentElement: anchor,
    closest(selector) {
      return selector === 'a[href]' ? anchor : null;
    }
  };
  let prevented = false;
  let stopped = false;
  let stoppedImmediate = false;

  harness.windowListeners.click({
    target,
    button: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    defaultPrevented: false,
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stoppedImmediate = true; }
  });

  assertEqual(prevented, true, 'Expected click default to be prevented');
  assertEqual(stopped, true, 'Expected propagation to be stopped');
  assertEqual(stoppedImmediate, true, 'Expected immediate propagation to be stopped');
  assertEqual(
    harness.location.href,
    'https://www.aliexpress.com/item/1005007169868464.html?foo=1',
    'Expected same-tab navigation to product page'
  );
});

test('window.open bundle redirects resolve to the real item page', () => {
  const harness = loadUserscriptHarness();
  const result = harness.sandbox.window.open(
    'https://www.aliexpress.com/ssr/300000512/BundleDeals2?productIds=1005010037253585:12000050909555759',
    '_blank'
  );

  assertEqual(result, harness.sandbox.window, 'Expected window.open override to reuse the current window');
  assertEqual(
    harness.location.lastReplace,
    'https://www.aliexpress.com/item/1005010037253585.html',
    'Expected bundle redirect to resolve to the primary item'
  );
});

console.log(`\nRESULT ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
