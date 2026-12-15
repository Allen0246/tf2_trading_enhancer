import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KILLSTREAK_TIERS,
  KILLSTREAK_TIER_PREFIXES,
  tierFromItemName,
  withTierPrefix,
  tierFromStatsPath,
  statsPathForTier,
  tierFromClassifiedsUrl,
  classifiedsUrlForTier,
} from "../utils/killstreakTiers.js";

test("the four tiers, in order, with their name prefixes", () => {
  assert.deepEqual(
    KILLSTREAK_TIERS.map(({ tier, label, namePrefix }) => [tier, label, namePrefix]),
    [
      [0, "No Kit", ""],
      [1, "Normal KS", "Killstreak "],
      [2, "Specialized KS", "Specialized Killstreak "],
      [3, "Professional KS", "Professional Killstreak "],
    ]
  );
  assert.deepEqual({ ...KILLSTREAK_TIER_PREFIXES }, { 0: "", 1: "Killstreak ", 2: "Specialized Killstreak ", 3: "Professional Killstreak " });
  assert.ok(Object.isFrozen(KILLSTREAK_TIERS) && Object.isFrozen(KILLSTREAK_TIERS[0]) && Object.isFrozen(KILLSTREAK_TIER_PREFIXES));
});

test("tierFromItemName reads the prefix, longest first, in any letter case", () => {
  assert.equal(tierFromItemName("Rocket Launcher"), 0);
  assert.equal(tierFromItemName("Killstreak Rocket Launcher"), 1);
  assert.equal(tierFromItemName("Specialized Killstreak Rocket Launcher"), 2);
  assert.equal(tierFromItemName("Professional Killstreak Rocket Launcher"), 3);
  assert.equal(tierFromItemName("professional killstreak Rocket Launcher"), 3);
  // A name that merely contains the word, or starts with it without a space.
  assert.equal(tierFromItemName("Strange Killstreak Rocket Launcher"), 0);
  assert.equal(tierFromItemName("Killstreaker"), 0);
  assert.equal(tierFromItemName(""), 0);
  assert.equal(tierFromItemName(undefined), 0);
});

test("withTierPrefix replaces whatever tier prefix the name had", () => {
  assert.equal(withTierPrefix("Rocket Launcher", 3), "Professional Killstreak Rocket Launcher");
  assert.equal(withTierPrefix("Specialized Killstreak Bill's Hat", 1), "Killstreak Bill's Hat");
  assert.equal(withTierPrefix("Professional Killstreak Australium Rocket Launcher", 0), "Australium Rocket Launcher");
  assert.equal(withTierPrefix("killstreak Wrench", 2), "Specialized Killstreak Wrench");
  // An unknown tier means no prefix, never a broken one.
  assert.equal(withTierPrefix("Killstreak Wrench", 7), "Wrench");
});

test("statsPathForTier changes only the item name part of a /stats path", () => {
  const path = "/stats/Strange/Specialized%20Killstreak%20Bill's%20Hat/Tradable/Non-Craftable";
  assert.equal(statsPathForTier(path, 0), "/stats/Strange/Bill's%20Hat/Tradable/Non-Craftable");
  assert.equal(statsPathForTier(path, 3), "/stats/Strange/Professional%20Killstreak%20Bill's%20Hat/Tradable/Non-Craftable");
  // Trailing parts (an effect id) and a trailing slash stay.
  assert.equal(statsPathForTier("/stats/Unusual/Rocket%20Launcher/Tradable/Craftable/13/", 1), "/stats/Unusual/Killstreak%20Rocket%20Launcher/Tradable/Craftable/13/");
  // An apostrophe escaped by the browser comes back as Steam's own form.
  assert.equal(statsPathForTier("/stats/Unique/Bill%27s%20Hat/Tradable/Craftable", 0), "/stats/Unique/Bill's%20Hat/Tradable/Craftable");
});

test("statsPathForTier leaves anything that isn't a /stats item path alone", () => {
  for (const path of ["/stats", "/stats/Unique", "/stats/Unique/", "/classifieds", "/", "", "/stats/Unique/%E0%A4%A/Tradable"]) {
    assert.equal(statsPathForTier(path, 3), path, path);
    assert.equal(tierFromStatsPath(path), 0, path);
  }
});

test("tierFromStatsPath reads the tier off the item name part", () => {
  assert.equal(tierFromStatsPath("/stats/Unique/Rocket%20Launcher/Tradable/Craftable"), 0);
  assert.equal(tierFromStatsPath("/stats/Unique/Professional%20Killstreak%20Rocket%20Launcher/Tradable/Craftable"), 3);
});

test("classifieds: the tier from killstreak_tier, and the same search at another tier", () => {
  const url = "https://backpack.tf/classifieds?item=Rocket+Launcher&quality=11&killstreak_tier=2&page=3";
  assert.equal(tierFromClassifiedsUrl(url), 2);
  assert.equal(tierFromClassifiedsUrl("https://backpack.tf/classifieds?item=X"), 0);
  assert.equal(tierFromClassifiedsUrl("https://backpack.tf/classifieds?killstreak_tier=9"), 0);
  assert.equal(tierFromClassifiedsUrl(new URL(url)), 2);

  const next = new URL(classifiedsUrlForTier(url, 3));
  assert.equal(next.pathname, "/classifieds");
  assert.equal(next.searchParams.get("killstreak_tier"), "3");
  assert.equal(next.searchParams.get("item"), "Rocket Launcher");
  assert.equal(next.searchParams.get("quality"), "11");
  // The other tier has its own page count: start at its first page.
  assert.equal(next.searchParams.has("page"), false);
  // The original isn't changed.
  assert.equal(new URL(url).searchParams.get("page"), "3");
});
