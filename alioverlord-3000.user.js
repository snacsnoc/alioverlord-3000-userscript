// ==UserScript==
// @name         AliOverlord 3000
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  The ultimate AliExpress userscript to hide ads/sponsored, hide/show bundle deals filter, total price on product pages, order exporter, skip bundle deal pages
// @author       snacsnoc
// @license      MIT
// @match        https://*.aliexpress.com/item/*
// @match        https://*.aliexpress.com/wholesale*
// @match        https://*.aliexpress.com/ssr/*/BundleDeals*
// @match        https://*.aliexpress.com/p/order/*
// @match        https://*.aliexpress.com/search*
// @match        https://*.aliexpress.com/store/*
// @match        https://*.aliexpress.com/flash-deals/*
// @match        https://*.aliexpress.com/*
// @match        https://*.aliexpress.us/item/*
// @match        https://*.aliexpress.us/wholesale*
// @match        https://*.aliexpress.us/ssr/*/BundleDeals*
// @match        https://*.aliexpress.us/p/order/*
// @match        https://*.aliexpress.us/search*
// @match        https://*.aliexpress.us/store/*
// @match        https://*.aliexpress.us/flash-deals/*
// @match        https://*.aliexpress.us/*
// @grant        none
// @noframes
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    if (window.__alioverlord3000_loaded) return;
    window.__alioverlord3000_loaded = true;

    // =========================================================================
    // FEATURE TOGGLES
    // Set any feature to `false` to disable it completely.
    // =========================================================================
    const FEATURES = {
        // Force links to open in the same tab
        preventNewTabs: true,
        // Hide general search ads and sponsored banners
        hideAds: true,
        // Enable search result filters (bundle deals, low order count filtering, duplicates)
        searchFilters: true,
        // Show the filter UI control button on search pages
        filterToggleButton: true,
        // Display total price (price * qty + shipping) on product pages
        totalPriceDisplay: true,
        // Enable coupon collector tool on product pages
        couponCollector: true,
        // Skip standalone bundle deal landing pages
        skipBundleDeals: true,
        // Inject order exporter tool on order history pages
        orderExporter: true,
        // Auto-select the "Choice" checkbox on search pages
        autoChoiceFilter: true,
    };

    const BUNDLE_KEYWORDS = [
        'Bundle deals', 'Pack deals',
        'Packs de ofertas', 'Ofertas de paquete',
        'Pacotes de ofertas', 'Offres groupées',
        '组合优惠', 'バンドル', '번들'
    ];

    function isBundleLink(url) {
        return /\/(BundleDeals|bundle)/i.test(url || '');
    }

    function isSameTabLink(url) {
        const href = String(url || '');
        return href.includes('/item/') || /\/p\//.test(href) || isBundleLink(href);
    }

    function extractPrimaryProductId(url) {
        const href = String(url || '');
        try {
            const parsed = new URL(href, location.href);
            const idsStr = parsed.searchParams.get('productIds');
            if (idsStr) {
                const primaryId = idsStr.split(':')[0];
                if (/^\d+$/.test(primaryId)) return primaryId;
            }
        } catch {}

        const match = href.match(/[?&]productIds=([^&]+)/);
        if (!match) return null;

        try {
            const idsStr = decodeURIComponent(match[1]);
            const primaryId = idsStr.split(':')[0];
            return /^\d+$/.test(primaryId) ? primaryId : null;
        } catch {
            const primaryId = match[1].split(':')[0];
            return /^\d+$/.test(primaryId) ? primaryId : null;
        }
    }

    function resolveSameTabUrl(url) {
        const href = String(url || '');
        if (!href || !isSameTabLink(href)) return null;

        if (isBundleLink(href)) {
            const primaryId = extractPrimaryProductId(href);
            if (primaryId) return `${location.origin}/item/${primaryId}.html`;
        }

        try {
            return new URL(href, location.href).href;
        } catch {
            return href;
        }
    }

    const PRODUCT_CARD_SELECTORS = [
        '.search-item-card-wrapper-gallery',
        '.search-item-card-wrapper',
        '[class*="search-card"]',
        '[class*="product-card"]',
        '[class*="item-card"]'
    ];

    const STORAGE_KEY = 'ao3_filter_v2';
    const CSS_ID = 'ao3-style';

    let searchObserver = null;
    let totalPriceInterval = null;
    let totalPriceElement = null;
    let newTabObserver = null;
    const cleanupFns = [];
    let FilterConfig = { hideSponsored: true, hideBundles: true, orderThreshold: 10, autoCollect: false, highlightDuplicates: true, debug: false };

    function log(...args) {
        if (FilterConfig && FilterConfig.debug) console.log('[AliOverlord 3000]', ...args);
    }

    log('Script loaded, version 1.3');

    function parsePrice(text) {
        const str = String(text || '').trim();
        const match = str.match(/([^\d]*?)(\d[\d\s.,]*\d|\d)(.*)/);
        if (!match) return [0, '', ''];
        let [, prefix, price, suffix] = match;

        price = price.replace(/\s+/g, '');

        const dotCount = (price.match(/\./g) || []).length;
        const commaCount = (price.match(/,/g) || []).length;
        const parts = commaCount === 1 ? price.split(',') : null;

        if (dotCount > 1 || commaCount > 1)
            price = price.replace(/[.,]/g, '');
        else if (dotCount === 1 && commaCount === 1)
            price = price.lastIndexOf(',') > price.lastIndexOf('.')
                ? price.replace(/\./g, '').replace(',', '.')
                : price.replace(/,/g, '');
        else if (commaCount === 1)
            price = parts[1] && parts[1].length === 3
                ? price.replace(/,/g, '')
                : price.replace(',', '.');

        if (!prefix && !suffix && dotCount === 0 && commaCount === 0) return [0, '', ''];

        return [parseFloat(price) || 0, prefix.trim(), suffix.trim()];
    }

    function getPageType() {
        const path = location.pathname;
        log('getPageType: path=', path, 'search=', location.search);
        if (/\/p\/order\//.test(path)) return 'order';
        if (/\/ssr\/|\/gcp\//.test(path)) {
            const params = new URLSearchParams(location.search);
            if (params.has('productIds')) {
                log('getPageType: bundle_redirect detected (has productIds), productIds=', params.get('productIds'));
                return 'bundle_redirect';
            }
        }
        if (/\/wholesale-/.test(path)) return 'search';
        if (/\/item\//.test(path)) return 'product';
        if (path === '/' || path === '' || /\/wholesale/.test(path)) return 'search';
        return 'unknown';
    }

    function onNavigate(callback) {
        if (window.__ao3_nav_wrapped) return;
        window.__ao3_nav_wrapped = true;
        const wrap = (original) => function(...args) {
            log('onNavigate: pushState/replaceState called', args[2]);
            const result = original.apply(this, args);
            callback();
            return result;
        };
        history.pushState = wrap(history.pushState);
        history.replaceState = wrap(history.replaceState);
        window.addEventListener('popstate', callback);
        log('onNavigate: wrapper set up');
    }

    function preventNewTabs() {
        if (!FEATURES.preventNewTabs) return;
        if (window.__ao3_newtab_fixed) return;
        window.__ao3_newtab_fixed = true;
        let pendingSameTabUrl = null;

        const setPendingSameTabUrl = (url) => {
            if (!url) return;
            pendingSameTabUrl = url;
            setTimeout(() => {
                if (pendingSameTabUrl === url) pendingSameTabUrl = null;
            }, 0);
        };

        const stripTarget = (link) => {
            if (!link || link.tagName !== 'A') return;
            const href = link.href || link.getAttribute('href') || '';
            if (isSameTabLink(href) && link.getAttribute('target') === '_blank') {
                link.setAttribute('target', '_self');
            }
        };

        const stripTargets = (root = document) => {
            if (!root) return;
            if (root.nodeType === 1 && root.tagName === 'A') {
                stripTarget(root);
            }
            if (typeof root.querySelectorAll === 'function') {
                root.querySelectorAll('a[target="_blank"]').forEach(stripTarget);
            }
        };

        stripTargets();

        newTabObserver = new MutationObserver((mutations) => {
            mutations.forEach(mutation => {
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach(node => stripTargets(node));
                } else if (mutation.type === 'attributes') {
                    stripTargets(mutation.target);
                }
            });
        });
        const target = document.body || document.documentElement;
        newTabObserver.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['target', 'href'] });

        const handleProductClick = (e) => {
            if (e.defaultPrevented) return;
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;

            const targetEl = e.target && typeof e.target.closest === 'function'
                ? e.target
                : e.target?.parentElement;
            const link = targetEl && typeof targetEl.closest === 'function'
                ? targetEl.closest('a[href]')
                : null;
            if (link) {
                const href = link.href || link.getAttribute('href') || '';
                const sameTabUrl = resolveSameTabUrl(href);
                log('handleProductClick: target:', e.target.tagName, 'href:', href, 'sameTabUrl:', sameTabUrl);
                if (!sameTabUrl) return;

                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                setPendingSameTabUrl(sameTabUrl);

                if (isBundleLink(href) && sameTabUrl.includes('/item/')) location.replace(sameTabUrl);
                else location.href = sameTabUrl;
                return;
            }

            const superdeal = targetEl && typeof targetEl.closest === 'function'
                ? targetEl.closest('[role="link"][data-product-ids], [data-spm="superdeal"] [data-product-ids]')
                : null;
            if (superdeal) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                const productId = superdeal.getAttribute('data-product-ids');
                if (productId && /^\d+$/.test(productId)) {
                    const superdealUrl = `${location.origin}/item/${productId}.html`;
                    setPendingSameTabUrl(superdealUrl);
                    location.replace(superdealUrl);
                }
            }
        };

        window.addEventListener('click', handleProductClick, true);
        document.addEventListener('click', handleProductClick, true);

        const originalOpen = window.open;
        window.open = function(url, target, features) {
            const resolvedUrl = resolveSameTabUrl(url);
            if (resolvedUrl) {
                if (isBundleLink(String(url || '')) && resolvedUrl.includes('/item/')) location.replace(resolvedUrl);
                else location.href = resolvedUrl;
                return window;
            }

            if ((url === '' || url == null || url === 'about:blank') && target === '_blank' && pendingSameTabUrl) {
                if (pendingSameTabUrl.includes('/item/')) location.replace(pendingSameTabUrl);
                else location.href = pendingSameTabUrl;
                return window;
            }
            return originalOpen.apply(this, arguments);
        };

        log('preventNewTabs: product links will open in same tab');
    }

    function injectGlobalCSS() {
        if (document.getElementById(CSS_ID)) return;
        const s = document.createElement('style');
        s.id = CSS_ID;
        s.textContent = '.l2_lq,.k9_k1{display:none!important}';
        const target = document.head || document.documentElement;
        if (target) {
            target.appendChild(s);
            log('Injected global CSS placeholder');
        }
    }

    function hideSearchAds() {
        if (!FEATURES.hideAds) return;
        const cardList = document.getElementById('card-list');
        if (!cardList) return;
        const cards = cardList.querySelectorAll(PRODUCT_CARD_SELECTORS[0]);
        let hidden = 0;
        for (const card of cards) {
            const html = card.innerHTML;
            if (html.includes('>Ad<') || html.includes('>Ad </') || html.includes('sponsored')) {
                card.style.display = 'none';
                hidden++;
                continue;
            }
            if (card.querySelector('[data-spm*="ad"],.ad-badge,.sponsored-badge')) {
                card.style.display = 'none';
                hidden++;
            }
        }
        if (hidden) log('hideSearchAds: blocked', hidden);
    }

    function hasBundleDealCheck(el) {
        const link = el.querySelector('a[href]');
        if (link && isBundleLink(link.href)) return true;
        const text = (el.textContent || '').toLowerCase();
        return BUNDLE_KEYWORDS.some(k => text.includes(k.toLowerCase()));
    }

    FilterConfig = loadFilterConfig();
    log('Config loaded:', JSON.stringify(FilterConfig));

    function loadFilterConfig() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) return JSON.parse(saved);
        } catch {}
        return { hideSponsored: true, hideBundles: true, orderThreshold: 10, autoCollect: false, highlightDuplicates: true, debug: false };
    }

    function saveFilterConfig() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(FilterConfig));
        } catch (e) {
            log('saveFilterConfig failed:', e.message);
        }
    }

    function extractOrderFromUrl(url) {
        try {
            const match = url.match(/pdp_ext_f=([^&]+)/);
            if (!match) return null;
            const decoded = decodeURIComponent(match[1]);
            const data = JSON.parse(decoded);
            const order = parseInt(data.order);
            return isNaN(order) ? null : order;
        } catch {
            return null;
        }
    }

    function isProcessed(el) {
        return el.dataset.optimizerProcessed === 'true';
    }

    function markProcessed(el) {
        el.dataset.optimizerProcessed = 'true';
    }

    function extractProductId(url) {
        const match = url.match(/\/item\/(\d+)/);
        return match ? match[1] : null;
    }

    function highlightDuplicates() {
        const cards = document.querySelectorAll(PRODUCT_CARD_SELECTORS.join(','));
        const groups = {};

        cards.forEach(card => {
            if (card.style.display === 'none') return;
            const link = card.querySelector('a[href*="/item/"]');
            if (!link) return;
            const id = extractProductId(link.getAttribute('href') || '');
            if (!id) return;
            if (!groups[id]) groups[id] = [];
            groups[id].push(card);
        });

        let dupGroups = 0;
        for (const id in groups) {
            const group = groups[id];
            if (group.length < 2) continue;
            dupGroups++;

            group.forEach((card, index) => {
                card.style.border = '2px solid #ffcc00';
                card.style.borderRadius = '4px';

                let badge = card.querySelector('.duplicate-badge');
                if (!badge) {
                    badge = document.createElement('div');
                    badge.className = 'duplicate-badge';
                    badge.style.cssText = 'position:absolute;top:4px;left:4px;background:#ffcc00;color:#333;padding:2px 6px;border-radius:3px;font-size:11px;font-weight:bold;z-index:10;';
                    card.style.position = 'relative';
                    card.appendChild(badge);
                }
                badge.textContent = '×' + group.length;
            });
        }
        if (dupGroups) log('highlightDuplicates: found', dupGroups, 'duplicate groups');
    }

    function processSearchResults() {
        if (!FEATURES.searchFilters) return;
        const cards = document.querySelectorAll(PRODUCT_CARD_SELECTORS.join(','));
        let hiddenBundles = 0, hiddenSponsored = 0;
        cards.forEach(card => {
            if (isProcessed(card)) return;
            markProcessed(card);

            const link = card.querySelector('a.search-card-item, a[href*="/item/"]');
            if (!link) return;

            const url = link.getAttribute('href') || '';
            const order = extractOrderFromUrl(url);
            const isBundle = hasBundleDealCheck(card);

            let hide = false;
            if (FilterConfig.hideBundles && isBundle) { hide = true; hiddenBundles++; }
            if (FilterConfig.hideSponsored && order !== null && order > 0 && order < FilterConfig.orderThreshold) { hide = true; hiddenSponsored++; }
            if (hide) card.style.display = 'none';
        });
        if (hiddenBundles || hiddenSponsored) log('processSearchResults: hidden', hiddenBundles, 'bundles,', hiddenSponsored, 'sponsored');

        if (FilterConfig.highlightDuplicates) {
            highlightDuplicates();
        }
    }

    function addFilterToggleButton() {
        if (!FEATURES.filterToggleButton) return;
        if (!document.body || document.getElementById('aliexpress-filter-toggle')) return;
        const btn = document.createElement('button');
        btn.id = 'aliexpress-filter-toggle';
        btn.innerHTML = '<div style="font-size:12px;line-height:1.2;"><div>TOOLS Filters</div><div style="font-size:10px;">Sponsored:'+(FilterConfig.hideSponsored?'ON':'OFF')+' | Bundles:'+(FilterConfig.hideBundles?'ON':'OFF')+' | Dups:'+(FilterConfig.highlightDuplicates?'ON':'OFF')+' | Dbg:'+(FilterConfig.debug?'ON':'OFF')+'</div></div>';
        btn.style.cssText = 'position:fixed;top:20px;right:20px;background:#ff4400;color:white;border:none;padding:10px 15px;border-radius:5px;cursor:pointer;z-index:10000;font-family:Arial,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,0.3);text-align:center;';
        btn.addEventListener('click', showFilterPanel);
        document.body.appendChild(btn);
    }

    function showFilterPanel() {
        const existing = document.querySelector('#filter-panel');
        if (existing) { existing.remove(); return; }

        const panel = document.createElement('div');
        panel.id = 'filter-panel';
        panel.innerHTML = `
            <div style="font-weight:bold;margin-bottom:10px;">AliExpress Filters</div>
            <label style="display:block;margin-bottom:10px;">
                <input type="checkbox" id="toggle-sponsored" ${FilterConfig.hideSponsored?'checked':''}>
                Hide Sponsored (order &lt; ${FilterConfig.orderThreshold})
            </label>
            <label style="display:block;margin-bottom:10px;">
                <input type="checkbox" id="toggle-bundles" ${FilterConfig.hideBundles?'checked':''}>
                Hide Bundle Deals
            </label>
            <label style="display:block;margin-bottom:10px;">
                <input type="checkbox" id="toggle-duplicates" ${FilterConfig.highlightDuplicates?'checked':''}>
                Highlight Duplicates
            </label>
            <label style="display:block;margin-bottom:15px;">
                <input type="checkbox" id="toggle-debug" ${FilterConfig.debug?'checked':''}>
                Debug Mode (console logging)
            </label>
            <button id="apply-filters" style="background:#00a650;color:white;border:none;padding:8px 16px;border-radius:3px;cursor:pointer;margin-right:10px;">Apply</button>
            <button id="close-panel" style="background:#666;color:white;border:none;padding:8px 16px;border-radius:3px;cursor:pointer;">Close</button>
        `;
        panel.style.cssText = 'position:fixed;top:80px;right:20px;background:white;border:2px solid #ff4400;padding:20px;border-radius:8px;z-index:10001;font-family:Arial,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,0.3);min-width:300px;';

        panel.querySelector('#apply-filters').addEventListener('click', () => {
            FilterConfig.hideSponsored = panel.querySelector('#toggle-sponsored').checked;
            FilterConfig.hideBundles = panel.querySelector('#toggle-bundles').checked;
            FilterConfig.highlightDuplicates = panel.querySelector('#toggle-duplicates').checked;
            FilterConfig.debug = panel.querySelector('#toggle-debug').checked;
            saveFilterConfig();
            const btn = document.querySelector('#aliexpress-filter-toggle');
            btn.innerHTML = '<div style="font-size:12px;line-height:1.2;"><div>TOOLS Filters</div><div style="font-size:10px;">Sponsored:'+(FilterConfig.hideSponsored?'ON':'OFF')+' | Bundles:'+(FilterConfig.hideBundles?'ON':'OFF')+' | Dups:'+(FilterConfig.highlightDuplicates?'ON':'OFF')+' | Dbg:'+(FilterConfig.debug?'ON':'OFF')+'</div></div>';
            log('Filter config updated:', FilterConfig);
            panel.remove();
            document.querySelectorAll('[data-optimizer-processed]').forEach(c => c.dataset.optimizerProcessed = 'false');
            document.querySelectorAll('.duplicate-badge').forEach(b => b.remove());
            document.querySelectorAll(PRODUCT_CARD_SELECTORS.join(',')).forEach(c => c.style.border = '');
            processSearchResults();
        });

        const removePanel = () => {
            panel.remove();
            document.removeEventListener('keydown', escListener);
            document.removeEventListener('click', clickOutsideListener);
        };

        const escListener = (e) => { if (e.key === 'Escape') removePanel(); };
        const clickOutsideListener = (e) => {
            if (!panel.contains(e.target) && e.target.id !== 'aliexpress-filter-toggle') removePanel();
        };

        panel.querySelector('#close-panel').addEventListener('click', removePanel);

        setTimeout(() => {
            document.addEventListener('keydown', escListener);
            document.addEventListener('click', clickOutsideListener);
        }, 0);

        document.body.appendChild(panel);
    }

    function setupTotalPrice() {
        if (!FEATURES.totalPriceDisplay) return;
        log('PDP: initializing total price display');

        if (totalPriceElement && totalPriceElement.isConnected) {
            log('PDP: removing stale total price element');
            totalPriceElement.remove();
        }
        totalPriceElement = document.createElement('div');
        totalPriceElement.style.cssText = 'display:inline-block;background:linear-gradient(135deg,#ff6600,#ff4400);color:white;padding:6px 14px;border-radius:6px;font-size:1.1em;font-weight:bold;font-family:Arial,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,0.2);margin:4px 0 0 0;';

        if (totalPriceInterval) {
            log('PDP: clearing previous price update interval');
            clearInterval(totalPriceInterval);
        }

        const priceSelectors = [
            'span[class^="price-default--current--"]'
        ];

        let previousTotal = null;

        const updateTotal = () => {
            let priceEl = null;
            for (const sel of priceSelectors) {
                priceEl = document.querySelector(sel);
                if (priceEl) break;
            }
            if (!priceEl) return;

            const shipEl = document.querySelector('.dynamic-shipping-line, div[ae_button_type="sku_shipmethod_click"]');
            const qtyEl = document.querySelector('div[class*="quantity--picker"] input');

            const [price, prefix, suffix] = parsePrice(priceEl.textContent);
            const [shipping] = shipEl?.textContent.includes(':') ? parsePrice(shipEl.textContent) : [0];
            const quantity = parseInt(qtyEl?.value) || 1;

            if (!price) return;

            const total = (price * quantity + shipping).toFixed(2);
            if (total === previousTotal) return;

            previousTotal = total;
            totalPriceElement.textContent = `Total: ${prefix}${total}${suffix}`;
            log('PDP: total updated: ' + total + ' | price=' + price + ' qty=' + quantity + ' ship=' + shipping);

            if (!totalPriceElement.isConnected && (shipping > 0 || quantity > 1)) {
                priceEl.parentNode.parentNode.appendChild(totalPriceElement);
                log('PDP: total price element appended to DOM');
            }
        };

        totalPriceInterval = setInterval(updateTotal, 500);
        log('PDP: price update interval started (500ms)');
    }

    function setupCouponCollector() {
        if (!FEATURES.couponCollector) return;
        log('setupCouponCollector: starting...');

        if (document.getElementById('auto-coupon-btn')) {
            log('setupCouponCollector: button already exists');
            return;
        }

        function findAndSetupCouponBlock() {
            const couponBlock = document.querySelector('[class*="coupon-block--content"], [class*="coupon-block--wrap"]');
            if (!couponBlock) return false;

            log('setupCouponCollector: found coupon block');

            const container = document.createElement('span');
            container.style.cssText = 'display:inline-flex;align-items:center;gap:4px;margin-left:8px;';
            container.id = 'auto-coupon-container';

            const btn = document.createElement('button');
            btn.id = 'auto-coupon-btn';
            btn.textContent = 'Collect All';
            btn.style.cssText = 'padding:2px 8px;background:#ff6600;color:white;border:none;border-radius:4px;cursor:pointer;font-size:11px;';
            btn.addEventListener('click', autoCollectCoupons);
            container.appendChild(btn);

            const toggleLabel = document.createElement('label');
            toggleLabel.style.cssText = 'display:inline-flex;align-items:center;gap:2px;font-size:10px;color:#666;cursor:pointer;white-space:nowrap;';
            toggleLabel.title = 'Automatically collect coupons when page loads';

            const toggle = document.createElement('input');
            toggle.type = 'checkbox';
            toggle.checked = FilterConfig.autoCollect;
            toggle.style.cssText = 'margin:0;cursor:pointer;';
            toggle.addEventListener('change', (e) => {
                FilterConfig.autoCollect = e.target.checked;
                saveFilterConfig();
                log('setupCouponCollector: auto-collect', e.target.checked ? 'enabled' : 'disabled');
            });

            const toggleText = document.createElement('span');
            toggleText.textContent = 'Auto';

            toggleLabel.appendChild(toggle);
            toggleLabel.appendChild(toggleText);
            container.appendChild(toggleLabel);

            couponBlock.appendChild(container);
            log('setupCouponCollector: added Collect All button (auto=' + (FilterConfig.autoCollect ? 'ON' : 'OFF') + ')');

            return true;
        }

        if (findAndSetupCouponBlock()) {
            if (FilterConfig.autoCollect) autoCollectCoupons();
            return;
        }

        log('setupCouponCollector: coupon block not found, polling...');
        const pollInterval = setInterval(() => {
            if (findAndSetupCouponBlock()) {
                clearInterval(pollInterval);
                if (FilterConfig.autoCollect) autoCollectCoupons();
                log('setupCouponCollector: stopped polling, found block');
            }
        }, 500);

        const timeout = setTimeout(() => {
            clearInterval(pollInterval);
            log('setupCouponCollector: stopped polling after timeout, no block found');
        }, 10000);

        cleanupFns.push(() => clearInterval(pollInterval), () => clearTimeout(timeout));
    }

    function autoCollectCoupons() {
        if (!FEATURES.couponCollector) return;
        log('PDP: autoCollectCoupons starting...');

        const couponBlock = document.querySelector('[class*="coupon-block--content"], [class*="coupon-block--wrap"]');
        if (!couponBlock) {
            log('PDP: autoCollectCoupons - no coupon block found');
            return;
        }

        log('PDP: autoCollectCoupons - clicking coupon block to open modal');
        couponBlock.click();

        // Poll for collect buttons in modal
        const pollInterval = setInterval(() => {
            const collectButtons = document.querySelectorAll(
                '[ae_button_type="Promotion_shopCoupon_collect"], ' +
                '[ae_button_type="Promotion_platformCoupon_collect"], ' +
                '.shop-coupon--button--MDUa35I, ' +
                '.base--button--3B0RPE8'
            );

            if (collectButtons.length > 0) {
                clearInterval(pollInterval);
                log('PDP: autoCollectCoupons - found', collectButtons.length, 'collect buttons');

                let collected = 0;
                collectButtons.forEach((button, index) => {
                    if (button.textContent.includes('Collect')) {
                        log('PDP: autoCollectCoupons - clicking button', index + 1, '-', button.textContent.trim());
                        button.click();
                        collected++;
                    }
                });

                if (collected > 0) {
                    log('PDP: autoCollectCoupons - collected', collected, 'coupon(s)');
                    showCouponNotification(`Collected ${collected} coupon${collected > 1 ? 's' : ''}!`);
                } else {
                    log('PDP: autoCollectCoupons - no collectable coupons found');
                }

                setTimeout(() => {
                    const closeBtn = document.querySelector('.comet-v2-modal-close, [class*="modal-close"]');
                    if (closeBtn) {
                        log('PDP: autoCollectCoupons - closing modal');
                        closeBtn.click();
                    }
                }, 1000);
            }
        }, 300);

        const timeout = setTimeout(() => {
            clearInterval(pollInterval);
            log('PDP: autoCollectCoupons - timeout waiting for modal');
        }, 5000);

        cleanupFns.push(() => clearInterval(pollInterval), () => clearTimeout(timeout));
    }

    function showCouponNotification(message) {
        log('showCouponNotification:', message);
        const existing = document.querySelector('.coupon-notification');
        if (existing) existing.remove();

        const notif = document.createElement('div');
        notif.className = 'coupon-notification';
        notif.style.cssText = 'position:fixed;top:20px;left:20px;background:#00a650;color:white;padding:10px 15px;border-radius:5px;z-index:10000;font-family:Arial,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,0.3);';
        notif.textContent = message;
        document.body.appendChild(notif);

        setTimeout(() => notif.remove(), 3000);
    }

    function trySkipBundleDeals() {
        if (!FEATURES.skipBundleDeals) return;
        const primaryId = extractPrimaryProductId(location.href);
        if (!primaryId) {
            log('trySkipBundleDeals: no productIds in URL, cannot redirect');
            return;
        }
        const url = `${location.origin}/item/${primaryId}.html`;
        log('trySkipBundleDeals: redirecting to', url);
        location.replace(url);
    }

    function selectChoiceFilter() {
        if (!FEATURES.autoChoiceFilter) return;

        const tryClick = () => {
            const labels = document.querySelectorAll('label, [class*="filter-item"], [class*="checkbox"]');
            for (const el of labels) {
                if (el.dataset.choiceClicked) continue;
                const text = (el.textContent || '').trim();

                // Match exact "Choice" label
                if (/^choice$/i.test(text)) {
                    const input = el.querySelector('input[type="checkbox"]') || el;
                    if (!input.checked) {
                        el.dataset.choiceClicked = 'true';
                        log('autoChoiceFilter: selected Choice filter');
                        input.click();
                        return true;
                    }
                }
            }
            return false;
        };

        if (!tryClick()) {
            let attempts = 0;
            const timer = setInterval(() => {
                attempts++;
                if (tryClick() || attempts > 10) clearInterval(timer);
            }, 500);
        }
    }

    function injectOrderExporter() {
        if (!FEATURES.orderExporter) return;
        log('Injecting order exporter...');
        const script = document.createElement('script');
        script.textContent = `
(function() {
    if (window.__ao3_exporter_loaded) return;
    window.__ao3_exporter_loaded = true;
    console.log('[AliExpress Exporter] Starting...');

    class OrderStorage {
        constructor() {
            this.storageKey = 'aliexpress_orders';
        }

        getOrders() {
            try {
                const data = localStorage.getItem(this.storageKey) || '[]';
                return JSON.parse(data);
            } catch (e) {
                console.error('Error loading orders:', e);
                return [];
            }
        }

        setOrders(orders) {
            localStorage.setItem(this.storageKey, JSON.stringify(orders));
        }

        clearAll() {
            localStorage.removeItem(this.storageKey);
        }

        findOrdersData(orderData) {
            const orderObjects = [];
            for (const key in orderData) {
                if (key.startsWith('pc_om_list_order_')) {
                    orderObjects.push(orderData[key]);
                }
            }
            return orderObjects;
        }

        formatSkuAttributes(product) {
            if (!product.skuAttrs || !Array.isArray(product.skuAttrs)) return '';
            return product.skuAttrs.map((attr) => \`\${attr.name}: \${attr.text}\`).join(', ');
        }

        parseOrderResponse(response) {
            const products = [];
            try {
                const orderData = response.response.data.data;
                const orders = this.findOrdersData(orderData);

                for (const order of orders) {
                    const orderLines = order.fields.orderLines || [];
                    for (const orderLine of orderLines) {
                        products.push({
                            id: \`\${orderLine.orderLineId}-\${orderLine.productId}-\${orderLine.skuId}\`,
                            orderId: order.id,
                            orderLineId: orderLine.orderLineId,
                            skuId: orderLine.skuId,
                            productId: orderLine.productId,
                            title: orderLine.itemTitle,
                            attributes: this.formatSkuAttributes(orderLine),
                            quantity: orderLine.quantity,
                            price: orderLine.itemPriceText,
                            priceInfo: orderLine.formatPriceInfo,
                            currency: orderLine.currencyCode,
                            productUrl: \`https:\${orderLine.itemDetailUrl}\`,
                            imageUrl: orderLine.itemImgUrl,
                            storeName: order.fields.storeName,
                            storePageUrl: order.fields.storePageUrl ? \`https:\${order.fields.storePageUrl}\` : '',
                            status: order.fields.statusText,
                            orderDate: order.fields.orderDateText,
                            timestamp: response.timestamp,
                        });
                    }
                }
            } catch (error) {
                console.error('Error parsing order response:', error);
            }
            return products;
        }

        processResponse(responseData) {
            const products = this.parseOrderResponse(responseData);
            const existingOrders = this.getOrders();

            for (const product of products) {
                const index = existingOrders.findIndex(
                    (p) => p.id === product.id && p.orderId === product.orderId
                );

                if (index >= 0) {
                    existingOrders[index] = { ...existingOrders[index], ...product };
                } else {
                    existingOrders.push(product);
                }
            }

            this.setOrders(existingOrders);
            return existingOrders.length;
        }

        exportToJSON() {
            const orders = this.getOrders();
            return JSON.stringify(orders, null, 2);
        }

        exportToCSV() {
            const orders = this.getOrders();
            if (orders.length === 0) return '';

            const headers = [
                'Order ID', 'Order Line ID', 'Product ID', 'SKU ID',
                'Title', 'Attributes', 'Quantity', 'Price', 'Currency',
                'Store Name', 'Status', 'Order Date', 'Product URL', 'Image URL'
            ];

            const rows = orders.map(order => [
                order.orderId,
                order.orderLineId,
                order.productId,
                order.skuId,
                \`"\${order.title.replace(/"/g, '""')}"\`,
                \`"\${order.attributes.replace(/"/g, '""')}"\`,
                order.quantity,
                order.price,
                order.currency,
                \`"\${order.storeName.replace(/"/g, '""')}"\`,
                order.status,
                order.orderDate,
                order.productUrl,
                order.imageUrl
            ]);

            return [headers.join(','), ...rows.map(row => row.join(','))].join('\\n');
        }
    }

    const storage = new OrderStorage();

    const originalXHR = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
        if (url.includes('mtop.aliexpress.trade.buyer.order.list')) {
            console.log('[AliExpress Exporter] Intercepted XHR:', url);
            this.addEventListener('load', function() {
                try {
                    const responseData = JSON.parse(this.responseText);
                    console.log('[AliExpress Exporter] Processing response...');
                    const count = storage.processResponse({
                        url: url,
                        response: responseData,
                        timestamp: Date.now()
                    });
                    console.log('[AliExpress Exporter] Total orders:', count);
                    updateUI(count);
                } catch (error) {
                    console.error('[AliExpress Exporter] Error:', error);
                }
            });
        }
        return originalXHR.apply(this, arguments);
    };

    const originalFetch = window.fetch;
    window.fetch = async function(...args) {
        const [resource, config] = args;
        try {
            const response = await originalFetch.apply(this, args);
            const clone = response.clone();
            const url = resource.toString();

            if (url.includes('mtop.aliexpress.trade.buyer.order.list')) {
                console.log('[AliExpress Exporter] Intercepted fetch:', url);
                clone.json().then(responseData => {
                    console.log('[AliExpress Exporter] Processing response...');
                    const count = storage.processResponse({
                        url: url,
                        response: responseData,
                        timestamp: Date.now()
                    });
                    console.log('[AliExpress Exporter] Total orders:', count);
                    updateUI(count);
                }).catch(err => {
                    console.error('[AliExpress Exporter] Failed to parse:', err);
                });
            }
            return response;
        } catch (error) {
            console.error('[AliExpress Exporter] Fetch error:', error);
            throw error;
        }
    };

    console.log('[AliExpress Exporter] Interceptors installed!');

    function updateUI(count) {
        const countElement = document.getElementById('ae-order-count');
        if (countElement) {
            countElement.textContent = count;
        }
    }

    function createUI() {
        if (document.getElementById('ae-exporter-ui')) return;

        const container = document.createElement('div');
        container.id = 'ae-exporter-ui';
        container.style.cssText = \`
            position: fixed;
            top: 70px;
            right: 20px;
            z-index: 9998;
            background: white;
            border: 2px solid #ff6600;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            font-family: Arial, sans-serif;
            min-width: 280px;
        \`;

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:10px 15px;border-bottom:1px solid #eee;';

        const title = document.createElement('span');
        title.textContent = 'Orders Exporter';
        title.style.cssText = 'font-weight:bold;font-size:14px;color:#333;';

        const btnGroup = document.createElement('span');
        btnGroup.style.cssText = 'display:flex;gap:6px;';

        const collapseBtn = document.createElement('button');
        collapseBtn.textContent = '\u2212';
        collapseBtn.style.cssText = 'background:none;border:1px solid #ccc;border-radius:3px;cursor:pointer;font-size:14px;padding:0 6px;line-height:1;color:#666;';
        collapseBtn.title = 'Minimize';

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '\u00D7';
        closeBtn.style.cssText = 'background:none;border:1px solid #ccc;border-radius:3px;cursor:pointer;font-size:14px;padding:0 6px;line-height:1;color:#666;';
        closeBtn.title = 'Close';

        btnGroup.appendChild(collapseBtn);
        btnGroup.appendChild(closeBtn);
        header.appendChild(title);
        header.appendChild(btnGroup);
        container.appendChild(header);

        const body = document.createElement('div');
        body.id = 'ae-exporter-body';
        body.style.cssText = 'padding:10px 15px 15px;';

        body.innerHTML = \`
            <div style="margin-bottom: 10px; font-size: 13px; color: #666;">
                Orders: <span id="ae-order-count" style="font-weight: bold; color: #ff6600;">0</span>
            </div>
            <div style="margin-bottom: 10px; font-size: 12px; color: #888;">
                Scroll to load more orders
            </div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
                <button id="ae-export-json" style="background: #ff6600; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-size: 13px;">Export JSON</button>
                <button id="ae-export-csv" style="background: #28a745; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-size: 13px;">Export CSV</button>
                <button id="ae-view-orders" style="background: #007bff; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-size: 13px;">View Orders</button>
                <button id="ae-clear" style="background: #dc3545; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-size: 13px;">Clear All</button>
            </div>
        \`;

        container.appendChild(body);
        document.body.appendChild(container);

        document.getElementById('ae-export-json').onclick = exportJSON;
        document.getElementById('ae-export-csv').onclick = exportCSV;
        document.getElementById('ae-view-orders').onclick = viewOrders;
        document.getElementById('ae-clear').onclick = clearAll;

        let collapsed = false;

        collapseBtn.addEventListener('click', () => {
            collapsed = !collapsed;
            body.style.display = collapsed ? 'none' : '';
            collapseBtn.textContent = collapsed ? '+' : '\u2212';
            collapseBtn.title = collapsed ? 'Expand' : 'Minimize';
            container.style.minWidth = collapsed ? 'auto' : '280px';
        });

        closeBtn.addEventListener('click', () => {
            container.remove();
        });

        updateUI(storage.getOrders().length);
    }

    function exportJSON() {
        const json = storage.exportToJSON();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = \`aliexpress_orders_\${Date.now()}.json\`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        alert('JSON exported!');
    }

    function exportCSV() {
        const csv = storage.exportToCSV();
        if (!csv) {
            alert('No orders to export!');
            return;
        }
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = \`aliexpress_orders_\${Date.now()}.csv\`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        alert('CSV exported!');
    }

    function viewOrders() {
        const orders = storage.getOrders();
        if (orders.length === 0) {
            alert('No orders yet!');
            return;
        }
        console.table(orders);
        alert(\`\${orders.length} orders in console (F12)\`);
    }

    function clearAll() {
        if (confirm('Clear all orders?')) {
            storage.clearAll();
            updateUI(0);
            alert('Cleared!');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createUI);
    } else {
        setTimeout(createUI, 500);
    }
})();
`;
        (document.head || document.documentElement).insertBefore(script, (document.head || document.documentElement).firstChild);
        script.remove();
        log('Order exporter injected');
    }

    function debounce(fn, delay) {
        let t;
        const debounced = (...a) => {
            clearTimeout(t);
            t = setTimeout(() => fn(...a), delay);
        };
        debounced.cancel = () => {
            clearTimeout(t);
            t = null;
        };
        return debounced;
    }

    const debouncedSearchUpdate = debounce(() => {
        if (getPageType() !== 'search') return;
        hideSearchAds();
        processSearchResults();
    }, 300);

    function startSearchObserver() {
        if (!FEATURES.searchFilters) return;
        if (searchObserver) return;
        const cardList = document.getElementById('card-list');
        if (!cardList) return;
        searchObserver = new MutationObserver(debouncedSearchUpdate);
        searchObserver.observe(cardList, { childList: true, subtree: true });
        log('startSearchObserver: observing #card-list');
    }

    function stopSearchObserver() {
        if (searchObserver) {
            searchObserver.disconnect();
            searchObserver = null;
            log('stopSearchObserver: observer stopped');
        }
    }

    function init() {
        log('init() called, url=', location.href, 'readyState=', document.readyState);
        const type = getPageType();
        log('init: pageType=', type, 'url=', location.href);

        stopSearchObserver();
        cleanupFns.forEach(fn => fn());
        cleanupFns.length = 0;

        if (totalPriceInterval) {
            clearInterval(totalPriceInterval);
            totalPriceInterval = null;
        }
        if (totalPriceElement && totalPriceElement.isConnected) {
            totalPriceElement.remove();
            totalPriceElement = null;
        }
        debouncedSearchUpdate.cancel();
        injectGlobalCSS();

        switch (type) {
            case 'bundle_redirect':
                log('init: calling trySkipBundleDeals');
                trySkipBundleDeals();
                break;
            case 'order':
                injectOrderExporter();
                break;
            case 'search':
                selectChoiceFilter();
                addFilterToggleButton();
                hideSearchAds();
                processSearchResults();
                startSearchObserver();
                break;
            case 'product':
                log('PDP: entering product page mode');
                setupTotalPrice();
                setupCouponCollector();
                break;
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            preventNewTabs();
            init();
        });
    } else {
        preventNewTabs();
        init();
    }

    onNavigate(() => {
        setTimeout(init, 100);
    });
})();
