import { test } from "node:test";
import assert from "node:assert/strict";

// The schema cache and the sheen/killstreaker setting both come from
// chrome.storage.local; each test sets what it needs in `storage`.
const storage = {};
function schemaWith(itemNameToDefindex) {
  return { itemNameToDefindex, defindexToItemName: {}, effectNameToId: {}, fetchedAt: Date.now(), schemaShapeVersion: 4 };
}
globalThis.chrome = {
  storage: {
    local: {
      async get(keys) {
        const wanted = Array.isArray(keys) ? keys : keys ? [keys] : Object.keys(storage);
        return Object.fromEntries(wanted.filter((k) => k in storage).map((k) => [k, storage[k]]));
      },
      async set() {},
    },
    onChanged: { addListener() {} },
  },
  runtime: {
    getURL: (path) => path,
    async sendMessage() {
      throw new Error("no network in these tests");
    },
  },
};
globalThis.fetch = async () => ({ json: async () => [] });

const { addSteamMarketButton } = await import("../backpack.tf/nextUI/addSteamMarketButton/content.js");
const { __resetSchemaCacheForTests } = await import("../utils/tf2Schema.js");

// Same hand-rolled fake DOM as tests/addStnButtonNextUI.test.js, plus what
// the key hint (removeAttribute, an SVG icon) and a row swap (replaceWith)
// need.

function parseCompound(selector) {
  const attrSubMatch = /\[([\w-]+)\*="([^"]*)"\]/.exec(selector);
  const attrPrefixMatch = /\[([\w-]+)\^="([^"]*)"\]/.exec(selector);
  const rest = selector.replace(/\[[^\]]*\]/g, "");
  const classes = [...rest.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  const tagMatch = /^[a-zA-Z][\w-]*/.exec(rest);
  return {
    tag: tagMatch ? tagMatch[0].toLowerCase() : null,
    classes,
    attrSub: attrSubMatch ? { name: attrSubMatch[1], value: attrSubMatch[2] } : null,
    attrPrefix: attrPrefixMatch ? { name: attrPrefixMatch[1], value: attrPrefixMatch[2] } : null,
  };
}

function matchesCompound(el, parsed) {
  if (!el || el.nodeType !== 1) return false;
  if (parsed.tag && el.tagName.toLowerCase() !== parsed.tag) return false;
  if (!parsed.classes.every((c) => el.classList.contains(c))) return false;
  if (parsed.attrSub) {
    const v = el.getAttribute(parsed.attrSub.name);
    if (!v || !v.includes(parsed.attrSub.value)) return false;
  }
  if (parsed.attrPrefix) {
    const v = el.getAttribute(parsed.attrPrefix.name);
    if (!v || !v.startsWith(parsed.attrPrefix.value)) return false;
  }
  return true;
}

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.nodeType = 1; // Node.ELEMENT_NODE
    this.parentElement = null;
    this.children = [];
    this._attrs = {};
    this.dataset = {};
    this._textContent = "";
    this._className = "";
    this.style = {};
    const classSet = new Set();
    this.classList = {
      contains: (c) => classSet.has(c),
      add: (...cs) => cs.forEach((c) => classSet.add(c)),
    };
  }
  get textContent() {
    if (this.children.length > 0) return this.children.map((c) => c.textContent || "").join("");
    return this._textContent;
  }
  set textContent(v) {
    this._textContent = v;
  }
  get className() {
    return this._className;
  }
  set className(v) {
    this._className = v;
    (v || "").split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
  }
  get href() {
    return this._attrs.href || "";
  }
  set href(v) {
    this._attrs.href = v;
  }
  getAttribute(name) {
    return name in this._attrs ? this._attrs[name] : null;
  }
  setAttribute(name, value) {
    this._attrs[name] = value;
  }
  getAttributeNames() {
    return Object.keys(this._attrs);
  }
  removeAttribute(name) {
    delete this._attrs[name];
  }
  addEventListener() {}
  get firstChild() {
    return this.children[0] || null;
  }
  replaceWith(el) {
    const siblings = this.parentElement.children;
    siblings[siblings.indexOf(this)] = el;
    el.parentElement = this.parentElement;
  }
  appendChild(child) {
    this.children.push(child);
    child.parentElement = this;
    return child;
  }
  insertAdjacentElement(position, el) {
    if (!this.parentElement) throw new Error("insertAdjacentElement: no parentElement");
    const siblings = this.parentElement.children;
    const idx = siblings.indexOf(this);
    if (position === "afterend") {
      siblings.splice(idx + 1, 0, el);
    } else if (position === "beforebegin") {
      siblings.splice(idx, 0, el);
    } else {
      throw new Error(`unsupported position: ${position}`);
    }
    el.parentElement = this.parentElement;
    return el;
  }
  matches(selector) {
    return matchesCompound(this, parseCompound(selector));
  }
  closest(selector) {
    const parsed = parseCompound(selector);
    let el = this;
    while (el) {
      if (matchesCompound(el, parsed)) return el;
      el = el.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const parsed = parseCompound(selector);
    const out = [];
    const walk = (el) => {
      for (const child of el.children) {
        if (matchesCompound(child, parsed)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function makeDocument(rootChildren = []) {
  const body = new FakeElement("body");
  for (const c of rootChildren) body.appendChild(c);
  return {
    body,
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag),
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    querySelector: (selector) => body.querySelector(selector),
  };
}

class FakeMutationObserver {
  constructor(cb) {
    this.cb = cb;
    FakeMutationObserver.instances.push(this);
  }
  observe(target, opts) {
    this.target = target;
    this.opts = opts;
  }
  disconnect() {}
}
FakeMutationObserver.instances = [];

const realSetTimeout = setTimeout;
async function flush(ticks = 8) {
  for (let i = 0; i < ticks; i++) await new Promise((resolve) => realSetTimeout(resolve, 0));
}

function installGlobals({ schema = schemaWith({ "The All-Father": 647, "Rocket Launcher": 18 }), sheenKillstreakerFilter } = {}) {
  for (const k of Object.keys(storage)) delete storage[k];
  if (schema) storage.tf2SchemaCache = schema;
  if (sheenKillstreakerFilter !== undefined) storage.sheenKillstreakerFilterEnabled = sheenKillstreakerFilter;
  __resetSchemaCacheForTests();
  global.window = { location: { href: "https://next.backpack.tf/classifieds" } };
  global.Node = { ELEMENT_NODE: 1 };
  global.MutationObserver = FakeMutationObserver;
  FakeMutationObserver.instances = [];
}

function getSteamMarketButton() {
  return document.querySelector(".tf2te-steam-market-button");
}

function buildSpecialAttributeRow(name) {
  const row = new FakeElement("div");
  row.classList.add("special-attribute");
  const nameDiv = new FakeElement("div");
  nameDiv.classList.add("special-attribute__name");
  nameDiv.textContent = `\n    ${name}\n  `;
  row.appendChild(nameDiv);
  return row;
}

// A tooltip with the native link row, then (optionally) the
// stntrading.eu/marketplace.tf/mannco.store row ours goes under.
function buildTooltip({ itemName, qualityId, attributes = [], withMarketplace = true, extraParams = "" }) {
  const popper = new FakeElement("div");
  popper.classList.add("tippy-popper");
  attributes.forEach((name) => popper.appendChild(buildSpecialAttributeRow(name)));

  const anchor = new FakeElement("a");
  anchor.setAttribute("href", `/classifieds?itemName=${encodeURIComponent(itemName)}&quality=${qualityId}${extraParams}`);
  anchor.className = "btn btn-outline-brand btn-item-tooltip";
  anchor.setAttribute("data-v-b49f43c8", "");
  const nativeRow = new FakeElement("div");
  nativeRow.className = "item-tooltip__content__links";
  nativeRow.appendChild(anchor);
  popper.appendChild(nativeRow);

  let marketplaceRow = null;
  if (withMarketplace) {
    const button = new FakeElement("a");
    button.className = "btn btn-outline-brand btn-item-tooltip tf2te-marketplace-tf-button";
    marketplaceRow = new FakeElement("div");
    marketplaceRow.className = "item-tooltip__content__links mb-1";
    marketplaceRow.appendChild(button);
    popper.appendChild(marketplaceRow);
  }
  return { popper, anchor, marketplaceRow };
}

const LISTING = "https://steamcommunity.com/market/listings/440/";

// Confirmed live: the tooltip and its Classifieds link say "All-Father",
// backpack.tf's own heading says "The All-Father", and Steam's market name
// keeps the "The" for a plain Unique.
test("a plain Unique gets its own row right under marketplace.tf's, with the schema's 'The' in the market name", async () => {
  installGlobals();
  const { popper, marketplaceRow } = buildTooltip({ itemName: "All-Father", qualityId: 6 });
  global.document = makeDocument([popper]);

  addSteamMarketButton();
  await flush();

  const button = getSteamMarketButton();
  assert.ok(button);
  assert.equal(button.textContent, "Steam Market");
  assert.equal(button.href, `${LISTING}The%20All-Father`);
  // Its own row, right after the marketplace.tf row, styled like the
  // Classifieds button (its classes and scoped-style attribute).
  const row = button.parentElement;
  assert.notEqual(row, marketplaceRow);
  assert.equal(popper.children[popper.children.indexOf(marketplaceRow) + 1], row);
  assert.ok(row.classList.contains("item-tooltip__content__links"));
  assert.ok(button.classList.contains("btn-item-tooltip"));
  assert.equal(button.getAttribute("data-v-b49f43c8"), "");
  assert.equal(button.target, "_blank");
});

test("a name with a quality word in front never gets a 'The'", async () => {
  installGlobals();
  const { popper } = buildTooltip({ itemName: "All-Father", qualityId: 11 });
  global.document = makeDocument([popper]);

  addSteamMarketButton();
  await flush();

  assert.equal(getSteamMarketButton()?.href, `${LISTING}Strange%20All-Father`);
});

// Confirmed live: a Strange Unusual's Classifieds link adds
// elevatedQuality=11, and backpack.tf's own SCM link for it is
// ".../Strange Unusual Lil' Bitey"; we used to open "Unusual Lil' Bitey".
test("REGRESSION: a Strange Unusual (elevatedQuality=11) opens the Strange Unusual listing", async () => {
  installGlobals();
  const { popper } = buildTooltip({ itemName: "Lil' Bitey", qualityId: 5, extraParams: "&elevatedQuality=11" });
  global.document = makeDocument([popper]);

  addSteamMarketButton();
  await flush();

  assert.ok(getSteamMarketButton()?.href.startsWith(`${LISTING}Strange%20Unusual%20Lil'%20Bitey`), getSteamMarketButton()?.href);
});

test("narrows the listing by the killstreaker and sheen, unless the setting is off", async () => {
  for (const [filter, expected] of [
    [undefined, `${LISTING}Strange%20Professional%20Killstreak%20Rocket%20Launcher?appid=440&q=Fire+Horns%2CAgonizing+Emerald`],
    [false, `${LISTING}Strange%20Professional%20Killstreak%20Rocket%20Launcher`],
  ]) {
    installGlobals({ sheenKillstreakerFilter: filter });
    const { popper } = buildTooltip({ itemName: "Rocket Launcher", qualityId: 11, attributes: ["Agonizing Emerald", "Fire Horns"] });
    global.document = makeDocument([popper]);

    addSteamMarketButton();
    await flush();

    assert.equal(getSteamMarketButton()?.href, expected);
  }
});

test("with no schema (no Steam API key), a plain Unique gets the key hint; a Strange still gets its link", async () => {
  installGlobals({ schema: null });
  const unique = buildTooltip({ itemName: "All-Father", qualityId: 6 });
  global.document = makeDocument([unique.popper]);

  addSteamMarketButton();
  await flush();

  const hint = getSteamMarketButton();
  assert.ok(hint);
  assert.equal(hint.getAttribute("href"), null);
  assert.equal(hint.dataset.tf2teNeedsKey, "1");
  assert.match(hint.title, /Steam Web API key/);

  installGlobals({ schema: null });
  const strange = buildTooltip({ itemName: "All-Father", qualityId: 11 });
  global.document = makeDocument([strange.popper]);

  addSteamMarketButton();
  await flush();

  assert.equal(getSteamMarketButton()?.href, `${LISTING}Strange%20All-Father`);
});

test("waits for marketplace.tf's row, then inserts once it appears", async () => {
  installGlobals();
  const { popper } = buildTooltip({ itemName: "All-Father", qualityId: 6, withMarketplace: false });
  global.document = makeDocument([popper]);

  addSteamMarketButton();
  await flush();
  assert.equal(getSteamMarketButton(), null);

  const button = new FakeElement("a");
  button.className = "btn btn-outline-brand btn-item-tooltip tf2te-marketplace-tf-button";
  const marketplaceRow = new FakeElement("div");
  marketplaceRow.className = "item-tooltip__content__links mb-1";
  marketplaceRow.appendChild(button);
  popper.appendChild(marketplaceRow);
  FakeMutationObserver.instances[0].cb([{ addedNodes: [marketplaceRow] }]);
  await flush();

  assert.equal(getSteamMarketButton()?.href, `${LISTING}The%20All-Father`);
});

test("hovering the same item again doesn't add a second row", async () => {
  installGlobals();
  const { popper, anchor } = buildTooltip({ itemName: "All-Father", qualityId: 6 });
  global.document = makeDocument([popper]);

  addSteamMarketButton();
  await flush();
  FakeMutationObserver.instances[0].cb([{ addedNodes: [anchor] }]);
  await flush();

  assert.equal(document.querySelectorAll(".tf2te-steam-market-button").length, 1);
});
