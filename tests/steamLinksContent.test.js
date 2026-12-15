import { test } from "node:test";
import assert from "node:assert/strict";
import { steamLinks, isExcludedProfileSubpath } from "../steamcommunity.com/steamLinks/content.js";

// Fakes chrome.runtime.getURL to resolve to the real on-disk utils/repTfInfo.js
// (relative to this file, matching the real steamcommunity.com/steamLinks
// layout - same pattern tests/background.test.js established) so
// showRepCheckStatus's own dynamic import loads the actual production module,
// with only its own chrome.runtime.sendMessage FETCH_JSON relay faked (same
// fixture shape as tests/repTfInfo.test.js) - repTfInfo.js's own internals
// already have dedicated tests.
function fakeGetURL(path) {
  return new URL(`../${path}`, import.meta.url).href;
}

function createFakeElement(tag) {
  const classes = new Set();
  const listeners = {};
  return {
    tagName: tag,
    style: {},
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    addEventListener(type, cb) {
      (listeners[type] ||= []).push(cb);
    },
    click() {
      (listeners.click || []).forEach((cb) => cb({ type: "click" }));
    },
    focusCalls: 0,
    focus() {
      this.focusCalls++;
    },
    removeChild(el) {
      this.children = this.children.filter((c) => c !== el);
      return el;
    },
    _textContent: "",
    get textContent() {
      return this._textContent;
    },
    set textContent(v) {
      this._textContent = v;
    },
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      contains: (name) => classes.has(name),
      _set: classes,
    },
    // className sets the class list, like a real element.
    set className(value) {
      classes.clear();
      String(value).split(/\s+/).filter(Boolean).forEach((n) => classes.add(n));
    },
    get className() {
      return [...classes].join(" ");
    },
    children: [],
    appendChild(el) {
      this.children.push(el);
      return el;
    },
  };
}

function installGlobals({ hostHtml = "", locationButtons = undefined, pathname = "/id/someuser", storage = {} } = {}) {
  const buttonsEl = locationButtons === undefined ? createFakeElement("div") : locationButtons;

  globalThis.document = {
    getElementsByClassName: (className) => {
      if (className === "profile_header_actions") return buttonsEl ? [buttonsEl] : [];
      if (className === "responsive_page_template_content") return hostHtml ? [{ innerHTML: hostHtml }] : [];
      return [];
    },
    createElement: (tag) => createFakeElement(tag),
  };
  globalThis.window = { location: { href: `https://steamcommunity.com${pathname}` } };

  let sendMessageImpl = async () => ({ ok: true, data: { success: true } });
  const storageStore = { ...storage };
  globalThis.chrome = {
    runtime: {
      getURL: fakeGetURL,
      sendMessage: (msg) => sendMessageImpl(msg),
    },
    // Backs utils/repTfInfo.js's own failure-backoff tracking (see
    // utils/failureBackoff.js) - these tests don't exercise backoff
    // behavior directly, just need a working store so it doesn't throw.
    storage: {
      local: {
        async get(keys) {
          const result = {};
          for (const k of keys) if (k in storageStore) result[k] = storageStore[k];
          return result;
        },
        async set(obj) {
          Object.assign(storageStore, obj);
        },
      },
    },
  };

  return {
    buttonsEl,
    setSendMessageImpl: (fn) => {
      sendMessageImpl = fn;
    },
  };
}

const VALID_HOST_HTML = 'g_rgProfileData = {"steamid":"76561198000000000","personaname":"Someone"};';

async function flush() {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

// --- isExcludedProfileSubpath -----------------------------------------

test("isExcludedProfileSubpath matches a whole path segment, e.g. /id/x/inventory", () => {
  assert.equal(isExcludedProfileSubpath("/id/someuser/inventory"), true);
  assert.equal(isExcludedProfileSubpath("/profiles/123/tradeoffers"), true);
});

test("isExcludedProfileSubpath returns false for a plain profile root path", () => {
  assert.equal(isExcludedProfileSubpath("/id/someuser"), false);
  assert.equal(isExcludedProfileSubpath("/profiles/76561198000000000"), false);
});

test("isExcludedProfileSubpath does not mistake a vanity name merely containing an excluded word for the actual subpage", () => {
  // "/id/homerun_bot" - "homerun_bot" is a whole segment, not literally "home".
  assert.equal(isExcludedProfileSubpath("/id/homerun_bot"), false);
});

// Every path segment used to be checked, the vanity name included, so a
// profile whose vanity URL is exactly an excluded word ("/id/home",
// "/id/games/") got no links at all.
test("REGRESSION: isExcludedProfileSubpath never treats the vanity name itself as the excluded subpage", () => {
  assert.equal(isExcludedProfileSubpath("/id/home"), false);
  assert.equal(isExcludedProfileSubpath("/id/games/"), false);
  assert.equal(isExcludedProfileSubpath("/id/games/inventory"), true);
  assert.equal(isExcludedProfileSubpath("/id/home/home"), true);
});

// --- steamLinks() --------------------------------------------------------

test("steamLinks does nothing on an excluded profile subpath", () => {
  const { buttonsEl } = installGlobals({ hostHtml: VALID_HOST_HTML, pathname: "/id/someuser/inventory" });

  steamLinks();

  assert.equal(buttonsEl.children.length, 0);
});

test("steamLinks does nothing when .profile_header_actions isn't found on the page", () => {
  installGlobals({ hostHtml: VALID_HOST_HTML, locationButtons: null });

  // Should not throw even though there's nowhere to insert into.
  assert.doesNotThrow(() => steamLinks());
});

test("steamLinks does not insert dead links when the steamid64 can't be extracted from the page", () => {
  const { buttonsEl } = installGlobals({ hostHtml: "" }); // no steamid/personaname markers

  steamLinks();

  assert.equal(buttonsEl.children.length, 0);
});

test("steamLinks adds the links as one row of their own, then the ban check, and nothing else", () => {
  const { buttonsEl } = installGlobals({ hostHtml: VALID_HOST_HTML });

  steamLinks();

  // The link row + the rep.tf banner (neutral until rep.tf answers).
  assert.equal(buttonsEl.children.length, 2);
  const [row, banner] = buttonsEl.children;
  assert.equal(row.className, "tf2te-profile-links");
  // Its own full-width line under Steam's buttons, however the header lays them out.
  assert.match(row.style.cssText, /flex-basis: 100%/);
  assert.match(row.style.cssText, /width: 100%/);
  assert.equal(row.children.length, 5);
  assert.equal(banner.children[0].textContent, "Checking bans…");
});

test("steamLinks run again on the same page adds nothing more", () => {
  const { buttonsEl } = installGlobals({ hostHtml: VALID_HOST_HTML });

  steamLinks();
  steamLinks();

  assert.equal(buttonsEl.children.length, 2);
});

test("the trade offer page's own copy of the profile links matches utils/profileLinks.js", async () => {
  const { readFileSync } = await import("node:fs");
  const { PROFILE_LINKS, TRADE_OFFER_PROFILE_LINK_LABELS } = await import("../utils/profileLinks.js");
  const source = readFileSync(new URL("../steamcommunity.com/tradeOffer/pages/tradeoffer.js", import.meta.url), "utf8");
  const block = /const PARTNER_PROFILE_LINKS = \[([\s\S]*?)\];/.exec(source)?.[1];
  assert.ok(block, "tradeoffer.js no longer defines PARTNER_PROFILE_LINKS");
  const copied = [...block.matchAll(/\{ label: '([^']+)', href: \(id\) => `([^`]+)` \}/g)].map(([, label, template]) => ({
    label,
    href: template.replace("${id}", "ID"),
  }));
  const expected = PROFILE_LINKS.filter(({ label }) => TRADE_OFFER_PROFILE_LINK_LABELS.includes(label)).map(({ label, url }) => ({ label, href: url("ID") }));
  assert.deepEqual(copied, expected);
});

// The links a user sees, found wherever they sit in the header (pinned before
// the link row was rewritten): label, address, new tab, Steam's own button look.
function profileLinks(el) {
  const found = [];
  for (const child of el.children || []) {
    if (child.tagName === "a" && child.href) {
      found.push({
        label: child.textContent || child.children.map((c) => c.textContent).join(""),
        href: child.href,
        target: child.target,
        rel: child.rel,
        steamButton: child.classList._set.has("btn_profile_action") && child.classList._set.has("btn_medium"),
      });
    } else {
      found.push(...profileLinks(child));
    }
  }
  return found;
}

test("a profile gets the five site links for its SteamID, opening in a new tab, in Steam's button style, before the ban check", () => {
  const { buttonsEl } = installGlobals({ hostHtml: VALID_HOST_HTML });

  steamLinks();

  const id = "76561198000000000";
  // Everything before the ban-check banner (its own amber state has a rep.tf link too).
  const header = { children: buttonsEl.children.slice(0, -1) };
  assert.deepEqual(profileLinks(header), [
    ["next.bp.tf", `https://next.backpack.tf/profiles/${id}`],
    ["bp.tf", `https://backpack.tf/profiles/${id}`],
    ["posts.tf", `https://posts.tf/users/${id}`],
    ["rep.tf", `https://rep.tf/${id}`],
    ["steamdb.info", `https://steamdb.info/calculator/${id}`],
  ].map(([label, href]) => ({ label, href, target: "_blank", rel: "noopener noreferrer", steamButton: true })));

  // The ban check comes last, under the links.
  assert.equal(buttonsEl.children.at(-1).children[0].textContent, "Checking bans…");
});

test("steamLinks appends a red rep-check banner when rep.tf flags the profile as banned", async () => {
  const { buttonsEl, setSendMessageImpl } = installGlobals({ hostHtml: VALID_HOST_HTML });
  setSendMessageImpl(async () => ({ ok: true, data: { success: true, bptfBans: { banned: "bad" } } }));

  steamLinks();
  await flush();

  // The link row + 1 banner.
  assert.equal(buttonsEl.children.length, 2);
  const banner = buttonsEl.children.at(-1);
  assert.match(banner.style.cssText, /#e74c3c/);
  assert.equal(banner.children[0].textContent, "⚠ Potential scammer");
  assert.match(banner.children[1].textContent, /backpack\.tf/);
});

test("steamLinks appends a green all-clear banner when rep.tf reports no bans", async () => {
  const { buttonsEl, setSendMessageImpl } = installGlobals({ hostHtml: VALID_HOST_HTML });
  setSendMessageImpl(async () => ({ ok: true, data: { success: true, steamBans: { banned: "good" } } }));

  steamLinks();
  await flush();

  const banner = buttonsEl.children.at(-1);
  assert.match(banner.style.cssText, /#2ecc71/);
  assert.equal(banner.children[0].textContent, "✓ No bans found");
});

const AMBER = "#f0b429";

function quietly(fn) {
  const originalWarn = console.warn;
  console.warn = () => {};
  return Promise.resolve(fn()).finally(() => {
    console.warn = originalWarn;
  });
}

// A check that didn't finish must never look like a finished one: amber,
// with why, a Retry button and a rep.tf link (asked for after a bug ticket
// where an error answer read as a green "No bans found").
test("steamLinks turns the banner amber with Retry and a rep.tf link when the rep.tf relay fails", async () => {
  const { buttonsEl, setSendMessageImpl } = installGlobals({ hostHtml: VALID_HOST_HTML });
  setSendMessageImpl(async () => {
    throw new Error("network down");
  });

  await quietly(async () => {
    steamLinks();
    await flush();
  });

  // The link row + the banner.
  assert.equal(buttonsEl.children.length, 2);
  const banner = buttonsEl.children.at(-1);
  const [title, detail, actions] = banner.children;
  assert.equal(title.textContent, "⚠ Ban check didn't finish");
  assert.equal(detail.textContent, "Rep.TF couldn't check this account right now, so it hasn't been checked for bans.");
  assert.ok(banner.style.cssText.includes(AMBER), "expected the amber border");
  assert.doesNotMatch(banner.style.cssText, /#2ecc71/);
  assert.equal(banner.getAttribute("role"), "status");

  const [retry, open] = actions.children;
  assert.equal(retry.tagName, "button");
  assert.equal(retry.textContent, "Retry");
  assert.equal(open.textContent, "Check on rep.tf ↗");
  assert.equal(open.href, "https://rep.tf/76561198000000000");
  assert.equal(open.target, "_blank");
  assert.equal(open.rel, "noopener noreferrer");
});

// Reported in a bug ticket: an error answer from rep.tf ({success: false},
// no site checked) showed a green "No bans found".
test("REGRESSION: steamLinks shows the amber 'didn't finish' banner, not green, when rep.tf answers without checking anything", async () => {
  const { buttonsEl, setSendMessageImpl } = installGlobals({ hostHtml: VALID_HOST_HTML });
  setSendMessageImpl(async () => ({ ok: true, data: { success: false, message: "Rate limited" } }));

  await quietly(async () => {
    steamLinks();
    await flush();
  });

  const banner = buttonsEl.children.at(-1);
  assert.equal(banner.children[0].textContent, "⚠ Ban check didn't finish");
  assert.ok(banner.style.cssText.includes(AMBER));
  assert.doesNotMatch(banner.style.cssText, /#2ecc71/);
});

test("Retry runs the check again, even while automatic checks are paused, and the banner shows the new result", async () => {
  const pausedUntil = Date.now() + 60 * 60 * 1000;
  const { buttonsEl, setSendMessageImpl } = installGlobals({
    hostHtml: VALID_HOST_HTML,
    // Three failures in a row: automatic checks paused for a while.
    storage: { repTfFailureBackoff: { consecutiveFailures: 3, cooldownUntil: pausedUntil } },
  });
  let calls = 0;
  setSendMessageImpl(async () => {
    calls++;
    return { ok: true, data: { success: true, steamBans: { banned: "good" } } };
  });

  steamLinks();
  await flush();

  const banner = buttonsEl.children.at(-1);
  assert.equal(calls, 0, "paused: no automatic request");
  assert.equal(banner.children[0].textContent, "⚠ Ban check didn't finish");
  const resumesAt = new Date(pausedUntil).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  assert.equal(
    banner.children[1].textContent,
    `Rep.TF failed several times in a row, so automatic ban checks are paused until ${resumesAt}. This account hasn't been checked.`
  );

  const [retry] = banner.children[2].children;
  retry.click();
  // Straight back to "Checking bans…", the Retry button gone, focus kept on the banner.
  assert.equal(banner.children[0].textContent, "Checking bans…");
  assert.equal(banner.children[2].children.length, 0);
  assert.equal(banner.focusCalls, 1);

  await flush();
  assert.equal(calls, 1);
  assert.equal(buttonsEl.children.at(-1), banner, "updated in place, not replaced");
  assert.equal(banner.children[0].textContent, "✓ No bans found");
  assert.equal(banner.children[2].children.length, 0);
});

test("the paused line names the time checks resume, or 'for up to 3 hours' when that time isn't known", async () => {
  const { repCheckNotFinishedDetail } = await import("../steamcommunity.com/steamLinks/content.js");
  const now = Date.UTC(2026, 11, 3, 12, 0);
  const until = now + 2 * 60 * 60 * 1000;
  const time = new Date(until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  assert.match(repCheckNotFinishedDetail("paused", until, now), new RegExp(`paused until ${time.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\. `));
  const fallback = "Rep.TF failed several times in a row, so automatic ban checks are paused for up to 3 hours. This account hasn't been checked.";
  for (const missing of [null, undefined, now - 1, "not a time", NaN]) {
    assert.equal(repCheckNotFinishedDetail("paused", missing, now), fallback, String(missing));
  }
  // The other reasons have no time in them.
  assert.equal(repCheckNotFinishedDetail("timeout", until, now), "Rep.TF didn't answer in time, so this account hasn't been checked for bans.");
  assert.equal(repCheckNotFinishedDetail("<b>x</b>", until, now), "Rep.TF couldn't check this account right now, so it hasn't been checked for bans.");
});

test("the amber banner's text matches tradeoffer.js's own copy", async () => {
  const { readFileSync } = await import("node:fs");
  const { REP_CHECK_NOT_FINISHED_TITLE, REP_CHECK_NOT_FINISHED_DETAILS, REP_CHECK_PAUSED_FALLBACK } = await import("../steamcommunity.com/steamLinks/content.js");
  const tradeOffer = readFileSync(new URL("../steamcommunity.com/tradeOffer/pages/tradeoffer.js", import.meta.url), "utf8");
  for (const text of [REP_CHECK_NOT_FINISHED_TITLE, REP_CHECK_PAUSED_FALLBACK, ...Object.values(REP_CHECK_NOT_FINISHED_DETAILS)]) {
    assert.ok(tradeOffer.includes(JSON.stringify(text)), text);
  }
  assert.deepEqual(Object.keys(REP_CHECK_NOT_FINISHED_DETAILS).sort(), ["failed", "paused", "timeout"]);
});

test("steamLinks shows a neutral 'Checking bans…' banner straight away, updated in place once rep.tf answers", async () => {
  const { buttonsEl, setSendMessageImpl } = installGlobals({ hostHtml: VALID_HOST_HTML });
  setSendMessageImpl(async () => ({ ok: true, data: { success: true, steamBans: { banned: "good" } } }));

  steamLinks();

  const banner = buttonsEl.children.at(-1);
  assert.equal(banner.children[0].textContent, "Checking bans…");
  assert.ok(banner.style.cssText.includes("rgba(255, 255, 255, 0.25)"), "expected the neutral border");

  await flush();

  assert.equal(buttonsEl.children.at(-1), banner, "updated in place, not replaced");
  assert.equal(banner.children[0].textContent, "✓ No bans found");
});
