import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readdirSync, readFileSync } from "node:fs";
import {
  PARTICLE_HOST_URL,
  EFFECT_IMAGE_REQUEST_EVENT,
  EFFECT_IMAGE_PROPERTY_PREFIX,
  bundledParticleImage,
  hostedParticleUrl,
} from "../utils/particleImages.js";
import { UNUSUAL_EFFECT_IDS } from "../utils/unusualEffectIds.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Runs a classic (non-module) script the way the browser would, returning its window.
function runClassicScript(path, globals = {}) {
  const sandbox = { window: {}, ...globals };
  vm.createContext(sandbox);
  vm.runInContext(read(path), sandbox);
  return sandbox;
}

function bundledIds() {
  return [...runClassicScript("steamcommunity.com/tradeOffer/bundledParticleIds.js").window.__tf2teBundledParticleIds__];
}

test("hostedParticleUrl builds the host's address; bundledParticleImage asks the bridge and returns its CSS variable", () => {
  assert.equal(hostedParticleUrl(13, 380), `${PARTICLE_HOST_URL}/380/13.png`);
  const events = [];
  globalThis.document = { dispatchEvent: (event) => events.push([event.type, event.detail]) };
  try {
    assert.equal(bundledParticleImage("13"), "var(--tf2te-effect-13, none)");
    assert.deepEqual(events, [["tf2te-effect-image-request", 13]]);
  } finally {
    delete globalThis.document;
  }
  // Without a document (or its dispatchEvent) it still returns the value.
  assert.equal(bundledParticleImage(13), "var(--tf2te-effect-13, none)");
});

test("shared.js's own copy of the host address matches utils/particleImages.js", () => {
  const match = /particleHostUrl:\s*'([^']+)'/.exec(read("steamcommunity.com/tradeOffer/shared.js"));
  assert.ok(match, "shared.js no longer defines particleHostUrl");
  assert.equal(match[1], PARTICLE_HOST_URL);
});

test("every bundled id has its image in images/particles/94/, and every image there is listed", () => {
  const files = readdirSync(new URL("../images/particles/94/", import.meta.url));
  assert.deepEqual(
    files.map((f) => Number(f.replace(/\.png$/, ""))).sort((a, b) => a - b),
    bundledIds()
  );
});

test("every bundled id is a known Unusual effect", () => {
  const known = new Set(Object.values(UNUSUAL_EFFECT_IDS));
  assert.deepEqual(bundledIds().filter((id) => !known.has(id)), []);
});

// effectImageBridge.js, run like the browser runs it, with a fake page: the
// listener it adds, the custom properties it sets on <html>, the files it reads.
// The browser's FileReader.readAsDataURL, as far as the bridge uses it.
class FakeFileReader {
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buffer).toString("base64")}`;
      this.onload();
    });
  }
}

function runBridge({ fetchImpl } = {}) {
  const listeners = {};
  const properties = {};
  const dataset = {};
  const fetched = [];
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  runClassicScript("steamcommunity.com/tradeOffer/effectImageBridge.js", {
    document: {
      addEventListener: (type, listener) => (listeners[type] = listener),
      documentElement: { dataset, style: { setProperty: (name, value) => (properties[name] = value) } },
    },
    chrome: { runtime: { getURL: (path) => `moz-extension://test/${path}` } },
    // No type on purpose: the bridge sets image/png itself.
    fetch:
      fetchImpl ||
      (async (url) => {
        fetched.push(url);
        return { ok: true, blob: async () => new Blob([png]) };
      }),
    FileReader: FakeFileReader,
    setTimeout,
  });
  const request = (detail) => listeners[EFFECT_IMAGE_REQUEST_EVENT]({ detail });
  return { request, properties, dataset, fetched, base64: Buffer.from(png).toString("base64") };
}
// The bridge reads in its own task (setTimeout), then awaits the file.
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

// Firefox gives each install a random moz-extension:// id and keeps it from
// pages, so sites can't use it to recognize the user. The bridge used to
// write it onto <html> for the MAIN-world bundle (a reported privacy issue).
test("REGRESSION: the bridge never puts the extension's address on the page, only a data: image in a CSS variable", async () => {
  const bridge = runBridge();
  bridge.request(13);
  await settle();
  assert.deepEqual(bridge.fetched, ["moz-extension://test/images/particles/94/13.png"]);
  assert.deepEqual(bridge.properties, { "--tf2te-effect-13": `url("data:image/png;base64,${bridge.base64}")` });
  assert.deepEqual(bridge.dataset, {});
  assert.doesNotMatch(JSON.stringify(bridge.properties), /extension:\/\//);
});

test("the bridge reads each effect once, and only for a plain positive integer id", async () => {
  const bridge = runBridge();
  for (const detail of [13, "13", 13, "../manifest.json", "13/x", -1, 0, 1.5, NaN, null, undefined, { id: 13 }]) bridge.request(detail);
  await settle();
  assert.deepEqual(bridge.fetched, ["moz-extension://test/images/particles/94/13.png"]);
});

test("a failed read leaves the variable unset (no image) and can be retried", async () => {
  let fail = true;
  const fetched = [];
  const bridge = runBridge({
    fetchImpl: async (url) => {
      fetched.push(url);
      if (fail) return { ok: false, status: 404 };
      return { ok: true, blob: async () => new Blob([Uint8Array.from([1])], { type: "image/png" }) };
    },
  });
  bridge.request(99999);
  await settle();
  assert.deepEqual(bridge.properties, {});
  fail = false;
  bridge.request(99999);
  await settle();
  assert.equal(fetched.length, 2);
  assert.equal(bridge.properties["--tf2te-effect-99999"], `url("data:image/png;base64,${Buffer.from([1]).toString("base64")}")`);
});

test("an empty image file leaves the variable unset", async () => {
  const bridge = runBridge({ fetchImpl: async () => ({ ok: true, blob: async () => new Blob([]) }) });
  bridge.request(5);
  await settle();
  assert.deepEqual(bridge.properties, {});
});

test("the bridge, shared.js and utils/particleImages.js use the same event and property names", () => {
  for (const path of ["steamcommunity.com/tradeOffer/effectImageBridge.js", "steamcommunity.com/tradeOffer/shared.js"]) {
    const source = read(path);
    assert.ok(source.includes(`'${EFFECT_IMAGE_REQUEST_EVENT}'`) || source.includes(`"${EFFECT_IMAGE_REQUEST_EVENT}"`), path);
    assert.ok(source.includes(EFFECT_IMAGE_PROPERTY_PREFIX), path);
  }
});

test("no page-side script (MAIN-world bundle) can learn the extension's address", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const pageScripts = manifest.content_scripts.filter((cs) => cs.world === "MAIN").flatMap((cs) => cs.js);
  assert.ok(pageScripts.length > 0);
  for (const path of [...pageScripts, "steamcommunity.com/tradeOffer/effectImageBridge.js"]) {
    const source = read(path);
    assert.doesNotMatch(source, /tf2teExtensionUrl|tf2te-extension-url/, path);
    if (pageScripts.includes(path)) assert.doesNotMatch(source, /runtime\.getURL|moz-extension:|chrome-extension:/, path);
  }
});

test("manifest: the bridge runs at document_start where the MAIN bundle runs; the id list and icons load before shared.js", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const bundle = manifest.content_scripts.find((cs) => cs.js.includes("steamcommunity.com/tradeOffer/shared.js"));
  const bridge = manifest.content_scripts.find((cs) => cs.js.includes("steamcommunity.com/tradeOffer/effectImageBridge.js"));

  assert.equal(bridge.run_at, "document_start");
  assert.equal(bridge.world, undefined); // isolated: needs chrome.runtime
  assert.deepEqual([...bridge.matches].sort(), [...bundle.matches].sort());

  const shared = bundle.js.indexOf("steamcommunity.com/tradeOffer/shared.js");
  for (const before of ["steamcommunity.com/tradeOffer/bundledParticleIds.js", "steamcommunity.com/tradeOffer/iconImages.js"]) {
    const at = bundle.js.indexOf(before);
    assert.ok(at >= 0 && at < shared, before);
  }
});

test("iconImages.js embeds each marker icon exactly as its file in images/icons/", () => {
  const embedded = runClassicScript("steamcommunity.com/tradeOffer/iconImages.js").window.__tf2teIconImages__;
  const files = readdirSync(new URL("../images/icons/", import.meta.url)).filter((f) => f.endsWith(".svg")).sort();
  assert.deepEqual(Object.keys(embedded).sort(), files);
  for (const file of files) assert.equal(embedded[file], read(`images/icons/${file}`), file);
});

test("manifest: marker icons are no longer loadable by pages (they're embedded)", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.ok(!manifest.web_accessible_resources.some((r) => r.resources.some((res) => res.startsWith("images/icons"))));
});

test("manifest: the bundled images are loadable by every page the MAIN bundle runs on", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const bundle = manifest.content_scripts.find((cs) => cs.js.includes("steamcommunity.com/tradeOffer/shared.js"));
  const images = manifest.web_accessible_resources.find((r) => r.resources.includes("images/particles/**"));
  assert.ok(images);
  assert.deepEqual([...images.matches].sort(), [...bundle.matches].sort());
});
