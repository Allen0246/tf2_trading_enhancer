import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.chrome = {
  storage: { local: { async get() { return {}; }, async set() {} }, onChanged: { addListener() {} } },
  runtime: { getURL: (path) => path, async sendMessage() { throw new Error("no network in these tests"); } },
};
globalThis.window = { location: { href: "https://next.backpack.tf/classifieds" } };

const { readClassifiedsAnchorParams, buildItemNameRaw } = await import("../backpack.tf/nextUI/shared/tooltipItemDetails.js");

function anchorWithHref(href) {
  return { getAttribute: (name) => (name === "href" ? href : null) };
}

// Confirmed live: the tooltip's Classifieds link for a Strange Jellyfish
// Field Lil' Bitey.
test("readClassifiedsAnchorParams reads a Strange Unusual's elevatedQuality=11", () => {
  const params = readClassifiedsAnchorParams(
    anchorWithHref("/classifieds?itemName=Lil%27%20Bitey&quality=5&particle=281&elevatedQuality=11"),
  );
  assert.deepEqual(params, {
    itemName: "Lil' Bitey",
    qualityId: 5,
    targetItem: null,
    isAustralium: false,
    knownEffectId: 281,
    isStrangeElevated: true,
    isNonCraftable: false,
  });
  assert.equal(readClassifiedsAnchorParams(anchorWithHref("/classifieds?itemName=Lil%27%20Bitey&quality=5&particle=281")).isStrangeElevated, false);
});

test("buildItemNameRaw keeps Strange tracking on another quality in front", () => {
  assert.equal(buildItemNameRaw("Lil' Bitey", 5, { isStrangeElevated: true }), "Strange Unusual Lil' Bitey");
  assert.equal(buildItemNameRaw("Lil' Bitey", 5), "Unusual Lil' Bitey");
  assert.equal(
    buildItemNameRaw("Rocket Launcher", 5, { isStrangeElevated: true, isFestivized: true, killstreakPrefix: "Professional Killstreak " }),
    "Strange Unusual Festivized Professional Killstreak Rocket Launcher",
  );
  assert.equal(buildItemNameRaw("Camera Beard", 1, { isStrangeElevated: true }), "Strange Genuine Camera Beard");
  assert.equal(buildItemNameRaw("Camera Beard", 3, { isStrangeElevated: true }), "Strange Vintage Camera Beard");
  assert.equal(buildItemNameRaw("Rocket Launcher", 11, { isStrangeElevated: true }), "Strange Rocket Launcher");
});

test("readClassifiedsAnchorParams reads craftable=0 as Non-Craftable, and buildItemNameRaw puts it in front", () => {
  const params = readClassifiedsAnchorParams(anchorWithHref("/classifieds?itemName=Camera%20Beard&quality=6&craftable=0"));
  assert.equal(params.isNonCraftable, true);
  assert.equal(buildItemNameRaw("Camera Beard", 6, { isNonCraftable: true }), "Non-Craftable Camera Beard");
  assert.equal(buildItemNameRaw("Camera Beard", 3, { isNonCraftable: true, isStrangeElevated: true }), "Non-Craftable Strange Vintage Camera Beard");
});
