import { test } from "node:test";
import assert from "node:assert/strict";
import { festivizedFilterToggle } from "../backpack.tf/classicUI/festivizedFilterToggle/content.js";
import { strangeFilterToggle } from "../backpack.tf/classicUI/strangeFilterToggle/content.js";

// Same hand-rolled fakes as tests/oldUiStrangeFilterToggle.test.js.

function fakeItem(attrs) {
  return { getAttribute: (name) => (name in attrs ? attrs[name] : null) };
}

function fakeListing(item) {
  let display = "";
  return {
    querySelector: (selector) => (selector === ".listing-item .item" ? item : null),
    style: {
      get display() {
        return display;
      },
      set display(v) {
        display = v;
      },
    },
  };
}

function fakeGenericEl() {
  const listeners = {};
  const children = [];
  return {
    id: "",
    className: "",
    textContent: "",
    style: {},
    children,
    appendChild(el) {
      children.push(el);
      return el;
    },
    addEventListener(eventName, cb) {
      listeners[eventName] = cb;
    },
    _click() {
      return listeners.click?.();
    },
  };
}

function fakeNav() {
  let controlsRow = null;
  return {
    insertAdjacentElement(position, el) {
      if (position === "afterend") controlsRow = el;
    },
    getControlsRow: () => controlsRow,
  };
}

function setupDom({ listings = [] } = {}) {
  const nav = fakeNav();
  global.document = {
    querySelectorAll: (selector) => (selector === "li.listing" ? listings : []),
    querySelector: () => null,
    getElementById: (id) => {
      if (id === "tf2te-oldui-classifieds-controls-row") return nav.getControlsRow();
      if (id === "ks-tier-nav") return nav;
      return null;
    },
    createElement: () => fakeGenericEl(),
  };
  return nav;
}

// Confirmed live 2026-12-15: a Festivized Rocket Launcher listing's own
// .item element carries data-festivized="1" (title "Festivized Rocket
// Launcher").
function festivizedItem(extra = {}) {
  return fakeItem({ "data-quality": "6", "data-q_name": "Unique", "data-festivized": "1", ...extra });
}

function plainItem() {
  return fakeItem({ "data-quality": "6", "data-q_name": "Unique" });
}

test('a listing whose item carries data-festivized="1" starts visible and hides on click', () => {
  const festivized = fakeListing(festivizedItem());
  const plain = fakeListing(plainItem());
  const nav = setupDom({ listings: [festivized, plain] });

  festivizedFilterToggle();
  const button = nav.getControlsRow().children[0];
  assert.equal(button.textContent, "Hide Festivized items");
  assert.equal(festivized.style.display, "");

  button._click();
  assert.equal(button.textContent, "Show Festivized items");
  assert.equal(festivized.style.display, "none");
  assert.equal(plain.style.display, "");

  button._click();
  assert.equal(button.textContent, "Hide Festivized items");
  assert.equal(festivized.style.display, "");
});

test("no Festivized listing on the page: no button at all", () => {
  const nav = setupDom({ listings: [fakeListing(plainItem()), fakeListing(fakeItem({ "data-festivized": "0" }))] });

  festivizedFilterToggle();

  assert.equal(nav.getControlsRow(), null);
});

test("a second call never inserts a duplicate button", () => {
  const nav = setupDom({ listings: [fakeListing(festivizedItem())] });
  global.document.querySelector = (selector) =>
    selector === ".tf2te-oldui-festivized-filter-toggle" ? { textContent: "Hide Festivized items" } : null;

  festivizedFilterToggle();

  assert.equal(nav.getControlsRow(), null);
});

test("lands after the Strange toggle, and showing Festivized again keeps a listing the Strange toggle still hides", () => {
  const listing = fakeListing(festivizedItem({ "data-quality": "5", "data-quality_elevated": "11", "data-qe_name": "Strange" }));
  const nav = setupDom({ listings: [listing] });

  strangeFilterToggle();
  festivizedFilterToggle();
  const [strangeButton, festivizedButton] = nav.getControlsRow().children;
  assert.equal(strangeButton.textContent, "Hide Strange items");
  assert.equal(festivizedButton.textContent, "Hide Festivized items");

  strangeButton._click();
  festivizedButton._click();
  festivizedButton._click(); // Festivized shown again, Strange still hidden
  assert.equal(listing.style.display, "none");

  strangeButton._click();
  assert.equal(listing.style.display, "");
});
