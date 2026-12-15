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

const { addSteamMarketButton } = await import("../backpack.tf/classicUI/addSteamMarketButton/content.js");
const { addStnButton } = await import("../backpack.tf/classicUI/addStnButton/content.js");
const { __resetSchemaCacheForTests } = await import("../utils/tf2Schema.js");

// Same hand-rolled fake DOM as tests/addStnButtonOldUI.test.js, plus what the
// key hint (removeAttribute, an SVG icon) needs.

function parseCompound(selector) {
  const attrSubMatch = /\[([\w-]+)\*="([^"]*)"\]/.exec(selector);
  const rest = selector.replace(/\[[^\]]*\]/g, "");
  const idMatch = /#([\w-]+)/.exec(rest);
  const classes = [...rest.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  const tagMatch = /^[a-zA-Z][\w-]*/.exec(rest);
  return {
    tag: tagMatch ? tagMatch[0].toLowerCase() : null,
    id: idMatch ? idMatch[1] : null,
    classes,
    attrSub: attrSubMatch ? { name: attrSubMatch[1], value: attrSubMatch[2] } : null,
  };
}

function matchesCompound(el, parsed) {
  if (!el || el.nodeType !== 1) return false;
  if (parsed.tag && el.tagName.toLowerCase() !== parsed.tag) return false;
  if (parsed.id && el.getAttribute("id") !== parsed.id) return false;
  if (!parsed.classes.every((c) => el.classList.contains(c))) return false;
  if (parsed.attrSub) {
    const v = el.getAttribute(parsed.attrSub.name);
    if (!v || !v.includes(parsed.attrSub.value)) return false;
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
    this.isConnected = true;
    this.style = {};
    const classSet = new Set();
    this.classList = {
      contains: (c) => classSet.has(c),
      add: (...cs) => cs.forEach((c) => classSet.add(c)),
    };
  }
  get textContent() {
    if (this.children.length > 0) return this.children.map((c) => c.textContent || "").join("");
    return this._textContent || "";
  }
  set textContent(v) {
    this._textContent = v;
  }
  get className() {
    return this._attrs.class || "";
  }
  set className(v) {
    this._attrs.class = v;
    (v || "").split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
  }
  removeAttribute(name) {
    delete this._attrs[name];
  }
  addEventListener() {}
  getAttribute(name) {
    return name in this._attrs ? this._attrs[name] : null;
  }
  setAttribute(name, value) {
    this._attrs[name] = value;
    if (name === "class") (value || "").split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
  }
  appendChild(child) {
    this.children.push(child);
    child.parentElement = this;
    return child;
  }
  insertAdjacentElement(position, el) {
    if (position !== "afterend") throw new Error(`unsupported position: ${position}`);
    if (!this.parentElement) throw new Error("insertAdjacentElement: no parentElement");
    const siblings = this.parentElement.children;
    const idx = siblings.indexOf(this);
    siblings.splice(idx + 1, 0, el);
    el.parentElement = this.parentElement;
    return el;
  }
  insertBefore(newNode, referenceNode) {
    const idx = this.children.indexOf(referenceNode);
    this.children.splice(idx === -1 ? this.children.length : idx, 0, newNode);
    newNode.parentElement = this;
    return newNode;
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
  global.window = { location: { href: "https://backpack.tf/classifieds" } };
  global.Node = { ELEMENT_NODE: 1 };
  global.MutationObserver = FakeMutationObserver;
  FakeMutationObserver.instances = [];
}

// Same confirmed-live popover shape as tests/addStnButtonOldUI.test.js.
function buildPopover({ itemName, quality = 6, killstreakTier = 0, details = [], title = null, extraParams = {} }) {
  const content = new FakeElement("div");
  content.className = "popover-content";
  // The title is a sibling of .popover-content under the outer .popover.
  let popover = null;
  if (title) {
    popover = new FakeElement("div");
    popover.className = "popover";
    const heading = new FakeElement("h3");
    heading.className = "popover-title";
    heading.textContent = title;
    popover.appendChild(heading);
    popover.appendChild(content);
  }
  details.forEach((text) => {
    const dd = new FakeElement("dd");
    dd.textContent = text;
    content.appendChild(dd);
  });

  const anchor = new FakeElement("a");
  const params = new URLSearchParams({ item: itemName, quality: String(quality), tradable: "1", craftable: "1", australium: "-1", killstreak_tier: String(killstreakTier), ...extraParams });
  anchor.setAttribute("href", `/classifieds?${params.toString()}`);
  const searchLinks = new FakeElement("dd");
  searchLinks.setAttribute("id", "popover-search-links");
  searchLinks.appendChild(anchor);
  content.appendChild(searchLinks);

  const additionalLinks = new FakeElement("dd");
  additionalLinks.setAttribute("id", "popover-additional-links");
  const statsButton = new FakeElement("a");
  statsButton.className = "btn btn-default btn-xs";
  additionalLinks.appendChild(statsButton);
  content.appendChild(additionalLinks);

  return { content, additionalLinks, popover };
}

function getSteamMarketButton(root) {
  return root.querySelector(".tf2te-steam-market-button");
}

const LISTING = "https://steamcommunity.com/market/listings/440/";

test("a plain Unique gets its own row under the stntrading.eu row, with the schema's 'The' in the market name", async () => {
  installGlobals();
  const { content } = buildPopover({ itemName: "All-Father" });
  global.document = makeDocument([content]);

  addStnButton();
  await flush();
  addSteamMarketButton();
  await flush();

  const button = getSteamMarketButton(content);
  assert.ok(button);
  assert.equal(button.getAttribute("href"), `${LISTING}The%20All-Father`);
  assert.ok(button.className.includes("btn btn-default btn-xs"));
  const row = content.querySelector(".tf2te-link-buttons-row-tertiary");
  assert.equal(row.children[0], button);
  // The tertiary row comes right after the secondary (stntrading.eu) one.
  const secondary = content.querySelector(".tf2te-link-buttons-row-secondary");
  assert.equal(content.children.indexOf(row), content.children.indexOf(secondary) + 1);
});

test("a name with a quality word in front never gets a 'The'", async () => {
  installGlobals();
  const { content } = buildPopover({ itemName: "All-Father", quality: 11 });
  global.document = makeDocument([content]);

  addSteamMarketButton();
  await flush();

  assert.equal(getSteamMarketButton(content)?.getAttribute("href"), `${LISTING}Strange%20All-Father`);
});

test("narrows the listing by the killstreaker and sheen, unless the setting is off", async () => {
  for (const [filter, expected] of [
    [undefined, `${LISTING}Strange%20Professional%20Killstreak%20Rocket%20Launcher?appid=440&q=Fire+Horns%2CAgonizing+Emerald`],
    [false, `${LISTING}Strange%20Professional%20Killstreak%20Rocket%20Launcher`],
  ]) {
    installGlobals({ sheenKillstreakerFilter: filter });
    const { content } = buildPopover({
      itemName: "Rocket Launcher",
      quality: 11,
      killstreakTier: 3,
      details: ["Sheen: Agonizing Emerald", "Killstreaker: Fire Horns"],
    });
    global.document = makeDocument([content]);

    addSteamMarketButton();
    await flush();

    assert.equal(getSteamMarketButton(content)?.getAttribute("href"), expected);
  }
});

test("with no schema (no Steam API key), a plain Unique gets the key hint; a Strange still gets its link", async () => {
  installGlobals({ schema: null });
  const unique = buildPopover({ itemName: "All-Father" });
  global.document = makeDocument([unique.content]);

  addSteamMarketButton();
  await flush();

  const hint = getSteamMarketButton(unique.content);
  assert.ok(hint);
  assert.equal(hint.getAttribute("href"), null);
  assert.equal(hint.dataset.tf2teNeedsKey, "1");

  installGlobals({ schema: null });
  const strange = buildPopover({ itemName: "All-Father", quality: 11 });
  global.document = makeDocument([strange.content]);

  addSteamMarketButton();
  await flush();

  assert.equal(getSteamMarketButton(strange.content)?.getAttribute("href"), `${LISTING}Strange%20All-Father`);
});

// Confirmed live (2026-12-15): the popover's title says "The Team Captain"
// while its classifieds link says "Team Captain"; no key needed then.
test("with no schema, the popover's title still gives a plain Unique its 'The'", async () => {
  installGlobals({ schema: null });
  const { content, popover } = buildPopover({ itemName: "Team Captain", title: "The Team Captain" });
  global.document = makeDocument([popover]);

  addSteamMarketButton();
  await flush();

  const button = getSteamMarketButton(content);
  assert.equal(button?.getAttribute("href"), `${LISTING}The%20Team%20Captain`);
  assert.equal(button.dataset.tf2teNeedsKey, undefined);
});

// Seen live (2026-12-15): Strange Jellyfish Field Lil' Bitey opened the plain
// "Unusual Lil' Bitey" listing; its classifieds link says elevated=11.
test("REGRESSION: a Strange Unusual opens the 'Strange Unusual' listing, filtered by its effect", async () => {
  installGlobals();
  const { content } = buildPopover({
    itemName: "Lil' Bitey",
    quality: 5,
    details: ["Effect: Jellyfish Field"],
    extraParams: { particle: "281", elevated: "11" },
  });
  global.document = makeDocument([content]);

  addSteamMarketButton();
  await flush();

  assert.equal(getSteamMarketButton(content)?.getAttribute("href"), `${LISTING}Strange%20Unusual%20Lil'%20Bitey?appid=440&q=Jellyfish+Field`);
});

test("running twice for the same popover doesn't add a second button", async () => {
  installGlobals();
  const { content } = buildPopover({ itemName: "All-Father" });
  global.document = makeDocument([content]);

  addSteamMarketButton();
  addSteamMarketButton();
  await flush();

  assert.equal(content.querySelectorAll(".tf2te-steam-market-button").length, 1);
});
