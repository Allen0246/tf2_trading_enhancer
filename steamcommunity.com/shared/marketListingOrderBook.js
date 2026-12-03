/*
@description: Reads an item's Steam Market order book (highest buy order,
cheapest listing) straight off its listing page. Steam's current Market UI
has no separate order-book request behind that page (see
BUY_ORDER_TEXT_PATTERN's note below), so the page is the source: the
cheapest individual listing from the page's own listing data where it can
(see parseListingSearchFromPageHtml), everything else from its rendered text.

Shared by steamcommunity.com/fabricatorMultiBuy (the finished Kit's value
card) and steamcommunity.com/inventoryMarketActions (Quick Sell / Instant
Sell - the market/orderbook endpoint failed live there with "No order book
data for this item").
*/

// Lives in utils/ (utils/scmPricing.js needs it too, and runs outside
// steamcommunity.com); re-exported for this folder's existing importers.
import { parsePriceParts } from "../../utils/priceText.js";

export { parsePriceParts };

// Confirmed live: Steam's rendered text can carry punctuation as an HTML
// entity ("&#x27;" for an apostrophe) rather than the real character -
// decoded defensively for a span's own text content too, not just the href
// text it was first confirmed against.
export function decodeHtmlEntities(text) {
  return text
    .replace(/&#x27;|&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}


/*
@description: Extracts an item's buy-order count/price and lowest
sell-listing price DIRECTLY off its Steam Market listing page's rendered
text - confirmed live via the real page DOM (both the "Place an
order" widget and a result card). Steam's CURRENT Market UI renders both as
plain, styled text through auto-generated, hashed CSS class names
("BPTxiJF58z0-", "h9k0m4mdzeY-", etc. - far too unstable to key extraction
off of), with NO separate itemordershistogram/orderbook API call backing
either one at all - confirmed live via the browser Network tab: a direct
browser navigation to the listing page shows exactly ONE request, the
document itself, nothing else. Same "read the rendered text, not a JSON API"
situation fabricatorMultiBuy's own extractValidNamesFromSearchHtml already
established for the /market/search page.

Not market/orderbook (scoped to an item you own/are selling) and not
item_nameid + itemordershistogram (this page no longer exposes item_nameid);
both were tried and confirmed wrong live.
*/
// Steam renders the order book in two layouts (both confirmed live against
// real listing pages):
//   - Individual listings (Strange weapons, Fabricators - fewer listings):
//     "1 256 requests to buy at <!-- -->€1,70 or lower", one span, and each
//     listing below as a price span + its own "Buy" button.
//   - Grouped (Keys, crates - high volume): "<span>464,669</span> requests to
//     buy at <span>€1,90</span> or lower" and "<span>45,539</span> for sale
//     starting at <span>€1,91</span>" - each number in its own span, and NO
//     per-listing Buy buttons at all (Quick/Instant Sell both found nothing
//     on a Key, reported live).
// So both sentences are matched on the page's TEXT (see listingPageText),
// which reads the same in either layout. The count's thousands separator
// varies ("464,669", "1\u00a0256"), so it's allowed but never a line break.
//
// SECURITY: in both layouts the price starts right after an element or
// comment boundary (its own <span>, or React's "<!-- -->" marker), so a line
// break is required there. Anyone listing an item can write these sentences
// into a Description Tag or custom name, but that text is escaped and can
// never contain a tag or comment, so it can't fake the price Quick Sell or
// Instant Sell would list at.
const BUY_ORDER_TEXT_PATTERN = /(\d[\d,. \u00a0\u202f]*)\s*requests?\s+to\s+buy\s+at[ \u00a0]*\n\s*([^\n]+?)\s+or\s+lower/i;
const FOR_SALE_STARTING_AT_TEXT_PATTERN = /for\s+sale\s+starting\s+at[ \u00a0]*\n\s*([^\n]+?)\s*(?:\n|$)/i;

// Steam's error page for a listing it couldn't load (seen live) - not "no
// orders", so it must not read as an empty order book.
const LOAD_ERROR_TEXT = "There was a problem loading this content";

// Script and style contents are page data, not rendered text (a listing's
// description can sit in a JSON blob there), so they're never read.
function withoutScriptsAndStyles(listingHtml) {
  return listingHtml.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
}

// The rendered text, with every tag and comment turned into a line break.
// Line breaks already in the text become spaces first, so a line break here
// always means a real element or comment boundary.
function listingPageText(listingHtml) {
  return listingHtml
    .replace(/[\r\n]+/g, " ")
    .replace(/<!--[\s\S]*?-->/g, "\n")
    .replace(/<[^>]+>/g, "\n");
}

// Individual-listings layout only (see BUY_ORDER_TEXT_PATTERN): matches each
// "<price span></span> ... <Buy button>" pairing in document order -
// confirmed live via the real page DOM for one result card (a price-styled
// <span>, e.g. "€1.57", immediately followed by a green "Buy" <button>).
// The page lists them in the account's own chosen Market sort, which Steam
// remembers (confirmed live, Oct 2026: with another sort chosen, the first
// listing was €2.25 while the cheapest was €0.30). So the first one is the
// cheapest only when the page's prices run cheapest-first (see
// parseListingOrderBookHtml); the page holds one page of listings, so with
// another sort the cheapest may not be on it at all. Tolerates an optional empty HTML
// comment right after the opening <span> - confirmed live (see
// buildPriceResult's own note): Steam's current front-end inserts one as a
// hydration-boundary marker immediately before the dynamic price value, and
// unlike BUY_ORDER_TEXT_PATTERN's generic capture, this one requires the
// price to start RIGHT where the comment would otherwise sit, so it has to
// be explicitly skipped here rather than merely stripped afterward.
const LISTING_PRICE_PATTERN =
  /<span[^>]*>\s*(?:<!--[\s\S]*?-->)?\s*([€$£¥]?\s?\d(?:[\d.,]|[ \u00a0\u202f](?=\d))*\s?[€$£¥]?)\s*<\/span>\s*<button[^>]*>\s*Buy\s*</gi;

/*
@description: Parses a matched price string (e.g. "€1,27") into this module's
own {minorUnits, formatted} shape, reusing parsePriceParts (already handles
both "."- and ","-decimal notations - confirmed live necessary here too:
the buy-order text and a result card's own price used DIFFERENT separators
in the same live session) rather than duplicating that logic. Normalizes to
exactly 2 decimal places in the formatted output regardless of the source
text's own precision - correct for every wallet currency confirmed live in
this codebase so far.

Steam's current Market UI renders the dynamic price value inside its
surrounding sentence with an empty HTML comment immediately before it (a
framework hydration-boundary marker, not a display glitch) - e.g. "buy at
<!-- -->€1,27 or lower". Stripped here rather than tightened in
BUY_ORDER_TEXT_PATTERN's own generic non-greedy capture group - robust
regardless of whether the comment lands before, after, or (in some other
locale/layout) around the price text.
@returns {?{minorUnits: number, formatted: string}} null if priceText itself
didn't contain a recognizable number at all.
See #113.
*/
function buildPriceResult(priceText) {
  const cleanedText = decodeHtmlEntities(priceText)
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  const parsed = parsePriceParts(cleanedText);
  if (!parsed) return null;
  return {
    minorUnits: Math.round(parsed.value * 100),
    formatted: `${parsed.prefix}${parsed.value.toFixed(2)}${parsed.suffix}`,
  };
}

// A price Steam shows elsewhere (e.g. the inventory panel's "Starting at:
// 0,30€") in the same {minorUnits, formatted} shape, or null.
export function parseMarketPriceText(priceText) {
  return buildPriceResult(String(priceText || ""));
}

/*
@param {boolean} [options.wholeUnits] - a whole-unit currency (see
WHOLE_UNIT_CURRENCY_IDS): a whole amount is written without decimals
("¥149"). An amount with cents (a fee calculation's result) keeps them.
*/
export function formatMinorUnits(minorUnits, prefix, suffix, { wholeUnits = false } = {}) {
  const decimals = wholeUnits && minorUnits % 100 === 0 ? 0 : 2;
  return `${prefix}${(minorUnits / 100).toFixed(decimals)}${suffix}`;
}

/*
@description: The currency text around an already-parsed price result's
number (e.g. prefix "€", or suffix "pуб."), read back off its formatted
string (buildPriceResult always writes "{prefix}{value}{suffix}").
@returns {{prefix: string, suffix: string}}
*/
export function currencyAffixesOf(priceResult) {
  return {
    prefix: priceResult.formatted.match(/^\D*/)?.[0] ?? "",
    suffix: priceResult.formatted.match(/\D*$/)?.[0] ?? "",
  };
}

/*
@description: Formats minorUnits in the same currency notation as an
already-parsed price result (see currencyAffixesOf).
*/
export function formatMinorUnitsLike(priceResult, minorUnits, options) {
  const { prefix, suffix } = currencyAffixesOf(priceResult);
  return formatMinorUnits(minorUnits, prefix, suffix, options);
}

/*
Steam's listing page also carries its listings as data: the JSON in its
<script id="valve-ssr-data">, renderContext.queryData, a
"market_item_search" query, with each listing's price (unPrice + unFee, in
minor units of eCurrency, Steam's numeric currency id), its full
description, and the total number of listings (pages[0].total_count).
Confirmed live (fabricatorMultiBuy's craftable check, 2026-11-29; eCurrency
3 with unPrice + unFee = 21507 on a listing shown as "215,07 EUR"). It holds
one page of listings in the account's own Market sort, like the rendered
page.

@description: The listings out of a Market listing page's own data (see the
note above). Pure, so it's testable without a fetch.
notUsableInCrafting is for fabricatorMultiBuy (see its own note).
@param {string} html - the listing page's HTML.
@param {string} itemName - the page's item name; a query for another item
on the same page is ignored.
@returns {?{totalCount: number, listings: Array<{priceMinorUnits: number, currencyId: number, notUsableInCrafting: boolean}>}}
null when the page has no such data (a changed page, an error page).
*/
export function parseListingSearchFromPageHtml(html, itemName) {
  const match = /<script\b[^>]*\bid="valve-ssr-data"[^>]*>([\s\S]*?)<\/script>/i.exec(String(html || ""));
  if (!match) return null;
  let queries;
  try {
    const queryData = JSON.parse(match[1])?.renderContext?.queryData;
    queries = (typeof queryData === "string" ? JSON.parse(queryData) : queryData)?.queries;
  } catch {
    return null;
  }
  if (!Array.isArray(queries)) return null;

  const wanted = String(itemName || "").trim().toLowerCase();
  for (const query of queries) {
    const [kind, params] = Array.isArray(query?.queryKey) ? query.queryKey : [];
    if (kind !== "market_item_search") continue;
    if (String(params?.strItemName || "").trim().toLowerCase() !== wanted) continue;
    const pages = query.state?.data?.pages;
    if (!Array.isArray(pages) || pages.length === 0) continue;

    const listings = pages
      .flatMap((page) => (Array.isArray(page?.listings) ? page.listings : []))
      .map((listing) => ({
        priceMinorUnits: Number(listing?.unPrice) + Number(listing?.unFee),
        currencyId: Number(listing?.eCurrency),
        notUsableInCrafting: (listing?.description?.descriptions || []).some((line) => NOT_USABLE_IN_CRAFTING_PATTERN.test(String(line?.value || ""))),
      }))
      .filter((listing) => Number.isFinite(listing.priceMinorUnits));
    const totalCount = Number(pages[0]?.total_count);
    return { totalCount: Number.isFinite(totalCount) ? totalCount : listings.length, listings };
  }
  return null;
}


const NOT_USABLE_IN_CRAFTING_PATTERN = /\(\s*Not Usable in Crafting\s*\)/i;

/*
Steam's currency ids (ECurrencyCode, the eCurrency of a listing and
g_rgWalletInfo.wallet_currency) and their ISO 4217 codes. Fixed by Valve;
a new Steam currency would get a new id, and an id missing here makes the
order book fall back to reading the page text (see listingDataLowestSellOrder).
*/
export const STEAM_CURRENCY_CODES = {
  1: "USD", 2: "GBP", 3: "EUR", 4: "CHF", 5: "RUB", 6: "PLN", 7: "BRL", 8: "JPY",
  9: "NOK", 10: "IDR", 11: "MYR", 12: "PHP", 13: "SGD", 14: "THB", 15: "VND", 16: "KRW",
  17: "TRY", 18: "UAH", 19: "MXN", 20: "CAD", 21: "AUD", 22: "NZD", 23: "CNY", 24: "INR",
  25: "CLP", 26: "PEN", 27: "COP", 28: "ZAR", 29: "HKD", 30: "TWD", 31: "SAR", 32: "AED",
  33: "SEK", 34: "ARS", 35: "ILS", 36: "BYN", 37: "KZT", 38: "KWD", 39: "QAR", 40: "CRC",
  41: "UYU", 42: "BGN", 43: "HRK", 44: "CZK", 45: "DKK", 46: "HUF", 47: "RON",
};

/*
Steam currencies priced in whole units only (¥150, never ¥149.99), by
currency id. From Steam's own currency table (g_rgCurrencyData, the
bWholeUnitsOnly flag), read live 2026-12-03: 5 RUB, 8 JPY, 10 IDR, 15 VND,
16 KRW, 18 UAH, 24 INR, 25 CLP, 27 COP, 30 TWD, 37 KZT, 40 CRC, 41 UYU (plus
two internal ids that aren't wallet currencies). RUB is left out, as
Steam's own IsCurrencyWholeUnits leaves it out (seen in a copy of Steam's
page script, not checked live): ruble prices keep their kopecks.
*/
export const WHOLE_UNIT_CURRENCY_IDS = new Set([8, 10, 15, 16, 18, 24, 25, 27, 30, 37, 40, 41]);

export function isWholeUnitCurrency(currencyId) {
  return WHOLE_UNIT_CURRENCY_IDS.has(Number(currencyId));
}

// Each listing's price text right before its "Buy" button, with any
// currency text around the number (LISTING_PRICE_PATTERN only takes the four
// symbols it was confirmed with). Only used to show a price from the page's
// data the way Steam writes it, never to decide the price itself.
const LISTING_PRICE_DISPLAY_PATTERN =
  /<span[^>]*>\s*(?:<!--[\s\S]*?-->)?\s*([^<>\d]{0,8}\d(?:[\d.,]|[ \u00a0\u202f](?=\d))*[^<>\d]{0,8}?)\s*<\/span>\s*<button[^>]*>\s*Buy\s*</gi;

/*
@description: A price from the page's data (minor units) written the way
Steam writes that currency: the currency text of a price shown on the page
for one of its listings (so it's this same currency), else the ISO code's
symbol from Intl (e.g. "A$1.55").
*/
function formatListingDataPrice(minorUnits, currencyCode, listingPrices, renderedHtml) {
  const known = new Set(listingPrices);
  for (const match of renderedHtml.matchAll(LISTING_PRICE_DISPLAY_PATTERN)) {
    const shown = buildPriceResult(match[1]);
    if (shown && known.has(shown.minorUnits)) return formatMinorUnitsLike(shown, minorUnits);
  }
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(minorUnits / 100);
  return formatted.replace(/[\u00a0\u202f]/g, " ");
}

/*
@description: The cheapest listing from the page's data (see the note on
parseListingSearchFromPageHtml): numbers and Steam's own currency id, so no
currency text has to be recognized (reported in a bug ticket: Quick Sell
found nothing in A$, whose listing prices LISTING_PRICE_PATTERN doesn't
take). With every listing on the page, the cheapest is the lowest of them
whatever the Market sort; otherwise only a page that runs cheapest-first
says it.
@returns {?Object} undefined when the data can't be used (missing, or a
currency not in STEAM_CURRENCY_CODES), so the caller reads the page text
instead; else {lowestSellOrder, listingsNotCheapestFirst}.
*/
function listingDataLowestSellOrder(data, renderedHtml) {
  if (!data) return undefined;
  if (data.totalCount === 0) return { lowestSellOrder: null, listingsNotCheapestFirst: false };
  if (data.listings.length === 0) return undefined;

  const currencyId = data.listings[0].currencyId;
  const currencyCode = STEAM_CURRENCY_CODES[currencyId];
  if (!currencyCode || data.listings.some((listing) => listing.currencyId !== currencyId)) return undefined;

  const prices = data.listings.map((listing) => listing.priceMinorUnits);
  let lowest = null;
  if (prices.length >= data.totalCount) lowest = Math.min(...prices);
  else if (prices.every((price, i) => i === 0 || price >= prices[i - 1])) lowest = prices[0];
  if (lowest === null) return { lowestSellOrder: null, listingsNotCheapestFirst: true };

  return {
    lowestSellOrder: { minorUnits: lowest, formatted: formatListingDataPrice(lowest, currencyCode, prices, renderedHtml), currencyId },
    listingsNotCheapestFirst: false,
  };
}

/*
@description: The order book out of a listing page's raw HTML - pure, so
it's testable without a fetch. Either side is null when the page has none.
The cheapest listing comes from the grouped layout's "for sale starting at"
line (the same whatever the sort), else the individual layout's first price
+ Buy button pairing, but only when the page's listings run cheapest-first
(see LISTING_PRICE_PATTERN). Otherwise lowestSellOrder is null and
listingsNotCheapestFirst says why, so a caller can use another source rather
than report "no listings".

In the individual layout, the page's own data (listingDataLowestSellOrder)
comes first when itemName is given: its numbers don't depend on the
currency's text, and it knows how many listings there are in all. The
grouped layout's line is read as text in any currency already.
@param {?string} itemName - the listing page's item name (its Market name),
to find its data on the page.
@throws on Steam's own "problem loading this content" page.
*/
export function parseListingOrderBookHtml(listingHtml, itemName = null) {
  const renderedHtml = withoutScriptsAndStyles(listingHtml);
  const text = listingPageText(renderedHtml);
  if (text.includes(LOAD_ERROR_TEXT)) throw new Error("Steam couldn't load this item's Market page right now, try again shortly");

  const buyOrderMatch = BUY_ORDER_TEXT_PATTERN.exec(text);
  const startingAtMatch = FOR_SALE_STARTING_AT_TEXT_PATTERN.exec(text);
  let lowestSellOrder;
  let listingsNotCheapestFirst = false;
  const data = itemName ? parseListingSearchFromPageHtml(listingHtml, itemName) : null;
  const fromData = startingAtMatch ? undefined : listingDataLowestSellOrder(data, renderedHtml);
  // The page's prices' currency, when its data says (either layout).
  const dataCurrencyId = data?.listings[0]?.currencyId;
  const currencyId = STEAM_CURRENCY_CODES[dataCurrencyId] ? dataCurrencyId : null;
  if (startingAtMatch) {
    lowestSellOrder = buildPriceResult(startingAtMatch[1]);
  } else if (fromData) {
    ({ lowestSellOrder, listingsNotCheapestFirst } = fromData);
  } else {
    const listingPrices = Array.from(renderedHtml.matchAll(LISTING_PRICE_PATTERN), (match) => buildPriceResult(match[1])).filter(Boolean);
    listingsNotCheapestFirst = listingPrices.some((price, i) => i > 0 && price.minorUnits < listingPrices[i - 1].minorUnits);
    lowestSellOrder = listingsNotCheapestFirst ? null : listingPrices[0] ?? null;
  }
  return {
    highestBuyOrder: buyOrderMatch ? buildPriceResult(buyOrderMatch[2]) : null,
    buyOrderCount: buyOrderMatch ? Number(buyOrderMatch[1].replace(/\D/g, "")) : null,
    lowestSellOrder,
    listingsNotCheapestFirst,
    ...(currencyId ? { currencyId } : {}),
  };
}

// The item name a /market/listings/{appid}/{name} URL is for, or null.
function itemNameFromListingUrl(listingUrl) {
  try {
    const match = /^\/market\/listings\/\d+\/([^/]+)/.exec(new URL(listingUrl).pathname);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

/*
@description: Fetches an item's Steam Market listing page and reads both
sides of its order book straight off the rendered text - see
BUY_ORDER_TEXT_PATTERN/LISTING_PRICE_PATTERN's own notes. A single
same-origin request from steamcommunity.com - no relay needed.
@throws only on a real HTTP/response failure - a genuinely empty order book
(no current buy orders and/or no current sell listings) is NOT an error, it
just resolves with a null field for that side.
@returns {Promise<{highestBuyOrder: ?{minorUnits, formatted}, buyOrderCount: ?number, lowestSellOrder: ?{minorUnits, formatted}, listingsNotCheapestFirst: boolean, currencyId?: number}>}
currencyId: the prices' Steam currency id, when the page's data says.
*/
export async function fetchListingOrderBook(listingUrl) {
  // Forced English regardless of the account's own display language -
  // BUY_ORDER_TEXT_PATTERN's "requests to buy... or lower" wording is
  // English-specific.
  const listingFetchUrl = listingUrl + (listingUrl.includes("?") ? "&" : "?") + "l=english";
  const listingResponse = await fetch(listingFetchUrl, { credentials: "include" });
  if (!listingResponse.ok) throw new Error(`Could not load the item's Steam Market page (HTTP ${listingResponse.status})`);
  return parseListingOrderBookHtml(await listingResponse.text(), itemNameFromListingUrl(listingUrl));
}
