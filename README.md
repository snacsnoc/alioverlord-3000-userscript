# AliOverlord 3000 

This is a combined collection of userscripts I wrote specifically for Aliexpress over the years, combined into one mega poweruser Aliexpress UX fixer-er. It fixes pain points that I've experienced + some added nice-to-haves where Aliexpress fails in their UI. This uses selectors that AliExpress changes constantly, so it may break over time.

## Install

**Tampermonkey / Violentmonkey**

1. Install the extension for [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/)
2. Open `alioverlord-3000.user.js` raw from this repo: https://github.com/snacsnoc/alioverlord-3000-userscript/blob/main/alioverlord-3000.user.js
3. Click "Install" / "Raw" to import

Or copy the file contents into a new userscript manually. Do whatever you want, I don't care.

## What it does on each page

I have a strong disdain for userscripts that have a "use it and find out lol" approach to what the userscript actually does. To document AliOverlord 3000, here's what it actually does:

**Search** 
- strips sponsored items (order rank < 10), bundle deals, `>Ad<` markers. Highlights duplicates with a yellow border.
	* For reference, "Sponsored" items appear in search listing invisibly, but are promoted to the top and aren't affected by sorting

Orange **TOOLS Filters** 
- button top-right toggles what gets filtered. Panel closes with ESC or click-outside.

**Product** 
- Combined total of product + shipping price. Adds a `Total: $X.XX` badge below the price, updated as you change quantity/shipping
- Adds a "Collect All" button beside coupons with an Auto toggle (persisted in config). Auto mode clicks open the coupon modal, collects every coupon, then closes
    - Sometimes sellers have store-specific coupons, this makes sure you collect them. It does not copy any store-wide Aliexpress coupons to your clipboard, nor apply those types at checkout.

**Bundle redirect** (`/ssr/.../BundleDeals`) 
- extracts the primary product ID and redirects to the item page. Product links open in the same tab (Ctrl/Cmd/middle-click still opens new tabs).

**Same tab**: Clicks on products will remain in the same tab. AliExpress likes to open a new tab for everything you click :(

**Order history** (`/p/order/`) 
- injects a floating panel that intercepts XHR/fetch for order data. Export JSON or CSV from the panel. Minimizable (click `−`, shows `+` to expand), closable (`×`). Scroll down your order history, click "Load orders" and the order history will accumulate for export. 

## Config

Stored in localStorage under `ao3_filter_v2`:

- `hideSponsored: bool` - default true
- `hideBundles: bool` - default true
- `orderThreshold: int` - default 10 (items with order rank below this get hidden)
- `autoCollect: bool` - default false
- `highlightDuplicates: bool` - default true
- `debug: bool` - default false (gates console.log noise)

Toggled from the filter panel on search pages, or the "Auto" checkbox beside coupon collector.

## Tests

```sh
node tests/run-all.js
```

Functions are extracted from the userscript via regex in `test-utils.js`, sorta flakey but whatever.

## Notes

- **Selector drift**: AliExpress rotates CSS class names frequently. `PRODUCT_CARD_SELECTORS`, `priceSelectors`, and the coupon block query may break between visits. 
- `@grant none` runs in page context, config in localStorage is visible to page scripts
- Bundle keyword detection covers EN, ES, PT, FR, ZH, JA, KO. Untranslated bundles need a new entry in `BUNDLE_KEYWORDS`