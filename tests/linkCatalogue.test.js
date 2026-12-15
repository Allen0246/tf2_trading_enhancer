import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The link catalogue, tested the way source sites use it: an item name plus
// what the page shows goes through resolveStatsAndClassifieds, whose
// itemIdentity goes into linksFor. One row per kind of item, each with the
// exact mannco.store address. Confirmed-live addresses are marked.
//
// Same fake browser as tests/tf2StatsLinksIndex.test.js: a fresh schema
// cache (so no network), the real bundled skin list (utils/data/warpaints.json).
globalThis.chrome = {
  storage: {
    local: {
      async get() {
        return {
          tf2SchemaCache: {
            itemNameToDefindex: { "Righteous Bison": 40, "Rocket Launcher": 205, "Team Captain": 378, Minigun: 202, "Conniver's Kunai": 356, "Taunt: The Bunnyhopper": 30920, "The All-Father": 647 },
            defindexToItemName: {},
            effectNameToId: { "Burning Flames": 13, Hot: 701, Isotope: 702 },
            fetchedAt: Date.now(),
            schemaShapeVersion: 4,
          },
        };
      },
      async set() {},
    },
  },
  runtime: {
    getURL: (path) => path,
    async sendMessage() {
      throw new Error("no network expected: the schema cache is fresh");
    },
  },
};
globalThis.fetch = async (url) => {
  if (String(url).endsWith("warpaints.json")) {
    const data = JSON.parse(readFileSync(new URL("../utils/data/warpaints.json", import.meta.url), "utf8"));
    return { json: async () => data };
  }
  throw new Error(`unexpected fetch: ${url}`);
};

const { resolveStatsAndClassifieds } = await import("../utils/tf2StatsLinks/index.js");
const { buildItemIdentity, schemaNameOf, targetNameOf, settleTakesThe, ITEM_KINDS } = await import("../utils/tf2StatsLinks/itemIdentity.js");
const { linksFor, hrefFor, searchNameFor, effectUnknownFor, needsKeyFor, DESTINATIONS, LINK_STATES } = await import("../utils/tf2StatsLinks/linkCatalogue.js");

const MANNCO = DESTINATIONS.MANNCO_STORE;
const STN = DESTINATIONS.STN_TRADING;
const STEAM_MARKET = DESTINATIONS.STEAM_MARKET;

async function mannStoreHref(itemName, known = {}, settings = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  return hrefFor(linksFor(itemIdentity, settings), MANNCO);
}

const url = (query) => `https://mannco.store/tf2?${query}`;

// mannco.store has no craftability filter; it names a Non-Craftable item
// "Uncraftable {name}" (confirmed live 2026-12-15: Uncraftable Camera Beard).
test("mannco.store: a Non-Craftable item searches 'Uncraftable {name}'", async () => {
  assert.match(await mannStoreHref("Non-Craftable Camera Beard"), /search=Uncraftable\+Camera\+Beard&quality=Unique/);
  assert.match(await mannStoreHref("Camera Beard"), /search=Camera\+Beard&quality=Unique/);
});

test("mannco.store: one row per kind of item", async () => {
  const rows = [
    // A plain item: every "none" filter mannco.store takes is set.
    ["Rocket Launcher", {}, "search=Rocket+Launcher&quality=Unique&festivized=No+festivized&killstreak=No&warpaints=No+WarPaints"],
    // Quality, Festivized and Australium come off the name into their filters.
    ["Strange Festivized Rocket Launcher", {}, "search=Rocket+Launcher&quality=Strange&festivized=Festivized&killstreak=No&warpaints=No+WarPaints"],
    ["Strange Australium Rocket Launcher", {}, "search=Australium+Rocket+Launcher&quality=Strange&festivized=No+festivized&killstreak=No&warpaints=No+WarPaints"],
    // Killstreak tier, sheen and killstreaker.
    [
      "Strange Professional Killstreak Rocket Launcher",
      { knownSheenName: "Hot Rod", knownKillstreakerName: "Incinerator" },
      "search=Rocket+Launcher&quality=Strange&festivized=No+festivized&killstreak=Professional+Killstreak&warpaints=No+WarPaints&sheen=Hot+Rod&killstreaker=Incinerator",
    ],
    // An Unusual: its effect; never its paint.
    [
      "Unusual Team Captain",
      { knownEffectName: "Burning Flames", knownPaintName: "Pink as Hell" },
      "search=Team+Captain&quality=Unusual&festivized=No+festivized&killstreak=No&warpaints=No+WarPaints&effect=Burning+Flames",
    ],
    // A painted plain item: its paint.
    ["Team Captain", { knownPaintName: "Pink as Hell" }, "search=Team+Captain&quality=Unique&festivized=No+festivized&killstreak=No&warpaints=No+WarPaints&paint=Pink+as+Hell"],
    // A numbered crate keeps its series in the search.
    ["Mann Co. Supply Crate Series #26", {}, "search=Mann+Co.+Supply+Crate+Series+%2326&quality=Unique&festivized=No+festivized&killstreak=No&warpaints=No+WarPaints"],
    // Kits and Fabricators: full name plus their fixed sheen and killstreaker (both confirmed live).
    [
      "Professional Killstreak Conniver's Kunai Kit",
      { knownSheenName: "Hot Rod", knownKillstreakerName: "Incinerator" },
      "search=Professional+Killstreak+Conniver%27s+Kunai+Kit&sheen=Hot+Rod&killstreaker=Incinerator",
    ],
    [
      "Professional Killstreak Minigun Kit Fabricator",
      { knownSheenName: "Mean Green", knownKillstreakerName: "Fire Horns" },
      "search=Professional+Killstreak+Minigun+Kit+Fabricator&sheen=Mean+Green&killstreaker=Fire+Horns",
    ],
    // A Basic Kit has no sheen or killstreaker.
    ["Killstreak Wrench Kit", {}, "search=Killstreak+Wrench+Kit"],
    // Strangifiers: full name, quality Unique (confirmed live with the quality).
    ["Righteous Bison Strangifier", {}, "search=Righteous+Bison+Strangifier&quality=Unique"],
    // A Chemistry Set: no "Series #n" in the search (live bug report; confirmed
    // live as search=Professor+Speks+Strangifier+Chemistry+Set).
    ["Professor Speks Strangifier Chemistry Set Series #2", {}, "search=Professor+Speks+Strangifier+Chemistry+Set&quality=Unique"],
    // Unusualifiers: full name (confirmed live).
    ["Unusual Taunt: The Bunnyhopper Unusualifier", {}, "search=Unusual+Taunt%3A+The+Bunnyhopper+Unusualifier"],
  ];
  for (const [itemName, known, query] of rows) {
    assert.equal(await mannStoreHref(itemName, known), url(query), itemName);
  }
});

// Q13: Festivized skinned weapons exist on mannco.store (live listing of a
// Strange Festivized Professional Killstreak Sand Cannon Rocket Launcher).
test("a skinned weapon searches the weapon, with its skin, tier and Festivized", async () => {
  assert.equal(
    await mannStoreHref("Strange Festivized Professional Killstreak Sand Cannon Rocket Launcher (Minimal Wear)"),
    url("search=Rocket+Launcher&quality=Strange&festivized=Festivized&killstreak=Professional+Killstreak&warpaints=Sand+Cannon")
  );
});

// #59: an Unusual skinned weapon is also Strange-tracked; Unusual wins.
test("an Unusual skinned weapon is quality Unusual, with its effect", async () => {
  assert.equal(
    await mannStoreHref("Strange Unusual Professional Killstreak Star Crossed Iron Bomber (Factory New)", { knownEffectName: "Isotope" }),
    url("search=Iron+Bomber&quality=Unusual&festivized=No+festivized&killstreak=Professional+Killstreak&warpaints=Star+Crossed&effect=Isotope")
  );
});

// The resolver's Unusual result kept "Professional Killstreak" in its name
// and had no tier, so these were searched as "Professional Killstreak Rocket
// Launcher" with killstreak=No.
test("REGRESSION: an Unusual killstreak weapon keeps its tier, out of the search words", async () => {
  assert.equal(
    await mannStoreHref("Unusual Professional Killstreak Rocket Launcher", { knownEffectName: "Hot" }),
    url("search=Rocket+Launcher&quality=Unusual&festivized=No+festivized&killstreak=Professional+Killstreak&warpaints=No+WarPaints&effect=Hot")
  );
});

test("a plain War Paint searches its paint name, every wear and quality", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Neo Tokyo War Paint (Field-Tested)");
  assert.equal(itemIdentity.kind, ITEM_KINDS.WAR_PAINT);
  assert.equal(hrefFor(linksFor(itemIdentity), MANNCO), url("search=Neo+Tokyo+War+Paint"));
});

test("a Strange War Paint adds quality=Strange", async () => {
  assert.equal(await mannStoreHref("Strange Neo Tokyo War Paint (Field-Tested)"), url("search=Neo+Tokyo+War+Paint&quality=Strange"));
});

// Steam's name for an Unusual War Paint has no "Unusual" in it: the effect
// arrives separately, and outranks Strange.
test("a War Paint with a known effect is Unusual, even a Strange one", async () => {
  assert.equal(await mannStoreHref("Neo Tokyo War Paint (Field-Tested)", { knownEffectName: "Isotope" }), url("search=Neo+Tokyo+War+Paint&quality=Unusual"));
  assert.equal(await mannStoreHref("Strange Neo Tokyo War Paint (Field-Tested)", { knownEffectName: "Isotope" }), url("search=Neo+Tokyo+War+Paint&quality=Unusual"));
});

test("a War Paint whose paint name is unknown gets no mannco.store link", () => {
  assert.deepEqual(linksFor({ kind: ITEM_KINDS.WAR_PAINT, skin: null })[MANNCO], { state: LINK_STATES.NONE });
});

test("the sheen/killstreaker setting off leaves both out, for a weapon and for a Kit", async () => {
  const off = { sheenKillstreakerFilter: false };
  const known = { knownSheenName: "Hot Rod", knownKillstreakerName: "Incinerator" };
  assert.equal(
    await mannStoreHref("Strange Professional Killstreak Rocket Launcher", known, off),
    url("search=Rocket+Launcher&quality=Strange&festivized=No+festivized&killstreak=Professional+Killstreak&warpaints=No+WarPaints")
  );
  assert.equal(await mannStoreHref("Professional Killstreak Conniver's Kunai Kit", known, off), url("search=Professional+Killstreak+Conniver%27s+Kunai+Kit"));
});

test("the identity keeps the sheen and killstreaker as facts even with the setting off (the catalogue applies it)", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Strange Professional Killstreak Rocket Launcher", {
    knownSheenName: "Hot Rod",
    knownKillstreakerName: "Incinerator",
  });
  assert.equal(itemIdentity.sheen, "Hot Rod");
  assert.equal(itemIdentity.killstreaker, "Incinerator");
});

// Q7: a yes/no a source site can't see is unknown, and leaves its filter out.
test("an unknown Festivized or killstreak tier leaves that filter out instead of sending 'No'", () => {
  const item = { ...buildItemIdentity("Rocket Launcher", null), quality: "Unique", isFestivized: null, killstreakTier: null };
  assert.equal(hrefFor(linksFor(item), MANNCO), url("search=Rocket+Launcher&quality=Unique&warpaints=No+WarPaints"));
});

test("an Unusual whose effect couldn't be looked up still gets a link, without the effect", () => {
  const item = buildItemIdentity("Unusual Team Captain", null);
  assert.equal(item.effectName, null);
  assert.equal(hrefFor(linksFor(item), MANNCO), url("search=Team+Captain&quality=Unusual&festivized=No+festivized&killstreak=No&warpaints=No+WarPaints"));
});

test("no item identity: no link", () => {
  assert.deepEqual(linksFor(null)[MANNCO], { state: LINK_STATES.NONE });
  assert.equal(hrefFor(linksFor(null), MANNCO), null);
});

// --- stntrading.eu ------------------------------------------------------------

async function stnHref(itemName, known = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  return hrefFor(linksFor(itemIdentity), STN);
}

const stn = (path) => `https://stntrading.eu/item/tf2/${path}`;

// Confirmed live: .../item/tf2/Strange+War+Pig (the "+" joining) and
// .../item/tf2/Non-Craftable+Camera+Beard (2026-12-15; an earlier version
// dropped Non-Craftable, which was never checked).
test("stntrading.eu: the market name, words joined by '+', Non-Craftable kept in front", async () => {
  assert.equal(await stnHref("Strange War Pig"), stn("Strange+War+Pig"));
  assert.equal(await stnHref("Non-Craftable Camera Beard"), stn("Non-Craftable+Camera+Beard"));
  assert.equal(await stnHref("Non-Craftable Strange War Pig"), stn("Non-Craftable+Strange+War+Pig"));
  assert.equal(await stnHref("Strange Festivized Professional Killstreak Rocket Launcher"), stn("Strange+Festivized+Professional+Killstreak+Rocket+Launcher"));
  assert.equal(await stnHref("Professional Killstreak Conniver's Kunai Kit"), stn("Professional+Killstreak+Conniver's+Kunai+Kit"));
});

test("stntrading.eu: an Unusual gets its effect right after 'Unusual' (confirmed live: Unusual+Cuban+Smoke+Throttlehead), plain 'Unusual {item}' when unknown", async () => {
  assert.equal(await stnHref("Unusual Throttlehead", { knownEffectName: "Cuban Smoke" }), stn("Unusual+Cuban+Smoke+Throttlehead"));
  assert.equal(await stnHref("Unusual Throttlehead"), stn("Unusual+Throttlehead"));
  assert.equal(await stnHref("Unusual Professional Killstreak Rocket Launcher", { knownEffectName: "Hot" }), stn("Unusual+Hot+Professional+Killstreak+Rocket+Launcher"));
});

// stntrading.eu lists no Strange Unusuals (checked by the user); the plain
// Unusual page could pass for the Strange one, so the link keeps "Strange"
// and lands on no match (the user's call, 2026-12-15).
test("stntrading.eu: a Strange Unusual keeps 'Strange'", async () => {
  assert.equal(await stnHref("Strange Unusual Team Captain", { knownEffectName: "Burning Flames" }), stn("Strange+Unusual+Burning+Flames+Team+Captain"));
});

test("stntrading.eu: an effect already in the page's name is not doubled", async () => {
  assert.equal(await stnHref("Unusual Otherworldly Weather Mean Captain", { knownEffectName: "Otherworldly Weather" }), stn("Unusual+Otherworldly+Weather+Mean+Captain"));
});

test("stntrading.eu: a skinned weapon keeps its market name, with the space a run-together page name lacks", async () => {
  assert.equal(await stnHref("Strange NecromancedMachina (Factory New)"), stn("Strange+Necromanced+Machina+(Factory+New)"));
  assert.equal(
    await stnHref("Strange Unusual Professional Killstreak Star Crossed Iron Bomber (Factory New)", { knownEffectName: "Isotope" }),
    stn("Strange+Unusual+Professional+Killstreak+Star+Crossed+Iron+Bomber+(Factory+New)")
  );
});

test("the market name: an Unusual's has no effect and keeps a Strange-tracking 'Strange '", async () => {
  assert.equal((await resolveStatsAndClassifieds("Unusual Otherworldly Weather Mean Captain", { knownEffectName: "Otherworldly Weather" })).itemIdentity.marketName, "Unusual Mean Captain");
  assert.equal((await resolveStatsAndClassifieds("Strange Unusual Team Captain", { knownEffectName: "Burning Flames" })).itemIdentity.marketName, "Strange Unusual Team Captain");
  assert.equal((await resolveStatsAndClassifieds("★ Unusual Connoisseur's Cap", { knownEffectName: "Burning Flames" })).itemIdentity.marketName, "Unusual Connoisseur's Cap");
});

test("stntrading.eu: no item identity or no market name, no link", () => {
  assert.deepEqual(linksFor(null)[STN], { state: LINK_STATES.NONE });
  assert.deepEqual(linksFor({ ...buildItemIdentity("Rocket Launcher", null), marketName: null })[STN], { state: LINK_STATES.NONE });
});

// --- Steam Community Market ---------------------------------------------------

async function steamMarketHref(itemName, known = {}, settings = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  return hrefFor(linksFor(itemIdentity, settings), STEAM_MARKET);
}

const listing = (name, q) => `https://steamcommunity.com/market/listings/440/${encodeURIComponent(name)}${q ? `?${new URLSearchParams({ appid: "440", q })}` : ""}`;
const sheenAndKillstreaker = { knownSheenName: "Hot Rod", knownKillstreakerName: "Incinerator" };

test("Steam Market: the bare listing when nothing sets the item apart", async () => {
  assert.equal(await steamMarketHref("Strange War Pig"), listing("Strange War Pig"));
  assert.equal(await steamMarketHref("Strange Australium Rocket Launcher"), listing("Strange Australium Rocket Launcher"));
});

test("Steam Market: a Non-Craftable item is narrowed to 'Not Usable in Crafting' (confirmed live), its name without Non-Craftable", async () => {
  assert.equal(await steamMarketHref("Non-Craftable Strange Voodoo Juju"), listing("Strange Voodoo Juju", "Not Usable in Crafting"));
});

test("Steam Market: an Unusual lists under its effect-free name, narrowed to the effect (confirmed live)", async () => {
  assert.equal(await steamMarketHref("Unusual Throttlehead", { knownEffectName: "Cuban Smoke" }), listing("Unusual Throttlehead", "Cuban Smoke"));
  assert.equal(await steamMarketHref("Strange Unusual Team Captain", { knownEffectName: "Burning Flames" }), listing("Strange Unusual Team Captain", "Burning Flames"));
  assert.equal(
    await steamMarketHref("Unusual Otherworldly Weather Mean Captain", { knownEffectName: "Otherworldly Weather" }),
    listing("Unusual Mean Captain", "Otherworldly Weather")
  );
});

test("Steam Market: an Unusual whose effect is unknown still links its listing, unfiltered", () => {
  assert.equal(hrefFor(linksFor(buildItemIdentity("Unusual Team Captain", null)), STEAM_MARKET), listing("Unusual Team Captain"));
});

test("Steam Market: the effect narrows an Unusual War Paint and an Unusual skinned weapon too", async () => {
  assert.equal(await steamMarketHref("Neo Tokyo War Paint (Field-Tested)", { knownEffectName: "Isotope" }), listing("Neo Tokyo War Paint (Field-Tested)", "Isotope"));
  assert.equal(
    await steamMarketHref("Strange Unusual Professional Killstreak Star Crossed Iron Bomber (Factory New)", { knownEffectName: "Isotope" }),
    listing("Strange Unusual Professional Killstreak Star Crossed Iron Bomber (Factory New)", "Isotope")
  );
});

test("Steam Market: killstreaker and sheen narrow a weapon, an Unusual and a Kit, and the setting turns them off", async () => {
  assert.equal(await steamMarketHref("Strange Professional Killstreak Rocket Launcher", sheenAndKillstreaker), listing("Strange Professional Killstreak Rocket Launcher", "Incinerator,Hot Rod"));
  assert.equal(
    await steamMarketHref("Unusual Professional Killstreak Rocket Launcher", { knownEffectName: "Hot", ...sheenAndKillstreaker }),
    listing("Unusual Professional Killstreak Rocket Launcher", "Hot,Incinerator,Hot Rod")
  );
  // Confirmed live for a Kit: q=Incinerator,Hot Rod.
  assert.equal(await steamMarketHref("Professional Killstreak Conniver's Kunai Kit", sheenAndKillstreaker), listing("Professional Killstreak Conniver's Kunai Kit", "Incinerator,Hot Rod"));

  const off = { sheenKillstreakerFilter: false };
  assert.equal(await steamMarketHref("Strange Professional Killstreak Rocket Launcher", sheenAndKillstreaker, off), listing("Strange Professional Killstreak Rocket Launcher"));
  assert.equal(
    await steamMarketHref("Unusual Professional Killstreak Rocket Launcher", { knownEffectName: "Hot", ...sheenAndKillstreaker }, off),
    listing("Unusual Professional Killstreak Rocket Launcher", "Hot")
  );
});

test("Steam Market: a Kit or Fabricator never gets 'Not Usable in Crafting' (every one is)", async () => {
  assert.equal(await steamMarketHref("Non-Craftable Professional Killstreak Rocket Launcher Kit Fabricator"), listing("Professional Killstreak Rocket Launcher Kit Fabricator"));
});

test("Steam Market: an Unusualifier gets its listing with no filter (confirmed live)", async () => {
  assert.equal(await steamMarketHref("Unusual Taunt: The Bunnyhopper Unusualifier"), listing("Unusual Taunt: The Bunnyhopper Unusualifier"));
});

test("Steam Market: never the paint", async () => {
  assert.equal(await steamMarketHref("Strange Lazer Gazers", { knownPaintName: "Australium Gold" }), listing("Strange Lazer Gazers"));
});

test("Steam Market: a skinned weapon's run-together page name gets its space back", async () => {
  assert.equal(await steamMarketHref("Strange NecromancedMachina (Factory New)"), listing("Strange Necromanced Machina (Factory New)"));
});

test("Steam Market: no item identity, no link", () => {
  assert.deepEqual(linksFor(null)[STEAM_MARKET], { state: LINK_STATES.NONE });
});

// --- gladiator.tf and pricedb.io ----------------------------------------------
// The expected names are pricedb.io's own (its search, checked 2026-12-13).

async function communityName(itemName, known = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  const links = linksFor(itemIdentity);
  const gladiatorName = new URL(hrefFor(links, DESTINATIONS.GLADIATOR)).searchParams.get("item");
  const pricedbName = searchNameFor(links, DESTINATIONS.PRICEDB);
  assert.equal(gladiatorName, pricedbName, "gladiator.tf and pricedb.io search by the same name");
  return pricedbName;
}

test("gladiator.tf: a search link (confirmed live shape: sales?item=Smoking+Splitting+Headache)", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Unusual Team Captain", { knownEffectName: "Burning Flames" });
  assert.equal(hrefFor(linksFor(itemIdentity), DESTINATIONS.GLADIATOR), "https://gladiator.tf/sales?item=Burning+Flames+Team+Captain");
});

test("pricedb.io: a lookup by name, not a link", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Strange War Pig");
  assert.deepEqual(linksFor(itemIdentity)[DESTINATIONS.PRICEDB], { state: LINK_STATES.LOOKUP, searchName: "Strange War Pig" });
  assert.equal(hrefFor(linksFor(itemIdentity), DESTINATIONS.PRICEDB), null);
});

test("community name: an Unusual's effect replaces 'Unusual' (Burning Flames Team Captain), Strange stays in front", async () => {
  assert.equal(await communityName("Unusual Team Captain", { knownEffectName: "Burning Flames" }), "Burning Flames Team Captain");
  assert.equal(await communityName("Unusual Team Captain", { knownEffectId: 13 }), "Burning Flames Team Captain");
  assert.equal(await communityName("Unusual Professional Killstreak Rocket Launcher", { knownEffectName: "Hot" }), "Hot Professional Killstreak Rocket Launcher");
  // Confirmed live: without "Strange" pricedb.io found the plain Unusual.
  assert.equal(await communityName("Strange Unusual Team Captain", { knownEffectName: "Burning Flames" }), "Strange Burning Flames Team Captain");
  assert.equal(await communityName("Unusual Otherworldly Weather Mean Captain", { knownEffectName: "Otherworldly Weather" }), "Otherworldly Weather Mean Captain");
});

test("community name: an Unusual Taunt keeps 'Taunt: ' ('72 Taunt: Conga)", async () => {
  assert.equal(await communityName("Unusual Taunt: Conga", { knownEffectName: "'72" }), "'72 Taunt: Conga");
});

test("community name: an Unusual skin or War Paint gets its effect too (Strange Isotope Alpine Rocket Launcher (Factory New))", async () => {
  assert.equal(
    await communityName("Strange Unusual Professional Killstreak Star Crossed Iron Bomber (Factory New)", { knownEffectName: "Isotope" }),
    "Strange Isotope Professional Killstreak Star Crossed Iron Bomber (Factory New)"
  );
  assert.equal(await communityName("Strange Neo Tokyo War Paint (Field-Tested)", { knownEffectName: "Isotope" }), "Strange Isotope Neo Tokyo War Paint (Field-Tested)");
  assert.equal(await communityName("Strange Neo Tokyo War Paint (Field-Tested)"), "Strange Neo Tokyo War Paint (Field-Tested)");
});

test("community name: 'Non-Craftable ' leads (Non-Craftable Autumn Mk.II War Paint, Non-Craftable Unusual Taunt: ... Unusualifier)", async () => {
  assert.equal(await communityName("Non-Craftable Strange War Pig"), "Non-Craftable Strange War Pig");
  assert.equal(await communityName("Non-Craftable Unusual Team Captain", { knownEffectName: "Burning Flames" }), "Non-Craftable Burning Flames Team Captain");
  assert.equal(await communityName("Non-Craftable Unusual Taunt: The Bunnyhopper Unusualifier"), "Non-Craftable Unusual Taunt: The Bunnyhopper Unusualifier");
  assert.equal(await communityName("Non-Craftable Professional Killstreak Conniver's Kunai Kit"), "Non-Craftable Professional Killstreak Conniver's Kunai Kit");
});

test("community name: an Unusual whose effect is unknown keeps 'Unusual' (the bare name would find the plain item)", () => {
  const item = buildItemIdentity("Unusual Team Captain", null);
  assert.equal(searchNameFor(linksFor(item), DESTINATIONS.PRICEDB), "Unusual Team Captain");
});

test("community name: everything else is the market name (Rocket Launcher Strangifier, Kit Fabricators, Australiums)", async () => {
  assert.equal(await communityName("Rocket Launcher Strangifier"), "Rocket Launcher Strangifier");
  assert.equal(await communityName("Professional Killstreak Rocket Launcher Kit Fabricator"), "Professional Killstreak Rocket Launcher Kit Fabricator");
  assert.equal(await communityName("Strange Australium Rocket Launcher"), "Strange Australium Rocket Launcher");
});

test("gladiator.tf and pricedb.io: no item identity, nothing", () => {
  assert.deepEqual(linksFor(null)[DESTINATIONS.GLADIATOR], { state: LINK_STATES.NONE });
  assert.equal(searchNameFor(linksFor(null), DESTINATIONS.PRICEDB), null);
});

// --- marketplace.tf ------------------------------------------------------------

const MARKETPLACE = DESTINATIONS.MARKETPLACE;
const browse = (query) => `https://marketplace.tf/browse/tf2?${query}`;

async function marketplaceHref(itemName, known = {}, settings = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  return hrefFor(linksFor(itemIdentity, settings), MARKETPLACE);
}

async function marketplaceParams(itemName, known = {}, settings = {}) {
  return new URL(await marketplaceHref(itemName, known, settings)).searchParams;
}

test("marketplace.tf: the confirmed-live addresses come out exactly", async () => {
  assert.equal(
    await marketplaceHref("Sarsaparilla Sprayed War Paint (Well-Worn)"),
    browse("sstrange=0&skillstreak=0&swear=4&spaintkit=284&seffect%5B%5D=-2&sfestivized=0&saustralium=0&sterm=War+Paint")
  );
  assert.equal(await marketplaceHref("Collector's Detonator"), browse("squality%5B%5D=14&skillstreak=0&sterm=Detonator"));
});

test("marketplace.tf: an Unusualifier searches only its name (confirmed live: sterm=Taunt: The Bunnyhopper Unusualifier)", async () => {
  assert.equal(await marketplaceHref("Unusual Taunt: The Bunnyhopper Unusualifier"), browse("sterm=Taunt%3A+The+Bunnyhopper+Unusualifier"));
});

test("marketplace.tf: a Botkiller searches its bare weapon with the grade and tier (confirmed live: sbotkiller=Carbonado_I&sterm=Wrench)", async () => {
  const params = await marketplaceParams("Strange Carbonado Botkiller Wrench Mk.I");
  assert.equal(params.get("sbotkiller"), "Carbonado_I");
  assert.equal(params.get("sterm"), "Wrench");
  assert.equal(params.get("sstrange"), "1");
});

test("marketplace.tf: a Taunt's 'Taunt: ' becomes stype=Special Taunt (confirmed live)", async () => {
  const params = await marketplaceParams("Unusual Taunt: Unleashed Rage", { knownEffectId: 3224 });
  assert.equal(params.get("stype"), "Special Taunt");
  assert.equal(params.get("sterm"), "Unleashed Rage");
  assert.equal(params.get("seffect[]"), "3224");
});

test("marketplace.tf: Kits and Fabricators search their target weapon by type and tier, with their sheen and killstreaker", async () => {
  const kit = await marketplaceParams("Professional Killstreak Conniver's Kunai Kit", sheenAndKillstreaker);
  assert.equal(kit.get("stype"), "Killstreak Kit");
  assert.equal(kit.get("skillstreak"), "3");
  assert.equal(kit.get("sks[]"), "7");
  assert.equal(kit.get("ske[]"), "2007");
  assert.equal(kit.get("sterm"), "Conniver's Kunai");
  assert.equal(kit.has("scraftable"), false);
  const fabricator = await marketplaceParams("Professional Killstreak Rocket Launcher Kit Fabricator");
  assert.equal(fabricator.get("stype"), "Fabricator");
  assert.equal(fabricator.get("sterm"), "Rocket Launcher");
});

test("marketplace.tf: the sheen/killstreaker setting turns sks[] and ske[] off", async () => {
  const params = await marketplaceParams("Strange Professional Killstreak Rocket Launcher", sheenAndKillstreaker, { sheenKillstreakerFilter: false });
  assert.equal(params.get("skillstreak"), "3");
  assert.equal(params.has("sks[]"), false);
  assert.equal(params.has("ske[]"), false);
});

test("marketplace.tf: Strange tracking is sstrange=1 on a Strange Unusual (confirmed live filter), 0 on a plain one, left out when unknown", async () => {
  assert.equal((await marketplaceParams("Strange Unusual Team Captain", { knownEffectName: "Burning Flames" })).get("sstrange"), "1");
  assert.equal((await marketplaceParams("Unusual Team Captain", { knownEffectName: "Burning Flames" })).get("sstrange"), "0");
  const { itemIdentity } = await resolveStatsAndClassifieds("Unusual Team Captain", { knownEffectName: "Burning Flames" });
  const unknown = new URL(hrefFor(linksFor({ ...itemIdentity, isStrange: null }), MARKETPLACE)).searchParams;
  assert.equal(unknown.has("sstrange"), false);
});

test("marketplace.tf: an Unusual War Paint or skinned weapon gets squality Unusual and its effect; a plain one no quality", async () => {
  const warPaint = await marketplaceParams("Neo Tokyo War Paint (Field-Tested)", { knownEffectName: "Isotope" });
  assert.equal(warPaint.get("squality[]"), "5");
  assert.equal(warPaint.get("seffect[]"), "702");
  assert.equal(warPaint.get("spaintkit"), "214");
  const plain = await marketplaceParams("Neo Tokyo War Paint (Field-Tested)");
  assert.equal(plain.has("squality[]"), false);
  assert.equal(plain.get("seffect[]"), "-2");
  const strange = await marketplaceParams("Strange Neo Tokyo War Paint (Field-Tested)");
  assert.equal(strange.get("squality[]"), "11");
  const skin = await marketplaceParams("Strange Unusual Professional Killstreak Star Crossed Iron Bomber (Factory New)", { knownEffectName: "Isotope" });
  assert.equal(skin.get("squality[]"), "5");
  assert.equal(skin.get("sstrange"), "1");
  assert.equal(skin.get("seffect[]"), "702");
  assert.equal(skin.get("sterm"), "Iron Bomber");
});

test("marketplace.tf: a skinned weapon with no effect sends 'none' (-2); a Festivized one sfestivized=1", async () => {
  const params = await marketplaceParams("Festivized Night Owl Rocket Launcher (Factory New)");
  assert.equal(params.get("seffect[]"), "-2");
  assert.equal(params.get("sfestivized"), "1");
  assert.equal(params.get("spaintkit"), "14");
  assert.equal(params.get("swear"), "1");
});

test("marketplace.tf: an unknown yes/no fact leaves its filter out (classic backpack.tf can't see Festivized)", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Strange Rocket Launcher");
  const params = new URL(hrefFor(linksFor({ ...itemIdentity, isFestivized: null, isNonCraftable: null }), MARKETPLACE)).searchParams;
  assert.equal(params.has("sfestivized"), false);
  assert.equal(params.has("scraftable"), false);
  assert.equal((await marketplaceParams("Strange Rocket Launcher")).get("sfestivized"), "0");
});

test("marketplace.tf: spell and paint narrow a plain item, never an Unusual", async () => {
  const known = { knownPaintName: "Pink as Hell", knownSpellName: "Exorcism" };
  const plain = await marketplaceParams("Strange Team Captain", known);
  assert.equal(plain.get("sspell"), "effect_exorcism");
  assert.equal(plain.get("spaint[]"), String(0xff69b4));
  const unusual = await marketplaceParams("Unusual Team Captain", { knownEffectName: "Burning Flames", ...known });
  assert.equal(unusual.has("sspell"), false);
  assert.equal(unusual.has("spaint[]"), false);
});

test("marketplace.tf: a Paint Can is its own paint; a target tool searches its full name", async () => {
  assert.equal((await marketplaceParams("Australium Gold")).get("spaint[]"), String(0xe7b53b));
  assert.equal((await marketplaceParams("Australium Gold")).get("saustralium"), "0");
  assert.equal((await marketplaceParams("Rocket Launcher Strangifier")).get("sterm"), "Rocket Launcher Strangifier");
  assert.equal((await marketplaceParams("Strange Australium Rocket Launcher")).get("saustralium"), "1");
});

test("marketplace.tf: an Unusual whose effect is unknown searches every effect, and says so", () => {
  const links = linksFor(buildItemIdentity("Unusual Team Captain", null));
  const params = new URL(hrefFor(links, MARKETPLACE)).searchParams;
  assert.equal(params.get("squality[]"), "5");
  assert.equal(params.has("seffect[]"), false);
  assert.equal(effectUnknownFor(links, MARKETPLACE), true);
});

test("effect unknown: every destination that lost the effect says so; marketplace.tf also when only the effect's number is missing", async () => {
  // The defindex is there, or posts.tf would be in the "needs a key" state instead.
  const unknown = linksFor({ ...buildItemIdentity("Unusual Team Captain", null), defindex: 378 });
  for (const destination of Object.values(DESTINATIONS)) assert.equal(effectUnknownFor(unknown, destination), true, destination);

  const { itemIdentity } = await resolveStatsAndClassifieds("Unusual Team Captain", { knownEffectName: "Burning Flames" });
  const nameOnly = linksFor({ ...itemIdentity, effectNumber: null });
  assert.equal(effectUnknownFor(nameOnly, MARKETPLACE), true);
  assert.equal(effectUnknownFor(nameOnly, STEAM_MARKET), false);
  assert.equal(effectUnknownFor(nameOnly, DESTINATIONS.PRICEDB), false);

  const known = linksFor(itemIdentity);
  for (const destination of Object.values(DESTINATIONS)) assert.equal(effectUnknownFor(known, destination), false, destination);
  assert.equal(effectUnknownFor(linksFor(buildItemIdentity("Unusual Taunt: The Bunnyhopper Unusualifier", null)), MARKETPLACE), false);
});

test("marketplace.tf: no item identity, no link", () => {
  assert.deepEqual(linksFor(null)[MARKETPLACE], { state: LINK_STATES.NONE });
});

// --- posts.tf --------------------------------------------------------------------

const POSTS_TF = DESTINATIONS.POSTS_TF;

// The search a posts.tf link carries, decoded (base64 JSON, padding stripped).
function postsTfSearch(href) {
  const query = new URL(href).searchParams.get("q");
  return JSON.parse(Buffer.from(query + "=".repeat((4 - (query.length % 4)) % 4), "base64").toString("utf8"));
}

async function postsTfItem(itemName, known = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  const search = postsTfSearch(hrefFor(linksFor(itemIdentity), POSTS_TF));
  assert.deepEqual({ p: search.p, d: search.d, m: search.m }, { p: [], d: "", m: false });
  return search.u[0];
}

test("posts.tf: a search for the item by defindex, quality, craftable and killstreak tier (one weapon defindex for every tier)", async () => {
  assert.deepEqual(await postsTfItem("Strange Professional Killstreak Rocket Launcher"), { defindex: 205, quality: 11, craftable: true, killstreak: 3 });
  assert.deepEqual(await postsTfItem("Non-Craftable Team Captain"), { defindex: 378, quality: 6, craftable: false });
  assert.deepEqual(await postsTfItem("Strange Australium Rocket Launcher"), { defindex: 205, quality: 11, craftable: true, australium: true });
});

test("posts.tf: an Unusual's effect number and spells; paint only on a non-Unusual (by name)", async () => {
  const known = { knownPaintName: "Pink as Hell", knownSpellName: "Exorcism" };
  assert.deepEqual(await postsTfItem("Strange Team Captain", known), { defindex: 378, quality: 11, craftable: true, paint: "Pink as Hell", spells: ["Exorcism"] });
  assert.deepEqual(await postsTfItem("Unusual Team Captain", { knownEffectName: "Burning Flames", ...known }), {
    defindex: 378,
    quality: 5,
    craftable: true,
    effect: 13,
    spells: ["Exorcism"],
  });
});

test("posts.tf: an Unusual whose effect is unknown searches every effect, and says so", async () => {
  const item = { ...buildItemIdentity("Unusual Team Captain", null), defindex: 378 };
  const links = linksFor(item);
  assert.deepEqual(postsTfSearch(hrefFor(links, POSTS_TF)).u[0], { defindex: 378, quality: 5, craftable: true });
  assert.equal(effectUnknownFor(links, POSTS_TF), true);
});

test("posts.tf: without the defindex (no Steam Web API key), the 'needs a key' state, never marked effect-unknown", async () => {
  const links = linksFor(buildItemIdentity("Unusual Team Captain", null));
  assert.deepEqual(links[POSTS_TF], { state: LINK_STATES.NEEDS_KEY });
  assert.equal(needsKeyFor(links, POSTS_TF), true);
  assert.equal(hrefFor(links, POSTS_TF), null);
  assert.equal(effectUnknownFor(links, POSTS_TF), false);
});

test("posts.tf: a plain Strangifier is an 'any Strangifier' search; a targeted one too (posts.tf has no target filter)", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Rocket Launcher Strangifier");
  assert.equal(schemaNameOf(itemIdentity), "Strangifier");
  assert.deepEqual(postsTfSearch(hrefFor(linksFor({ ...itemIdentity, defindex: 6522 }), POSTS_TF)).u[0], { defindex: 6522, quality: 6, craftable: true });
});

test("posts.tf: no link for Kits, Fabricators, skins, War Paints, Chemistry Sets or Unusualifiers (the user's check)", async () => {
  for (const name of [
    "Professional Killstreak Conniver's Kunai Kit",
    "Professional Killstreak Rocket Launcher Kit Fabricator",
    "Strange Necromanced Machina (Factory New)",
    "Neo Tokyo War Paint (Field-Tested)",
    "Professor Speks Strangifier Chemistry Set Series #2",
    "Unusual Taunt: The Bunnyhopper Unusualifier",
  ]) {
    const { itemIdentity } = await resolveStatsAndClassifieds(name);
    assert.deepEqual(linksFor({ ...itemIdentity, defindex: 1 })[POSTS_TF], { state: LINK_STATES.NONE }, name);
  }
});

test("schemaNameOf: a regular item's or target tool's name; nothing for the kinds posts.tf doesn't search", async () => {
  assert.equal(schemaNameOf((await resolveStatsAndClassifieds("Strange Festivized Professional Killstreak Australium Rocket Launcher")).itemIdentity), "Rocket Launcher");
  assert.equal(schemaNameOf((await resolveStatsAndClassifieds("Professional Killstreak Conniver's Kunai Kit")).itemIdentity), null);
  assert.equal(schemaNameOf(null), null);
});

test("posts.tf: no item identity, no link", () => {
  assert.deepEqual(linksFor(null)[POSTS_TF], { state: LINK_STATES.NONE });
});

// --- backpack.tf and next.backpack.tf stats pages ---------------------------------

const BP_STATS = DESTINATIONS.BACKPACK_TF_STATS;
const NEXT_STATS = DESTINATIONS.NEXT_BACKPACK_TF_STATS;

async function statsHrefs(itemName, known = {}) {
  const links = linksFor((await resolveStatsAndClassifieds(itemName, known)).itemIdentity);
  return [hrefFor(links, BP_STATS), hrefFor(links, NEXT_STATS)];
}

test("stats pages: one row per kind of item, both sites", async () => {
  const bp = (path) => `https://backpack.tf/stats/${path}`;
  const next = (rest) => `https://next.backpack.tf/stats${rest}`;
  const rows = [
    ["Strange Voodoo Juju", {}, bp("Strange/Voodoo%20Juju/Tradable/Craftable"), next("/Strange/Voodoo%20Juju/Tradable/Craftable")],
    ["Non-Craftable Collector's Machina", {}, bp("Collector's/Machina/Tradable/Non-Craftable"), next("/Collector's/Machina/Tradable/Non-Craftable")],
    // Confirmed live (2026-12-14): Festivized has its own page on both sites.
    [
      "Strange Festivized Professional Killstreak Rocket Launcher",
      {},
      bp("Strange/Festivized%20Professional%20Killstreak%20Rocket%20Launcher/Tradable/Craftable"),
      next("/Strange/Festivized%20Professional%20Killstreak%20Rocket%20Launcher/Tradable/Craftable"),
    ],
    // #74: next.backpack.tf needs the bare weapon plus australium=true.
    ["Strange Australium Rocket Launcher", {}, bp("Strange/Australium%20Rocket%20Launcher/Tradable/Craftable"), next("?item=Rocket+Launcher&quality=Strange&australium=true")],
    ["Unusual Team Captain", { knownEffectName: "Burning Flames" }, bp("Unusual/Team%20Captain/Tradable/Craftable/13"), next("/Unusual/Team%20Captain/Tradable/Craftable/13")],
    [
      "Strange Necromanced Machina (Factory New)",
      {},
      bp("Strange/Necromanced%20%7C%20Machina%20(Factory%20New)/Tradable/Craftable"),
      next("?item=Machina&quality=Strange&texture=Necromanced&wearTier=Factory+New"),
    ],
    // Confirmed live (2026-12-14): next.backpack.tf narrows a skin by its tier.
    [
      "Warhawk Rocket Launcher (Factory New)",
      { knownKillstreakTier: 3 },
      bp("Decorated%20Weapon/Warhawk%20%7C%20Rocket%20Launcher%20(Factory%20New)/Tradable/Craftable"),
      next("?item=Rocket+Launcher&quality=15&texture=Warhawk&wearTier=Factory+New&killstreakTier=3"),
    ],
    [
      "Dragon Slayer War Paint (Factory New)",
      {},
      bp("Decorated%20Weapon/Dragon%20Slayer%20%7C%20War%20Paint%20(Factory%20New)/Tradable/Craftable"),
      next("?item=War+Paint&quality=Decorated+Weapon&wearTier=Factory+New&texture=Dragon+Slayer"),
    ],
    [
      "Professional Killstreak Rocket Launcher Kit",
      {},
      bp("Unique/Professional%20Killstreak%20Kit/Tradable/Non-Craftable/3-205"),
      next("?item=Kit&quality=Unique&killstreakTier=3&craftable=false&priceindex=3-205"),
    ],
    ["Killstreak Rocket Launcher Kit", {}, bp("Unique/Killstreak%20Kit/Tradable/Non-Craftable/1-205"), next("?item=Kit&quality=Unique&killstreakTier=1&craftable=false&priceindex=1-205")],
    [
      "Professional Killstreak Rocket Launcher Kit Fabricator",
      {},
      bp("Unique/Fabricator/Tradable/Craftable/6526-6-205"),
      next("/Unique/Fabricator/Tradable/Craftable/6526-6-205"),
    ],
    ["Non-Craftable Righteous Bison Strangifier", {}, bp("Unique/Strangifier/Tradable/Non-Craftable/40"), next("/Unique/Strangifier/Tradable/Non-Craftable/40")],
    // Confirmed live (2026-12-14 classic; next through scrap.tf's item card).
    [
      "Non-Craftable Unusual Taunt: The Bunnyhopper Unusualifier",
      {},
      bp("Unusual/Unusualifier/Tradable/Non-Craftable/30920"),
      next("?item=Unusualifier&quality=Unusual&craftable=false&priceindex=30920"),
    ],
  ];
  for (const [name, known, expectedBp, expectedNext] of rows) {
    assert.deepEqual(await statsHrefs(name, known), [expectedBp, expectedNext], name);
  }
});

test("stats pages: an Unusual whose effect number is unknown gets the page of every effect, and says so (not for a skin, whose page has no effect)", () => {
  const links = linksFor(buildItemIdentity("Unusual Team Captain", null));
  assert.equal(hrefFor(links, BP_STATS), "https://backpack.tf/stats/Unusual/Team%20Captain/Tradable/Craftable");
  assert.equal(effectUnknownFor(links, BP_STATS), true);
  assert.equal(effectUnknownFor(links, NEXT_STATS), true);

  const skin = { ...buildItemIdentity("Necromanced Machina (Factory New)", null), kind: ITEM_KINDS.DECORATED_WEAPON, name: "Machina", skin: "Necromanced", quality: "Unusual" };
  assert.equal(effectUnknownFor(linksFor(skin), BP_STATS), false);
});

test("stats pages: Unusual over Strange for a skin or War Paint", () => {
  const warPaint = { ...buildItemIdentity("x", null), kind: ITEM_KINDS.WAR_PAINT, skin: "Neo Tokyo", wear: "Field-Tested", quality: "Unusual", isStrange: true };
  assert.equal(hrefFor(linksFor(warPaint), BP_STATS), "https://backpack.tf/stats/Unusual/Neo%20Tokyo%20%7C%20War%20Paint%20(Field-Tested)/Tradable/Craftable");
  assert.equal(new URL(hrefFor(linksFor(warPaint), NEXT_STATS)).searchParams.get("quality"), "Unusual");
  assert.equal(new URL(hrefFor(linksFor({ ...warPaint, quality: "Unique" }), NEXT_STATS)).searchParams.get("quality"), "Strange");
});

test("stats pages: a Kit, Fabricator, Strangifier or a taunt's Unusualifier without its target's defindex needs a key", () => {
  for (const kind of [ITEM_KINDS.KILLSTREAK_KIT, ITEM_KINDS.FABRICATOR, ITEM_KINDS.TARGET_TOOL, ITEM_KINDS.UNUSUALIFIER]) {
    const item = { ...buildItemIdentity("x", null), kind, name: "Strangifier", targetItem: "Rocket Launcher", killstreakTier: 3, quality: "Unique" };
    const links = linksFor(item);
    assert.equal(needsKeyFor(links, BP_STATS), true, kind);
    assert.equal(needsKeyFor(links, NEXT_STATS), true, kind);
  }
});

// Steam, stntrading.eu, gladiator.tf, pricedb.io and the snapshot name an
// Unusualifier after its taunt; there's no "Unusual Unusualifier" page.
test("an Unusualifier whose taunt isn't known: the destinations named after the taunt need a key, the rest search every Unusualifier", () => {
  const links = linksFor(buildItemIdentity("Non-Craftable Unusual Unusualifier", null));
  for (const destination of [DESTINATIONS.STEAM_MARKET, DESTINATIONS.STN_TRADING, DESTINATIONS.GLADIATOR, DESTINATIONS.PRICEDB, DESTINATIONS.NEXT_BACKPACK_TF_SNAPSHOT]) {
    assert.equal(needsKeyFor(links, destination), true, destination);
  }
  assert.equal(links[DESTINATIONS.POSTS_TF].state, LINK_STATES.NONE);
  assert.equal(hrefFor(links, DESTINATIONS.MANNCO_STORE), "https://mannco.store/tf2?search=Unusualifier");
  assert.equal(hrefFor(links, DESTINATIONS.MARKETPLACE), "https://marketplace.tf/browse/tf2?sterm=Unusualifier");
  for (const entry of Object.values(links)) assert.notEqual(entry.effectUnknown, true);

  const withTaunt = linksFor(buildItemIdentity("Non-Craftable Unusual Taunt: The Bunnyhopper Unusualifier", null));
  assert.equal(needsKeyFor(withTaunt, DESTINATIONS.STN_TRADING), false);
  assert.match(hrefFor(withTaunt, DESTINATIONS.GLADIATOR), /Taunt%3A\+The\+Bunnyhopper\+Unusualifier$/);
});

test("stats pages: an Unusualifier whose taunt isn't known gets every Unusualifier's page; a tier 1 Fabricator (no known page) none", () => {
  const bare = linksFor({ ...buildItemIdentity("Non-Craftable Unusual Unusualifier", null) });
  assert.equal(hrefFor(bare, BP_STATS), "https://backpack.tf/stats/Unusual/Unusualifier/Tradable/Non-Craftable");
  const fabricator = { ...buildItemIdentity("x", null), kind: ITEM_KINDS.FABRICATOR, targetItem: "Rocket Launcher", killstreakTier: 1, targetDefindex: 205 };
  assert.deepEqual(linksFor(fabricator)[BP_STATS], { state: LINK_STATES.NONE });
});

test("targetNameOf: the target item of a Kit, Fabricator, Strangifier or Unusualifier; the resolver looks its defindex up", async () => {
  const kit = (await resolveStatsAndClassifieds("Professional Killstreak Rocket Launcher Kit")).itemIdentity;
  assert.equal(targetNameOf(kit), "Rocket Launcher");
  assert.equal(kit.targetDefindex, 205);
  const unusualifier = (await resolveStatsAndClassifieds("Unusual Taunt: The Bunnyhopper Unusualifier")).itemIdentity;
  assert.equal(targetNameOf(unusualifier), "Taunt: The Bunnyhopper");
  assert.equal(unusualifier.targetDefindex, 30920);
  const plain = (await resolveStatsAndClassifieds("Strange Rocket Launcher")).itemIdentity;
  assert.equal(targetNameOf(plain), null);
  assert.equal(plain.targetDefindex, null);
  assert.equal(targetNameOf(buildItemIdentity("Unusual Unusualifier", null)), null);
});

// The cases the old per-kind stats builders were tested on, as identities.
const statsIdentity = (fields) => ({ ...buildItemIdentity("x", null), ...fields });
const statsOf = (fields) => {
  const links = linksFor(statsIdentity(fields));
  return [hrefFor(links, BP_STATS), hrefFor(links, NEXT_STATS)];
};

test("stats pages: a skin without a known wear leaves it out on both sites; next.backpack.tf says 'Unusual' for an Unusual one", () => {
  const skin = { kind: ITEM_KINDS.DECORATED_WEAPON, name: "Black Box", skin: "Necromanced", wear: null, quality: "Unique" };
  const [classic, next] = statsOf(skin);
  assert.equal(classic, "https://backpack.tf/stats/Decorated%20Weapon/Necromanced%20%7C%20Black%20Box/Tradable/Craftable");
  assert.equal(new URL(next).searchParams.has("wearTier"), false);
  assert.equal(new URL(statsOf({ ...skin, quality: "Unusual", isStrange: true })[1]).searchParams.get("quality"), "Unusual");
});

test("stats pages: War Paint quality and craftability", () => {
  const warPaint = { kind: ITEM_KINDS.WAR_PAINT, skin: "Dragon Slayer", wear: "Factory New", quality: "Strange", isStrange: true, isNonCraftable: true };
  assert.deepEqual(statsOf(warPaint), [
    "https://backpack.tf/stats/Strange/Dragon%20Slayer%20%7C%20War%20Paint%20(Factory%20New)/Tradable/Non-Craftable",
    "https://next.backpack.tf/stats?item=War+Paint&quality=Strange&wearTier=Factory+New&texture=Dragon+Slayer",
  ]);
});

test("stats pages: a Specialized Kit and Fabricator; a Fabricator keeps its own craftability (a Kit is always Non-Craftable)", () => {
  const kit = { kind: ITEM_KINDS.KILLSTREAK_KIT, targetItem: "Machina", killstreakTier: 2, targetDefindex: 200, isNonCraftable: false };
  assert.equal(statsOf(kit)[0], "https://backpack.tf/stats/Unique/Specialized%20Killstreak%20Kit/Tradable/Non-Craftable/2-200");
  const fabricator = { kind: ITEM_KINDS.FABRICATOR, targetItem: "Machina", killstreakTier: 2, targetDefindex: 200, isNonCraftable: true };
  assert.equal(statsOf(fabricator)[0], "https://backpack.tf/stats/Unique/Fabricator/Tradable/Non-Craftable/6523-6-200");
});

test("stats pages: an Unusual with no effect at all has no number at the end", () => {
  const [classic] = statsOf({ name: "Horseless Headless Horsemann's Headtaker", quality: "Unusual", effectNumber: null });
  assert.equal(classic, "https://backpack.tf/stats/Unusual/Horseless%20Headless%20Horsemann's%20Headtaker/Tradable/Craftable");
});

test("stats pages: no item identity, no link", () => {
  assert.deepEqual(linksFor(null)[BP_STATS], { state: LINK_STATES.NONE });
  assert.deepEqual(linksFor(null)[NEXT_STATS], { state: LINK_STATES.NONE });
});

// --- backpack.tf and next.backpack.tf classifieds ---------------------------------

const BP_CLASSIFIEDS = DESTINATIONS.BACKPACK_TF_CLASSIFIEDS;
const NEXT_CLASSIFIEDS = DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS;

async function classifiedsHrefs(itemName, known = {}, settings = {}) {
  const links = linksFor((await resolveStatsAndClassifieds(itemName, known)).itemIdentity, settings);
  return [hrefFor(links, BP_CLASSIFIEDS), hrefFor(links, NEXT_CLASSIFIEDS)];
}
const classifiedsOf = (fields, settings = {}) => {
  const links = linksFor(statsIdentity(fields), settings);
  return [hrefFor(links, BP_CLASSIFIEDS), hrefFor(links, NEXT_CLASSIFIEDS)];
};
const paramsOf = (href) => Object.fromEntries(new URL(href).searchParams);

test("classifieds: one row per kind of item, both sites", async () => {
  const bp = (query) => `https://backpack.tf/classifieds?${query}`;
  const next = (query) => `https://next.backpack.tf/classifieds?${query}`;
  const rows = [
    [
      "Strange Team Captain",
      { knownPaintName: "A Color Similar to Slate", knownSpellName: "Exorcism" },
      bp("item=Team+Captain&quality=11&tradable=1&craftable=1&australium=-1&killstreak_tier=0&spell=Exorcism&paint=3100495"),
      next(
        "itemName=Team+Captain&quality=11&tradable=1&craftable=1&australium=0&killstreakTier=0&festivized=0&particle=none&texture=none&spell=weapon-SPELL%3A+Halloween+death+ghosts&paint=5052",
      ),
    ],
    [
      "Unusual Team Captain",
      { knownEffectName: "Burning Flames" },
      bp("item=Team+Captain&quality=5&tradable=1&craftable=1&australium=-1&killstreak_tier=0&particle=13&spell=None"),
      next("itemName=Team+Captain&quality=5&tradable=1&craftable=1&australium=0&killstreakTier=0&festivized=0&particle=13&texture=none&spell=none"),
    ],
    [
      "Mann Co. Supply Crate Series #26",
      {},
      bp("item=Mann+Co.+Supply+Crate&quality=6&tradable=1&craftable=1&australium=-1&killstreak_tier=0&numeric=crate&value=26&low=26&spell=None"),
      next(
        "itemName=Mann+Co.+Supply+Crate&quality=6&tradable=1&craftable=1&australium=0&killstreakTier=0&festivized=0&particle=none&texture=none&spell=none&paint=none&crateSeries=26",
      ),
    ],
    [
      "Strange Necromanced Black Box (Factory New)",
      {},
      bp("item=Black+Box&quality=11&tradable=1&craftable=1&australium=-1&killstreak_tier=0&texture=297&wear=1&texture_name=Necromanced&wear_tier=1&spell=None"),
      next("itemName=Black+Box&quality=11&tradable=1&craftable=1&texture=297&wearTier=1&killstreakTier=0&particle=none&festivized=0&australium=0&spell=none"),
    ],
    [
      "Dragon Slayer War Paint (Factory New)",
      {},
      bp("item=War+Paint&quality=15&tradable=1&craftable=1&texture_name=Dragon+Slayer&wear=Factory+New&australium=-1&killstreak_tier=0"),
      next("itemName=War+Paint&quality=15&texture=390&wearTier=1&particle=none"),
    ],
    [
      "Professional Killstreak Rocket Launcher Kit",
      {},
      bp("item=Rocket+Launcher&quality=6&tradable=1&craftable=-1&australium=-1&killstreak_tier=3&item_type=target"),
      next("itemName=Kit&quality=6&targetItem=Rocket+Launcher&killstreakTier=3"),
    ],
    // Confirmed live (2026-12-14): craftable=1 lists the Fabricators.
    [
      "Professional Killstreak Rocket Launcher Kit Fabricator",
      {},
      bp("item=Rocket+Launcher&quality=6&tradable=1&craftable=1&australium=-1&killstreak_tier=3&item_type=target"),
      next("itemName=Fabricator&quality=6&targetItem=Rocket+Launcher&killstreakTier=3"),
    ],
    // Confirmed live on next.backpack.tf (through scrap.tf's item card).
    [
      "Non-Craftable Unusual Taunt: The Bunnyhopper Unusualifier",
      {},
      bp("item=Unusualifier&quality=5&tradable=1&craftable=-1&australium=-1&killstreak_tier=0&spell=None"),
      next(
        "itemName=Unusualifier&quality=5&tradable=1&craftable=0&australium=0&killstreakTier=0&festivized=0&particle=none&texture=none&targetItem=Taunt%3A+The+Bunnyhopper&spell=none&paint=none",
      ),
    ],
  ];
  for (const [name, known, expectedBp, expectedNext] of rows) {
    assert.deepEqual(await classifiedsHrefs(name, known), [expectedBp, expectedNext], name);
  }
});

test("classifieds: an Unusual's killstreak tier is the tier filter, not words in the item name", async () => {
  const [classic, next] = await classifiedsHrefs("Unusual Professional Killstreak Rocket Launcher", { knownEffectId: 13 });
  assert.equal(paramsOf(classic).item, "Rocket Launcher");
  assert.equal(paramsOf(classic).killstreak_tier, "3");
  assert.equal(paramsOf(next).itemName, "Rocket Launcher");
  assert.equal(paramsOf(next).killstreakTier, "3");
});

test("classifieds: an Unusual whose effect number is unknown searches every effect (no particle on either site), and says so", () => {
  for (const effectName of [null, "Some Unknown Effect"]) {
    const links = linksFor(statsIdentity({ name: "Team Captain", quality: "Unusual", effectName, effectNumber: null }));
    for (const destination of [BP_CLASSIFIEDS, NEXT_CLASSIFIEDS]) {
      assert.equal(paramsOf(hrefFor(links, destination)).particle, undefined, `${destination} ${effectName}`);
      assert.equal(effectUnknownFor(links, destination), true, `${destination} ${effectName}`);
    }
  }
});

test("classifieds: a skin or War Paint filters by its effect too, so an unknown one is flagged (unlike the stats pages)", () => {
  const skin = { kind: ITEM_KINDS.DECORATED_WEAPON, name: "Black Box", skin: "Necromanced", skinNumber: 297, wear: "Factory New", quality: "Unusual" };
  const links = linksFor(statsIdentity(skin));
  assert.equal(effectUnknownFor(links, BP_CLASSIFIEDS), true);
  assert.equal(effectUnknownFor(links, NEXT_CLASSIFIEDS), true);
  assert.equal(paramsOf(hrefFor(links, NEXT_CLASSIFIEDS)).particle, undefined);
});

test("classifieds: an Unusual War Paint is quality Unusual with its effect; Strange is quality Strange", () => {
  const warPaint = { kind: ITEM_KINDS.WAR_PAINT, skin: "Neo Tokyo", skinNumber: 214, wear: "Field-Tested", quality: "Unusual", effectName: "Burning Flames", effectNumber: 13, isStrange: true };
  const [classic, next] = classifiedsOf(warPaint);
  assert.deepEqual([paramsOf(classic).quality, paramsOf(classic).particle], ["5", "13"]);
  assert.deepEqual([paramsOf(next).quality, paramsOf(next).particle, paramsOf(next).wearTier], ["5", "13", "3"]);
  const strange = classifiedsOf({ ...warPaint, quality: "Unique", effectName: null, effectNumber: null });
  assert.equal(paramsOf(strange[0]).quality, "11");
  assert.equal(paramsOf(strange[0]).particle, undefined);
  assert.equal(paramsOf(strange[1]).particle, "none");
});

test("classifieds: a skin keeps its own craftability, its spell, and never a paint filter", () => {
  const skin = { kind: ITEM_KINDS.DECORATED_WEAPON, name: "Rocket Launcher", skin: "Warhawk", skinNumber: 80, wear: "Factory New", quality: "Unique", isNonCraftable: true, spell: "Exorcism", paint: "A Color Similar to Slate" };
  const [classic, next] = classifiedsOf(skin);
  assert.equal(paramsOf(classic).craftable, "-1");
  assert.equal(paramsOf(next).craftable, "0");
  assert.equal(paramsOf(classic).spell, "Exorcism");
  assert.equal(paramsOf(next).spell, "weapon-SPELL: Halloween death ghosts");
  assert.equal(paramsOf(classic).paint, undefined);
  assert.equal(paramsOf(next).paint, undefined);
});

test("classifieds: a Kit is always craftable=-1, a Non-Craftable Fabricator -1 too; next.backpack.tf sends neither", () => {
  const kit = { kind: ITEM_KINDS.KILLSTREAK_KIT, targetItem: "Machina", killstreakTier: 2, isNonCraftable: false };
  assert.equal(paramsOf(classifiedsOf(kit)[0]).craftable, "-1");
  const fabricator = { kind: ITEM_KINDS.FABRICATOR, targetItem: "Machina", killstreakTier: 2, isNonCraftable: true };
  const [classic, next] = classifiedsOf(fabricator);
  assert.equal(paramsOf(classic).craftable, "-1");
  assert.equal(paramsOf(next).craftable, undefined);
});

test("classifieds: a Kit or Fabricator without its target or tier gets no link", () => {
  for (const kind of [ITEM_KINDS.KILLSTREAK_KIT, ITEM_KINDS.FABRICATOR]) {
    const links = linksFor(statsIdentity({ kind, targetItem: null, killstreakTier: 3 }));
    assert.deepEqual(links[BP_CLASSIFIEDS], { state: LINK_STATES.NONE }, kind);
    assert.deepEqual(links[NEXT_CLASSIFIEDS], { state: LINK_STATES.NONE }, kind);
  }
});

test("classifieds: sheen and killstreaker by id, turned off by the setting", async () => {
  const known = { knownSheenName: "Hot Rod", knownKillstreakerName: "Incinerator" };
  for (const name of ["Professional Killstreak Rocket Launcher", "Professional Killstreak Rocket Launcher Kit"]) {
    const [classic, next] = await classifiedsHrefs(name, known);
    assert.deepEqual([paramsOf(classic).sheen, paramsOf(classic).killstreaker], ["7", "2007"], name);
    assert.deepEqual([paramsOf(next).sheen, paramsOf(next).killstreaker], ["7", "2007"], name);
    const [classicOff, nextOff] = await classifiedsHrefs(name, known, { sheenKillstreakerFilter: false });
    assert.equal(paramsOf(classicOff).sheen, undefined, name);
    assert.equal(paramsOf(nextOff).killstreaker, undefined, name);
  }
});

test("classifieds: a Paint Can is its own paint; an Unusual never filters by paint", async () => {
  const [classic, next] = await classifiedsHrefs("A Color Similar to Slate");
  assert.equal(paramsOf(classic).paint, "3100495");
  assert.equal(paramsOf(next).paint, "5052");
  const [, unusualNext] = classifiedsOf({ name: "Team Captain", quality: "Unusual", effectNumber: 13, paint: "A Color Similar to Slate" });
  assert.equal(paramsOf(unusualNext).paint, undefined);
});

test("classifieds: an unknown Festivized leaves next.backpack.tf's filter out", () => {
  const [, next] = classifiedsOf({ name: "Rocket Launcher", quality: "Strange", isFestivized: null });
  assert.equal(paramsOf(next).festivized, undefined);
  assert.equal(paramsOf(classifiedsOf({ name: "Rocket Launcher", quality: "Strange", isFestivized: true })[1]).festivized, "1");
});

test("classifieds: no item identity, no link", () => {
  assert.deepEqual(linksFor(null)[BP_CLASSIFIEDS], { state: LINK_STATES.NONE });
  assert.deepEqual(linksFor(null)[NEXT_CLASSIFIEDS], { state: LINK_STATES.NONE });
});

test("classifieds: a skin or War Paint whose wear or paint kit number isn't known leaves that filter out", () => {
  const skin = { kind: ITEM_KINDS.DECORATED_WEAPON, name: "Black Box", skin: "Necromanced", skinNumber: 297, wear: null, quality: "Unique" };
  const [classic, next] = classifiedsOf(skin);
  assert.equal(paramsOf(classic).texture, "297");
  assert.equal(paramsOf(classic).wear, undefined);
  assert.equal(paramsOf(classic).wear_tier, undefined);
  assert.equal(paramsOf(next).wearTier, undefined);

  const [classicNoKit, nextNoKit] = classifiedsOf({ ...skin, skinNumber: null, wear: "Battle Scarred" });
  assert.equal(paramsOf(classicNoKit).texture, undefined);
  assert.equal(paramsOf(classicNoKit).texture_name, "Necromanced");
  assert.equal(paramsOf(classicNoKit).wear_tier, "5");
  assert.equal(paramsOf(nextNoKit).texture, undefined);

  const warPaint = { kind: ITEM_KINDS.WAR_PAINT, skin: "Dragon Slayer", skinNumber: null, wear: "Factory New", quality: "Unique" };
  assert.equal(paramsOf(classifiedsOf(warPaint)[1]).texture, undefined);
  assert.equal(paramsOf(classifiedsOf(warPaint)[1]).wearTier, "1");
});

test("classifieds: a skin carries its killstreak tier, sheen, killstreaker, effect and Festivized onto both sites", () => {
  const skin = {
    kind: ITEM_KINDS.DECORATED_WEAPON,
    name: "Iron Bomber",
    skin: "Star Crossed",
    skinNumber: 208,
    wear: "Factory New",
    quality: "Unusual",
    isStrange: true,
    effectName: "Hot",
    effectNumber: 701,
    killstreakTier: 3,
    sheen: "Team Shine",
    killstreaker: "Fire Horns",
    isFestivized: true,
  };
  const [classic, next] = classifiedsOf(skin);
  assert.deepEqual(
    ["quality", "killstreak_tier", "sheen", "killstreaker", "particle"].map((key) => paramsOf(classic)[key]),
    ["5", "3", "1", "2002", "701"]
  );
  assert.deepEqual(
    ["quality", "killstreakTier", "sheen", "killstreaker", "particle", "festivized"].map((key) => paramsOf(next)[key]),
    ["5", "3", "1", "2002", "701", "1"]
  );
});

// --- "The" (takesThe) ------------------------------------------------------
// Confirmed live 2026-12-15 for "The Team Captain": Steam Market and the
// snapshot page need "The"; pricedb.io finds nothing with it; gladiator.tf
// names the item without it; stntrading.eu takes either and names it with it;
// mannco.store's quality filter keeps Unusuals out of the bare-name search.

const SNAPSHOT = DESTINATIONS.NEXT_BACKPACK_TF_SNAPSHOT;
const snapshot = (name) => `https://next.backpack.tf/classifieds/snapshots/${encodeURIComponent(name)}`;
const listingOf = (name) => `https://steamcommunity.com/market/listings/440/${encodeURIComponent(name)}`;

test("takesThe: a name that says 'The' takes it, and its market name keeps it", () => {
  const item = buildItemIdentity("The Team Captain", null);
  assert.equal(item.takesThe, true);
  assert.equal(item.name, "Team Captain");
  assert.equal(item.marketName, "The Team Captain");
});

test("takesThe: a bare name alone can't tell, unless the page's shown name settles it", () => {
  assert.equal(buildItemIdentity("Team Captain", null).takesThe, null);
  assert.equal(buildItemIdentity("Team Captain", null, { shownName: "The Team Captain" }).takesThe, true);
  assert.equal(buildItemIdentity("Team Captain", null, { shownName: "The Team Captain" }).marketName, "The Team Captain");
  assert.equal(buildItemIdentity("Team Captain", null, { shownName: "  Team Captain\n" }).takesThe, false);
  // Non-Craftable in front of the shown name doesn't hide its "The".
  assert.equal(buildItemIdentity("Non-Craftable Team Captain", null, { shownName: "Non-Craftable The Team Captain" }).takesThe, true);
  // A heading still showing the previous item never leaks in.
  assert.equal(buildItemIdentity("Team Captain", null, { shownName: "The Sub Zero Suit" }).takesThe, null);
});

test("takesThe: a name with a word in front never takes 'The'", () => {
  assert.equal(buildItemIdentity("Strange Team Captain", null).takesThe, false);
  assert.equal(buildItemIdentity("Unusual Team Captain", null).takesThe, false);
});

test("takesThe: the resolver asks the schema when the page can't tell", async () => {
  const allFather = (await resolveStatsAndClassifieds("All-Father")).itemIdentity;
  assert.equal(allFather.takesThe, true);
  assert.equal(allFather.marketName, "The All-Father");
  assert.equal((await resolveStatsAndClassifieds("Rocket Launcher")).itemIdentity.takesThe, false);
  // The page's own name wins over the schema.
  assert.equal((await resolveStatsAndClassifieds("Team Captain", { shownName: "The Team Captain" })).itemIdentity.takesThe, true);
});

test("settleTakesThe: settles only a still-unknown fact, and only from an exact name", () => {
  const unknown = buildItemIdentity("Team Captain", null);
  assert.equal(settleTakesThe(unknown, "The Team Captain").marketName, "The Team Captain");
  assert.equal(settleTakesThe(unknown, "The Sub Zero Suit"), unknown);
  const known = buildItemIdentity("Team Captain", null, { shownName: "Team Captain" });
  assert.equal(settleTakesThe(known, "The Team Captain"), known);
});

test("Steam Market: 'The' when the item takes it; the key hint while that's unknown", () => {
  assert.equal(hrefFor(linksFor(buildItemIdentity("The Team Captain", null)), STEAM_MARKET), listingOf("The Team Captain"));
  const unknown = linksFor(buildItemIdentity("Team Captain", null));
  assert.equal(needsKeyFor(unknown, STEAM_MARKET), true);
  assert.equal(hrefFor(unknown, STEAM_MARKET), null);
});

test("snapshot: the community name, with 'The' for an item that takes it (confirmed live: The Sub Zero Suit)", () => {
  assert.equal(hrefFor(linksFor(buildItemIdentity("The Team Captain", null)), SNAPSHOT), snapshot("The Team Captain"));
  assert.equal(hrefFor(linksFor(buildItemIdentity("Team Captain", null, { shownName: "Team Captain" })), SNAPSHOT), snapshot("Team Captain"));
  assert.equal(hrefFor(linksFor(buildItemIdentity("Strange Team Captain", null)), SNAPSHOT), snapshot("Strange Team Captain"));
  assert.equal(needsKeyFor(linksFor(buildItemIdentity("Team Captain", null)), SNAPSHOT), true);
});

test("snapshot: an Unusual's effect takes the place of 'Unusual' (confirmed live: Orbiting Planets Train of Thought)", async () => {
  const { itemIdentity } = await resolveStatsAndClassifieds("Unusual Team Captain", { knownEffectName: "Burning Flames" });
  assert.equal(hrefFor(linksFor(itemIdentity), SNAPSHOT), snapshot("Burning Flames Team Captain"));
});

test("REGRESSION: pricedb.io and gladiator.tf search without 'The' (pricedb.io found nothing for 'The Team Captain' from a Steam or mannco.store page)", () => {
  const links = linksFor(buildItemIdentity("The Team Captain", null));
  assert.equal(searchNameFor(links, DESTINATIONS.PRICEDB), "Team Captain");
  assert.equal(hrefFor(links, DESTINATIONS.GLADIATOR), "https://gladiator.tf/sales?item=Team+Captain");
});

test("stntrading.eu takes 'The' when known, and the bare name (never the key hint) when unknown", () => {
  assert.equal(hrefFor(linksFor(buildItemIdentity("The Team Captain", null)), STN), "https://stntrading.eu/item/tf2/The+Team+Captain");
  assert.equal(hrefFor(linksFor(buildItemIdentity("Team Captain", null)), STN), "https://stntrading.eu/item/tf2/Team+Captain");
});

test("mannco.store and marketplace.tf search the bare name whether or not the item takes 'The'", () => {
  const links = linksFor(buildItemIdentity("The Team Captain", null));
  assert.match(hrefFor(links, MANNCO), /[?&]search=Team\+Captain&quality=Unique/);
  assert.match(hrefFor(links, DESTINATIONS.MARKETPLACE), /[?&]sterm=Team\+Captain$/);
});

// --- Strange tracking on another quality ----------------------------------------
// Confirmed live 2026-12-15 on both backpack.tf versions (Strange Vintage and
// Strange Genuine Camera Beard, Strange Jellyfish Field Lil' Bitey): the
// item keeps its own quality, Strange rides along as the "elevated" quality,
// and Steam lists each as its own item ("Strange Vintage Camera Beard"
// $12.33 next to "Vintage Camera Beard" $1.07).

async function strangeElevatedLinks(itemName, known = {}) {
  const { itemIdentity } = await resolveStatsAndClassifieds(itemName, known);
  return { itemIdentity, links: linksFor(itemIdentity, {}) };
}

test("REGRESSION: Strange Vintage keeps its Vintage quality and is Strange-tracked", async () => {
  const { itemIdentity, links } = await strangeElevatedLinks("Strange Vintage Camera Beard");
  assert.equal(itemIdentity.quality, "Vintage");
  assert.equal(itemIdentity.isStrange, true);
  assert.equal(hrefFor(links, DESTINATIONS.STEAM_MARKET), "https://steamcommunity.com/market/listings/440/Strange%20Vintage%20Camera%20Beard");
  assert.equal(hrefFor(links, DESTINATIONS.GLADIATOR), "https://gladiator.tf/sales?item=Strange+Vintage+Camera+Beard");
  const marketplace = new URL(hrefFor(links, DESTINATIONS.MARKETPLACE));
  assert.equal(marketplace.searchParams.get("squality[]"), "3");
  assert.equal(marketplace.searchParams.get("sstrange"), "1");
});

// stntrading.eu lists neither, but the plain item's page could pass for the
// Strange one, so the link keeps "Strange" and lands on no match.
test("stntrading.eu: Strange Vintage and Strange Genuine keep 'Strange'", async () => {
  assert.equal(await stnHref("Strange Vintage Camera Beard"), stn("Strange+Vintage+Camera+Beard"));
  assert.equal(await stnHref("Strange Genuine Camera Beard"), stn("Strange+Genuine+Camera+Beard"));
  assert.equal(await stnHref("Strange Rocket Launcher"), stn("Strange+Rocket+Launcher"));
});

test("REGRESSION: Strange Vintage's backpack.tf stats and classifieds match backpack.tf's own links", async () => {
  const { links } = await strangeElevatedLinks("Strange Vintage Camera Beard");
  assert.equal(hrefFor(links, DESTINATIONS.BACKPACK_TF_STATS), "https://backpack.tf/stats/Strange%20Vintage/Camera%20Beard/Tradable/Craftable");
  assert.equal(hrefFor(links, DESTINATIONS.NEXT_BACKPACK_TF_STATS), "https://next.backpack.tf/stats?item=Camera+Beard&quality=Vintage&elevatedQuality=Strange");
  const classic = new URL(hrefFor(links, DESTINATIONS.BACKPACK_TF_CLASSIFIEDS));
  assert.equal(classic.searchParams.get("quality"), "3");
  assert.equal(classic.searchParams.get("elevated"), "11");
  const next = new URL(hrefFor(links, DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS));
  assert.equal(next.searchParams.get("quality"), "3");
  assert.equal(next.searchParams.get("elevatedQuality"), "11");
});

test("REGRESSION: a Strange Unusual's stats pages carry Strange and the effect number", async () => {
  const { links } = await strangeElevatedLinks("Strange Unusual Lil' Bitey", { knownEffectName: "Jellyfish Field", knownEffectId: 281 });
  assert.equal(hrefFor(links, DESTINATIONS.BACKPACK_TF_STATS), "https://backpack.tf/stats/Strange%20Unusual/Lil'%20Bitey/Tradable/Craftable/281");
  assert.equal(
    hrefFor(links, DESTINATIONS.NEXT_BACKPACK_TF_STATS),
    "https://next.backpack.tf/stats?item=Lil%27+Bitey&quality=Unusual&elevatedQuality=Strange&priceindex=281",
  );
  assert.equal(new URL(hrefFor(links, DESTINATIONS.BACKPACK_TF_CLASSIFIEDS)).searchParams.get("elevated"), "11");
});

test("a plain Vintage, a plain Unusual and a Strange-quality item get no elevated Strange", async () => {
  for (const [name, known] of [["Vintage Camera Beard", {}], ["Unusual Lil' Bitey", { knownEffectName: "Jellyfish Field", knownEffectId: 281 }], ["Strange Rocket Launcher", {}]]) {
    const { links } = await strangeElevatedLinks(name, known);
    assert.equal(new URL(hrefFor(links, DESTINATIONS.BACKPACK_TF_CLASSIFIEDS)).searchParams.get("elevated"), null, name);
    assert.equal(new URL(hrefFor(links, DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS)).searchParams.get("elevatedQuality"), null, name);
    assert.doesNotMatch(hrefFor(links, DESTINATIONS.BACKPACK_TF_STATS), /Strange%20(Vintage|Unusual)/, name);
  }
  const { itemIdentity } = await strangeElevatedLinks("Vintage Camera Beard");
  assert.equal(itemIdentity.isStrange, false);
});
