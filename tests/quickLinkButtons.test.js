import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createButtonLink,
  createDisabledButtonLink,
  createPostsTfButton,
  buildButtonRow,
} from "../steamcommunity.com/shared/quickLinkButtons.js";
import { buildItemIdentity, ITEM_KINDS } from "../utils/tf2StatsLinks/itemIdentity.js";
import { linksFor } from "../utils/tf2StatsLinks/linkCatalogue.js";
import { EFFECT_UNKNOWN_HINT_TITLE, POSTS_TF_KEY_HINT_TITLE } from "../utils/linkButtonStates.js";

// This module is already exercised end-to-end via
// tests/itemQuickLinks.test.js/tests/marketListingLinks.test.js/
// tests/marketListingModal.test.js (its 3 real callers), but a couple of its
// own branches (createButtonLink's hover feedback) aren't reachable through
// any of those callers' own test scenarios - covered directly here instead.
// The mannco.store link moved to the link catalogue (tests/linkCatalogue.test.js).

class FakeElement {
  constructor(tag) {
    this.tagName = tag;
    this.style = {};
    this._textContent = "";
    this.children = [];
    this._listeners = {};
    this.dataset = {};
    this.attributes = {};
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attributes[name];
    if (name === "title") delete this.title;
  }
  querySelector() {
    return null;
  }
  get textContent() {
    return this._textContent;
  }
  set textContent(v) {
    this._textContent = v;
  }
  addEventListener(type, cb) {
    (this._listeners[type] ||= []).push(cb);
  }
  dispatchEvent(evt) {
    return Promise.all((this._listeners[evt.type] || []).map((cb) => cb(evt)));
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
}

test.beforeEach(() => {
  global.document = { createElement: (tag) => new FakeElement(tag), createElementNS: (_ns, tag) => new FakeElement(tag) };
});

test("createButtonLink returns null for a falsy href instead of building an empty link", () => {
  assert.equal(createButtonLink("gladiator.tf", null), null);
  assert.equal(createButtonLink("gladiator.tf", ""), null);
});

test("createButtonLink builds a styled <a> with the given label/href", () => {
  const link = createButtonLink("gladiator.tf", "https://gladiator.tf/sales?item=Rocket+Launcher");
  assert.equal(link.tagName, "a");
  assert.equal(link.textContent, "gladiator.tf");
  assert.equal(link.href, "https://gladiator.tf/sales?item=Rocket+Launcher");
  assert.equal(link.target, "_blank");
  assert.equal(link.style.display, "inline-flex");
});

// Used for pricedb.io's own rate-limited state (a real, confirmed-live 429)
// across all 3 steamcommunity.com callers - see utils/pricedb.js's own
// searchPricedbSkuStatus note.
test("createDisabledButtonLink builds a non-clickable, dimmed <span> - never a dead <a> with no href", () => {
  const placeholder = createDisabledButtonLink("pricedb.io (rate limited)");
  assert.equal(placeholder.tagName, "span");
  assert.equal(placeholder.textContent, "pricedb.io (rate limited)");
  assert.equal(placeholder.href, undefined);
  assert.equal(placeholder.style.opacity, "0.55");
  assert.equal(placeholder.style.cursor, "default");
});

test("createButtonLink brightens on hover and reverts on unhover", async () => {
  const link = createButtonLink("gladiator.tf", "https://gladiator.tf/sales");

  await link.dispatchEvent({ type: "mouseenter" });
  assert.equal(link.style.filter, "brightness(1.15)");

  await link.dispatchEvent({ type: "mouseleave" });
  assert.equal(link.style.filter, "none");
});

test("buildButtonRow appends every given button and applies marginTop only when given", () => {
  const a = createButtonLink("a", "https://a");
  const b = createButtonLink("b", "https://b");

  const row = buildButtonRow([a, b]);
  assert.deepEqual(row.children, [a, b]);
  assert.equal(row.style.marginTop, undefined);

  const rowWithMargin = buildButtonRow([a], "8px");
  assert.equal(rowWithMargin.style.marginTop, "8px");
});

// posts.tf's button from the link catalogue's links: the link, the key hint
// (only when asked for), or nothing.
const teamCaptain = buildItemIdentity("Unusual Team Captain", null);

test("createPostsTfButton: a link, marked when it searches every Unusual effect", () => {
  const known = createPostsTfButton(linksFor({ ...teamCaptain, defindex: 378, effectNumber: 13 }), { showKeyHint: true });
  assert.ok(known.href.startsWith("https://posts.tf/posts/search/results?q="));
  assert.equal(known.title, undefined);

  const unknown = createPostsTfButton(linksFor({ ...teamCaptain, defindex: 378 }), { showKeyHint: true });
  assert.ok(unknown.href.startsWith("https://posts.tf/"));
  assert.equal(unknown.title, EFFECT_UNKNOWN_HINT_TITLE);
});

test("createPostsTfButton: without the defindex, the key hint only when the caller asks for it", () => {
  const hint = createPostsTfButton(linksFor(teamCaptain), { showKeyHint: true });
  assert.equal(hint.tagName, "span");
  assert.equal(hint.title, POSTS_TF_KEY_HINT_TITLE);
  assert.equal(createPostsTfButton(linksFor(teamCaptain), { showKeyHint: false }), null);
});

test("createPostsTfButton: nothing for an item posts.tf doesn't cover, even when a hint is wanted", () => {
  assert.equal(createPostsTfButton(linksFor({ ...teamCaptain, kind: ITEM_KINDS.UNUSUALIFIER }), { showKeyHint: true }), null);
});
