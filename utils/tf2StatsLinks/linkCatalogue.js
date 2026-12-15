/*
@description: The link catalogue (see docs/GLOSSARY.md): turns an item
identity (./itemIdentity.js) into the link for each destination, so every
source site gets the same link for the same item. Pure: it reads only the
identity and the setting it's given, and never asks Steam or storage.

Each destination's entry is a link state: { state: "link", href };
{ state: "lookup", searchName } when the destination's page has to be found
by searching it for that name first (pricedb.io); { state: "needsKey" } when
the link needs something only the TF2 schema has (posts.tf's defindex, the
stats pages' target defindex, whether a bare name takes "The"), which
couldn't be looked up, almost always for lack of a Steam Web API key (the
site decides whether to show the key hint: with a key saved, it's a schema
miss a key won't fix); or { state: "none" } when the destination has nothing
useful for this item. A link or lookup for an
Unusual whose effect isn't known carries effectUnknown: true (it searches
every effect), so the button can say so.

Destinations: mannco.store, stntrading.eu, Steam Community Market,
gladiator.tf, pricedb.io, marketplace.tf, posts.tf, the backpack.tf and
next.backpack.tf stats pages and classifieds searches, and next.backpack.tf's
snapshot page. Every source site gets its links from here, apart from the
exception below.

"The" (confirmed live, 2026-12-15, for "The Team Captain"): Steam Market and
the snapshot page need it; stntrading.eu takes either and names the item with
it; pricedb.io finds nothing with it, gladiator.tf names the item without it;
mannco.store, marketplace.tf and backpack.tf search by the bare name (mannco's
quality filter keeps Unusuals out).

Deliberately not on the catalogue: backpack.tf's own tooltips (next.backpack.tf)
and item popovers (classic backpack.tf) build their gladiator.tf link
(buildGladiatorHref in ./index.js) and pricedb.io search from the name the
page shows. backpack.tf's displayed name already is the community name, while
those readers lack the parts the catalogue would rebuild it from (wear,
Non-Craftable, Strange tracking). Rebuilding it, or resolving the item first,
would be slower and riskier than reading it.
*/
import { ITEM_KINDS } from "./itemIdentity.js";
import { QUALITY_ID_BY_NAME } from "../tf2Quality.js";
import { WEAR_TIER_IDS } from "../warpaints.js";
import { SHEEN_IDS, KILLSTREAKER_IDS, SPELL_IDS, MARKETPLACE_SPELL_SLUGS, findPaintEntry } from "../tf2AttributeIds.js";
import { base64EncodeUtf8, baseBpUrl, baseNextBpUrl } from "./common.js";
import { FABRICATOR_PRICEINDEX_PREFIX_BY_TIER } from "./fabricatorKit.js";
import { KILLSTREAK_TIER_PREFIXES } from "../killstreakTiers.js";

export const DESTINATIONS = Object.freeze({
  MANNCO_STORE: "mannco.store",
  STN_TRADING: "stntrading.eu",
  STEAM_MARKET: "Steam Community Market",
  GLADIATOR: "gladiator.tf",
  PRICEDB: "pricedb.io",
  MARKETPLACE: "marketplace.tf",
  POSTS_TF: "posts.tf",
  BACKPACK_TF_STATS: "backpack.tf stats",
  NEXT_BACKPACK_TF_STATS: "next.backpack.tf stats",
  BACKPACK_TF_CLASSIFIEDS: "backpack.tf classifieds",
  NEXT_BACKPACK_TF_CLASSIFIEDS: "next.backpack.tf classifieds",
  NEXT_BACKPACK_TF_SNAPSHOT: "next.backpack.tf snapshot",
});

export const LINK_STATES = Object.freeze({
  LINK: "link",
  LOOKUP: "lookup",
  NEEDS_KEY: "needsKey",
  NONE: "none",
});

const NO_LINK = Object.freeze({ state: LINK_STATES.NONE });
const NEEDS_KEY = Object.freeze({ state: LINK_STATES.NEEDS_KEY });

// --- mannco.store -------------------------------------------------------------
// The filtered search https://mannco.store/tf2?search=...&quality=...&festivized=
// ...&killstreak=...&warpaints=...&sheen=...&killstreaker=...&paint=...&effect=...
// (parameter names and values confirmed live). festivized, killstreak and
// warpaints take an explicit "none" value; sheen, killstreaker, paint and effect
// are only ever sent with a value.

const MANNCO_STORE_SEARCH = "https://mannco.store/tf2";
const MANNCO_STORE_KILLSTREAK = { 0: "No", 1: "Killstreak", 2: "Specialized Killstreak", 3: "Professional Killstreak" };

function mannStoreLink(params) {
  return { state: LINK_STATES.LINK, href: `${MANNCO_STORE_SEARCH}?${new URLSearchParams(params).toString()}` };
}

/*
@description: The mannco.store link for an item.
- Kits and Fabricators: their full name plus the fixed sheen and killstreaker
  (confirmed live: search=Professional Killstreak Conniver's Kunai Kit
  &sheen=Hot Rod&killstreaker=Incinerator).
- Strangifiers and Chemistry Sets: their full name, quality Unique (confirmed
  live: search=Ghastlierest Gibus Strangifier&quality=Unique).
- Unusualifiers: their full name (confirmed live: search=Unusual Taunt: The
  Bunnyhopper Unusualifier); just "Unusualifier" when the taunt isn't known,
  which lists every one.
- War Paints (the paint item itself): "{paint} War Paint", every wear, plus
  quality for an Unusual or Strange one (confirmed live: search=Neo Tokyo War
  Paint&quality=Unusual, &quality=Strange). A plain one sends no quality.
- Everything else: the base name (the weapon for a skinned weapon, "Australium"
  in front for an Australium) with every filter the identity knows. An unknown
  yes/no attribute leaves its filter out. Paint is never sent for an Unusual.
  mannco.store has no craftability filter; it names a Non-Craftable item
  "Uncraftable {name}" (confirmed live 2026-12-15: Uncraftable Camera Beard
  next to Camera Beard), so that goes in front of the search.
*/
function mannStoreLinkFor(item, { sheenKillstreakerFilter }) {
  const sheen = sheenKillstreakerFilter ? item.sheen : null;
  const killstreaker = sheenKillstreakerFilter ? item.killstreaker : null;

  switch (item.kind) {
    case ITEM_KINDS.WAR_PAINT:
      if (!item.skin) return NO_LINK;
      return mannStoreLink({
        search: `${item.skin} War Paint`,
        ...(item.quality === "Unusual" || item.quality === "Strange" ? { quality: item.quality } : {}),
      });
    case ITEM_KINDS.KILLSTREAK_KIT:
    case ITEM_KINDS.FABRICATOR: {
      const params = { search: item.fullName };
      if (sheen) params.sheen = sheen;
      if (killstreaker) params.killstreaker = killstreaker;
      return mannStoreLink(params);
    }
    case ITEM_KINDS.TARGET_TOOL:
      return mannStoreLink({ search: item.fullName, quality: "Unique" });
    case ITEM_KINDS.UNUSUALIFIER:
      return mannStoreLink({ search: item.targetItem ? item.fullName : "Unusualifier" });
    default:
      break;
  }

  if (!item.name) return NO_LINK;
  const params = {};
  const searchName = item.isAustralium === true && !item.skin ? `Australium ${item.name}` : item.name;
  params.search = item.isNonCraftable === true ? `Uncraftable ${searchName}` : searchName;
  if (item.quality) params.quality = item.quality;
  if (item.isFestivized != null) params.festivized = item.isFestivized ? "Festivized" : "No festivized";
  if (item.killstreakTier != null) params.killstreak = MANNCO_STORE_KILLSTREAK[item.killstreakTier] ?? "No";
  params.warpaints = item.skin || "No WarPaints";
  if (sheen) params.sheen = sheen;
  if (killstreaker) params.killstreaker = killstreaker;
  if (item.paint && item.quality !== "Unusual") params.paint = item.paint;
  if (item.effectName) params.effect = item.effectName;
  return mannStoreLink(params);
}

// --- stntrading.eu -----------------------------------------------------------
// The item page https://stntrading.eu/item/tf2/{name}, words joined by a
// literal "+" (confirmed live: .../item/tf2/Strange+War+Pig). Always a link
// once the name is known: which items stntrading.eu stocks can't be known
// without fetching its catalogue, so a missing item lands on its own
// not-found page.

/*
@description: The stntrading.eu link for an item. Its item names follow
Steam's market name, except an Unusual's: "Unusual {effect} {item}" (confirmed
live: Unusual+Cuban+Smoke+Throttlehead), just "Unusual {item}" when the effect
is unknown. Strange tracking keeps "Strange" in front ("Strange Unusual
{effect} {item}", "Strange Vintage Camera Beard"): stntrading.eu lists none
of those, but its no-match page is better than the plain item's page, which
could pass for the Strange one (the user's call, 2026-12-15). Skinned weapons and War Paints keep their
market name as it is. A Non-Craftable item gets "Non-Craftable " in front
(confirmed live 2026-12-15: .../item/tf2/Non-Craftable+Camera+Beard), except
a Kit, Fabricator or Unusualifier, whose names never carry it.
*/
function stnLinkFor(item) {
  if (!item.marketName) return NO_LINK;
  let name = item.marketName;
  if (item.quality === "Unusual" && (item.kind === ITEM_KINDS.ITEM || item.kind === ITEM_KINDS.UNUSUALIFIER)) {
    const strangePrefix = /^Strange\s+Unusual\s/i.test(name) ? "Strange " : "";
    const baseName = name.replace(/^(?:Strange\s+)?Unusual\s+/i, "");
    name = `${strangePrefix}Unusual ${item.effectName ? `${item.effectName} ` : ""}${baseName}`;
  }
  const isNeverCraftable = [ITEM_KINDS.KILLSTREAK_KIT, ITEM_KINDS.FABRICATOR, ITEM_KINDS.UNUSUALIFIER].includes(item.kind);
  if (item.isNonCraftable === true && !isNeverCraftable) name = `Non-Craftable ${name}`;
  return { state: LINK_STATES.LINK, href: `https://stntrading.eu/item/tf2/${name.split(" ").map(encodeURIComponent).join("+")}` };
}

// --- Steam Community Market ---------------------------------------------------
// The listing page https://steamcommunity.com/market/listings/440/{market name},
// narrowed with ?appid=440&q={terms} when the item has something that sets it
// apart from the rest of the listing (confirmed live: q=Phantom Plague for an
// Unusual's effect, q=Not Usable in Crafting (again 2026-12-13, without the
// parentheses the listing line has), and a Kit's q=Incinerator,Hot Rod).
// The terms are comma-separated; their order doesn't matter to Steam.

const STEAM_MARKET_LISTING = "https://steamcommunity.com/market/listings/440";

/*
@description: The Steam Community Market link for an item: its market name,
plus as q= terms
- the Unusual effect, for any item that has one (an Unusual skinned weapon or
  War Paint too);
- "Not Usable in Crafting" for a Non-Craftable item, except a Kit or
  Fabricator (every one is, so it sets nothing apart);
- the killstreaker and sheen, when the setting allows.
Never the paint: nobody shops the Steam Market by paint (the user's call).
An Unusualifier gets no terms (its listing is already that exact item,
confirmed live). A bare name not known to take "The" or not needs the key:
the wrong one opens an empty listing.
*/
function steamMarketLinkFor(item, { sheenKillstreakerFilter }) {
  if (!item.marketName) return NO_LINK;
  if (item.takesThe === null) return NEEDS_KEY;
  const href = `${STEAM_MARKET_LISTING}/${encodeURIComponent(item.marketName)}`;
  if (item.kind === ITEM_KINDS.UNUSUALIFIER) return { state: LINK_STATES.LINK, href };

  const isKitLike = item.kind === ITEM_KINDS.KILLSTREAK_KIT || item.kind === ITEM_KINDS.FABRICATOR;
  const terms = [];
  if (item.effectName) terms.push(item.effectName);
  if (item.isNonCraftable === true && !isKitLike) terms.push("Not Usable in Crafting");
  if (sheenKillstreakerFilter && item.killstreaker) terms.push(item.killstreaker);
  if (sheenKillstreakerFilter && item.sheen) terms.push(item.sheen);
  if (!terms.length) return { state: LINK_STATES.LINK, href };
  return { state: LINK_STATES.LINK, href: `${href}?${new URLSearchParams({ appid: "440", q: terms.join(",") }).toString()}` };
}

// --- gladiator.tf and pricedb.io ---------------------------------------------
// Both go by the trading community's item names (confirmed live against
// pricedb.io's own search, 2026-12-13): Steam's market name without "The"
// (pricedb.io finds nothing for "The Team Captain"), except that an Unusual's
// effect takes the place of the word "Unusual", "Strange" staying in front
// ("Burning Flames Team Captain", "Strange Isotope Alpine Rocket Launcher
// (Factory New)", "'72 Taunt: Conga"), and "Non-Craftable " leads.
// gladiator.tf takes the name as its search (https://gladiator.tf/sales?item=
// ..., confirmed live); pricedb.io's item page has to be found by searching
// pricedb.io for it (utils/pricedb.js), so it gets a lookup, not a link.

/*
@description: The community name of an item. An Unusual whose effect is
unknown keeps "Unusual": on pricedb.io that finds nothing, where the bare
name would find the plain item, a different item at a different price.
*/
function communityNameFor(item) {
  let name = item.marketName.replace(/^The\s+/, "");
  if (item.effectName) {
    const isStrange = /^Strange\s/i.test(name);
    const rest = name.replace(/^(?:Strange\s+)?(?:Unusual\s+)?/i, "");
    name = `${isStrange ? "Strange " : ""}${item.effectName} ${rest}`;
  }
  return item.isNonCraftable === true ? `Non-Craftable ${name}` : name;
}

function gladiatorLinkFor(item) {
  if (!item.marketName) return NO_LINK;
  return { state: LINK_STATES.LINK, href: `https://gladiator.tf/sales?${new URLSearchParams({ item: communityNameFor(item) })}` };
}

function pricedbLookupFor(item) {
  if (!item.marketName) return NO_LINK;
  return { state: LINK_STATES.LOOKUP, searchName: communityNameFor(item) };
}

// --- next.backpack.tf snapshots -------------------------------------------------
// https://next.backpack.tf/classifieds/snapshots/{name}, next.backpack.tf's
// classifieds price history (classic backpack.tf has none), by the community
// name with the item's "The" (confirmed live: "Sub Zero Suit" has no
// snapshots, "The Sub Zero Suit" does; an Unusual:
// /classifieds/snapshots/Orbiting%20Planets%20Train%20of%20Thought).

const NEXT_SNAPSHOTS = "https://next.backpack.tf/classifieds/snapshots";

function snapshotLinkFor(item) {
  if (!item.marketName) return NO_LINK;
  if (item.takesThe === null) return NEEDS_KEY;
  const name = communityNameFor(item);
  return { state: LINK_STATES.LINK, href: `${NEXT_SNAPSHOTS}/${encodeURIComponent(item.takesThe && name === item.name ? `The ${name}` : name)}` };
}

// --- marketplace.tf -------------------------------------------------------------
// The filtered browse page https://marketplace.tf/browse/tf2?squality[]=...
// &sterm=... Each yes/no filter is three-way on the site: 1, 0, or left out
// for "any" (confirmed live 2026-12-13: sstrange=1 ticks the Strange filter,
// an absent one shows "?"), so an unknown fact leaves its parameter out.
// sterm matches single words, so an item marketplace.tf doesn't stock lists
// items sharing a word instead.
//
// Confirmed live (most through scrap.tf's item card, which built these first):
// - plain hat: squality[]=6&sstrange=0&scraftable=1&skillstreak=0&spaintkit=-2
//   &seffect[]=-2&sbotkiller=none&sfestivized=0&saustralium=0&sterm=Brothers in
//   Blues (-2 is marketplace.tf's "none"; quality ids are Valve's);
// - Strange hat or weapon: squality[]=11&sstrange=1;
// - painted Strange hat: spaint[]=12073019 (Team Spirit's RGB, b8383b, as a
//   decimal number);
// - War Paints: Sarsaparilla Sprayed (Well-Worn): sstrange=0&skillstreak=0
//   &swear=4&spaintkit=284&seffect[]=-2&sfestivized=0&saustralium=0&sterm=War
//   Paint; Strange Sideshow: squality[]=11&sstrange=1&spaintkit=440; Unusual
//   Die'n Dasher: squality[]=5&seffect[]=703&sterm=Die'n Dasher War Paint (a
//   plain one sends no squality: its quality is "Decorated Weapon");
// - skinned weapon, Specialized Killstreak Macaw Masked Grenade Launcher
//   (Factory New): sstrange=0&skillstreak=2&sks[]=1&swear=1&spaintkit=303
//   &sbotkiller=none&sfestivized=0&saustralium=0&sterm=Grenade Launcher (wear
//   and paint kit ids as in utils/warpaints.js and warpaints.json);
// - Killstreak tiers 1/2/3; sks[]/ske[] take SHEEN_IDS/KILLSTREAKER_IDS
//   (Team Shine + Fire Horns: sks[]=1&ske[]=2002), on weapons, skins and Kits;
// - Kit: stype=Killstreak Kit&skillstreak=2&sterm=Frontier Justice;
//   Fabricator: stype=Fabricator;
// - spell: sspell=effect_exorcism (MARKETPLACE_SPELL_SLUGS, all 16);
// - Botkiller: sbotkiller=Carbonado_I&sterm=Wrench;
// - Unusual Taunt: stype=Special Taunt&seffect[]=3224&sterm=Unleashed Rage;
// - Collector's Detonator: squality[]=14&skillstreak=0&sterm=Detonator only;
// - Unusualifier: sterm=Taunt: The Bunnyhopper Unusualifier only.
// Not confirmed: the "1" values of sfestivized, saustralium and scraftable=0
// (assumed to follow sstrange), and seffect[] on a skinned weapon.

const MARKETPLACE_BROWSE = "https://marketplace.tf/browse/tf2";
// marketplace.tf's "no effect" and "no skin" value.
const MARKETPLACE_NONE = "-2";
// "{Grade} Botkiller {Weapon} Mk.{Tier}": sbotkiller=Carbonado_I&sterm=Wrench
// (confirmed live).
const BOTKILLER_PATTERN = /^(\w+) Botkiller (.+) Mk\.(I{1,3}|IV)$/i;
const TAUNT_PREFIX = /^Taunt:\s*/i;

function idByName(table, name) {
  if (!name) return null;
  const match = Object.keys(table).find((key) => key.toLowerCase() === name.toLowerCase());
  return match ? table[match] : null;
}

function yesNo(value) {
  return value == null ? null : value ? "1" : "0";
}

function marketplaceLink(entries) {
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value != null && value !== "") params.append(key, String(value));
  return { state: LINK_STATES.LINK, href: `${MARKETPLACE_BROWSE}?${params.toString()}` };
}

// The effect filter: the effect's number, "none" for an item known to have no
// effect, or left out for an Unusual whose number isn't known.
function marketplaceEffect(item) {
  if (item.effectNumber != null) return item.effectNumber;
  return item.quality === "Unusual" || item.effectName ? null : MARKETPLACE_NONE;
}

/*
@description: The marketplace.tf link for an item.
- Unusualifiers: only sterm=Taunt: The Bunnyhopper Unusualifier finds one
  (confirmed live); marketplace.tf has no filter for its target.
- War Paints: squality Unusual or Strange (a plain one sends none), the wear,
  the paint kit (sterm is then just "War Paint"; "{paint} War Paint" when the
  kit number isn't known), the effect.
- Skinned weapons: the same quality rule, the weapon's name, wear, paint kit,
  effect, killstreak tier, sheen and killstreaker.
- Kits and Fabricators: stype "Killstreak Kit" or "Fabricator", the tier and
  the target weapon's name, sheen and killstreaker.
- Collector's items: only quality, killstreak tier, sheen, killstreaker and
  name (confirmed live: no other parameter, not even an "off" one).
- Everything else: quality, Strange tracking, craftable, killstreak tier,
  sheen, killstreaker, effect, Botkiller grade, spell, Festivized, paint,
  Australium and the name ("Taunt: " split off into stype=Special Taunt, a
  target tool's full name, a Botkiller's bare weapon). An Unusual sends no
  spell and no paint: they'd cut away listings its effect already narrows.
Sheen and killstreaker only when the setting allows.
*/
function marketplaceLinkFor(item, { sheenKillstreakerFilter }) {
  const sheenId = sheenKillstreakerFilter ? idByName(SHEEN_IDS, item.sheen) : null;
  const killstreakerId = sheenKillstreakerFilter ? idByName(KILLSTREAKER_IDS, item.killstreaker) : null;
  const killstreakEntries = [
    ["skillstreak", item.killstreakTier],
    ["sks[]", sheenId],
    ["ske[]", killstreakerId],
  ];
  // Unusual over Strange; a plain skin or War Paint sends no quality.
  const skinQuality = item.quality === "Unusual" ? "Unusual" : item.quality === "Strange" || item.isStrange === true ? "Strange" : null;

  switch (item.kind) {
    case ITEM_KINDS.UNUSUALIFIER:
      if (!item.marketName) return NO_LINK;
      return marketplaceLink([["sterm", item.marketName.replace(/^(?:Strange\s+)?Unusual\s+/i, "")]]);
    case ITEM_KINDS.WAR_PAINT:
      if (!item.skin) return NO_LINK;
      return marketplaceLink([
        ["squality[]", skinQuality && QUALITY_ID_BY_NAME[skinQuality]],
        ["sstrange", yesNo(item.isStrange)],
        ["skillstreak", 0],
        ["swear", WEAR_TIER_IDS[item.wear]],
        ["spaintkit", item.skinNumber],
        ["seffect[]", marketplaceEffect(item)],
        // A War Paint is never Festivized or Australium.
        ["sfestivized", "0"],
        ["saustralium", "0"],
        ["sterm", item.skinNumber ? "War Paint" : `${item.skin} War Paint`],
      ]);
    case ITEM_KINDS.DECORATED_WEAPON:
      if (!item.name) return NO_LINK;
      return marketplaceLink([
        ["squality[]", skinQuality && QUALITY_ID_BY_NAME[skinQuality]],
        ["sstrange", yesNo(item.isStrange)],
        ...killstreakEntries,
        ["swear", WEAR_TIER_IDS[item.wear]],
        ["spaintkit", item.skinNumber],
        ["seffect[]", marketplaceEffect(item)],
        ["sbotkiller", "none"],
        ["sfestivized", yesNo(item.isFestivized)],
        ["saustralium", "0"],
        ["sterm", item.name],
      ]);
    case ITEM_KINDS.KILLSTREAK_KIT:
    case ITEM_KINDS.FABRICATOR:
      if (!item.targetItem) return NO_LINK;
      return marketplaceLink([
        ["squality[]", QUALITY_ID_BY_NAME.Unique],
        ["stype", item.kind === ITEM_KINDS.FABRICATOR ? "Fabricator" : "Killstreak Kit"],
        ["sstrange", "0"],
        ...killstreakEntries,
        ["spaintkit", MARKETPLACE_NONE],
        ["seffect[]", MARKETPLACE_NONE],
        ["sbotkiller", "none"],
        ["sfestivized", "0"],
        ["saustralium", "0"],
        ["sterm", item.targetItem],
      ]);
    default:
      break;
  }

  if (!item.name) return NO_LINK;
  if (item.quality === "Collector's") {
    return marketplaceLink([["squality[]", QUALITY_ID_BY_NAME["Collector's"]], ...killstreakEntries, ["sterm", item.name]]);
  }

  const isUnusual = item.quality === "Unusual";
  const isTaunt = TAUNT_PREFIX.test(item.name);
  const botkiller = BOTKILLER_PATTERN.exec(item.name);
  // A Paint Can is its own paint.
  const paint = item.paint ? findPaintEntry(item.paint) : item.kind === ITEM_KINDS.ITEM ? findPaintEntry(item.name) : null;
  const sterm = item.kind === ITEM_KINDS.TARGET_TOOL ? item.fullName : botkiller ? botkiller[2].trim() : isTaunt ? item.name.replace(TAUNT_PREFIX, "") : item.name;
  return marketplaceLink([
    ["squality[]", QUALITY_ID_BY_NAME[item.quality] ?? QUALITY_ID_BY_NAME.Unique],
    ["stype", isTaunt ? "Special Taunt" : null],
    ["sstrange", yesNo(item.isStrange)],
    ["scraftable", yesNo(item.isNonCraftable == null ? null : !item.isNonCraftable)],
    ...killstreakEntries,
    ["spaintkit", MARKETPLACE_NONE],
    ["seffect[]", marketplaceEffect(item)],
    ["sbotkiller", botkiller ? `${botkiller[1]}_${botkiller[3].toUpperCase()}` : "none"],
    ["sspell", !isUnusual && item.spell ? MARKETPLACE_SPELL_SLUGS[item.spell] : null],
    ["sfestivized", yesNo(item.isFestivized)],
    // The paint's decimal RGB value.
    ["spaint[]", !isUnusual && paint ? parseInt(paint.color.slice(1), 16) : null],
    ["saustralium", yesNo(item.isAustralium)],
    ["sterm", sterm],
  ]);
}

// --- posts.tf -------------------------------------------------------------------
// The search page https://posts.tf/posts/search/results?q={base64 of
// {u: [item], p: [], d: "", m: false}, "=" padding stripped} (confirmed live
// by decoding real posts.tf searches against their own POST
// /api/posts/search body). Only the four top-level keys are abbreviated
// (userItems, partnerItems, description, matchAllItems); the item's keys keep
// their full names: defindex, quality (Valve's id), craftable, australium,
// effect (the particle number), killstreak (tier; confirmed live on the
// weapon's own defindex, 205 for a Professional Killstreak Rocket Launcher),
// paint (its NAME, unlike every other destination) and spells (an array of
// names: an item can carry two). An Australium shares its stock weapon's
// defindex. posts.tf's search form has no sheen, killstreaker or Festivized
// filter (confirmed live), and no War Paint search (the user's check).

/*
@description: The posts.tf link for an item: regular items and plain
Strangifiers (an "any Strangifier" search) only. Not Kits, Fabricators,
skins, War Paints, Chemistry Sets (each may be its own schema item) or
Unusualifiers (posts.tf can't search them, the user's check). Needs the
item's defindex: without it, the "needs a key" state. Paint is never sent
for an Unusual.
*/
function postsTfLinkFor(item) {
  const isCovered = item.kind === ITEM_KINDS.ITEM || (item.kind === ITEM_KINDS.TARGET_TOOL && item.name === "Strangifier");
  if (!isCovered || !item.name) return NO_LINK;
  if (item.defindex == null) return NEEDS_KEY;
  const entry = {
    defindex: item.defindex,
    quality: QUALITY_ID_BY_NAME[item.quality] ?? QUALITY_ID_BY_NAME.Unique,
    craftable: item.isNonCraftable !== true,
  };
  if (item.isAustralium === true) entry.australium = true;
  if (item.effectNumber != null) entry.effect = item.effectNumber;
  if (item.killstreakTier) entry.killstreak = item.killstreakTier;
  if (item.paint && item.quality !== "Unusual") entry.paint = item.paint;
  if (item.spell) entry.spells = [item.spell];
  const query = base64EncodeUtf8(JSON.stringify({ u: [entry], p: [], d: "", m: false })).replace(/=+$/, "");
  return { state: LINK_STATES.LINK, href: `https://posts.tf/posts/search/results?q=${encodeURIComponent(query)}` };
}

// --- backpack.tf and next.backpack.tf stats pages ------------------------------
// Two destinations with mostly the same path,
// https://backpack.tf/stats/{quality}/{name}/Tradable/{Craftable|Non-Craftable}
// and the same on next.backpack.tf, which redirects it to its own
// ?item=...&quality=... page. Every part is percent-encoded ("Collector%27s",
// "Decorated%20Weapon"). A few kinds have a number after the craftability
// (the Unusual effect, a target item's defindex) or, on next.backpack.tf, a
// query-only shape. Confirmed live:
// - plain items keep the Festivized and Killstreak words in the name, on
//   both sites (2026-12-14: .../Strange/Festivized Rocket Launcher/... and
//   next's ?item=Festivized Rocket Launcher&quality=Strange both exist);
// - an Australium on next.backpack.tf: ?item=Rocket Launcher&quality=Strange
//   &australium=true (the path form names a non-existent item there, #74);
//   one with Killstreak words works in the path form (2026-12-14:
//   /Strange/Professional Killstreak Australium Rocket Launcher/...), so it
//   keeps it;
// - Unusual: /Unusual/{name}/Tradable/Craftable/{effect number}; one without
//   an effect has no number (/Unusual/Horseless Headless Horsemann's
//   Headtaker/Tradable/Craftable);
// - Strange tracking on another quality (2026-12-15, backpack.tf's own
//   links): classic /Strange Vintage/Camera Beard/Tradable/Craftable and
//   /Strange Unusual/{name}/.../{effect number}; next ?item=Camera Beard
//   &quality=Vintage&elevatedQuality=Strange (&priceindex={effect number}
//   for an Unusual);
// - skinned weapon: classic /Decorated Weapon/Necromanced | Black Box (Battle
//   Scarred)/Tradable/Craftable; next ?item=Black Box&quality=15&wearTier=
//   Battle Scarred&texture=Necromanced (15 for a plain one, the words
//   "Strange" or "Unusual" otherwise), plus killstreakTier (2026-12-14);
//   "Unusual" there is confirmed on classifieds only, not on stats;
// - War Paint: classic /Decorated Weapon/Dragon Slayer | War Paint (Factory
//   New)/...; next ?item=War Paint&quality=Decorated Weapon&wearTier=...
//   &texture=... (the words, not 15); an Unusual one /Unusual/Neo Tokyo |
//   War Paint (Field-Tested)/... (2026-12-14, classic);
// - Killstreak Kit: classic /Unique/Professional Killstreak Kit/Tradable/
//   Non-Craftable/3-205; next ?item=Kit&quality=Unique&killstreakTier=3
//   &craftable=false&priceindex=3-205 (tier, then the target's defindex);
// - Fabricator: /Unique/Fabricator/Tradable/{craft}/{6526-6|6523-6}-{target}
//   on both (Professional, Specialized; a craftable one says Craftable); no
//   known prefix for the basic tier, so no link;
// - Strangifier and other target tools: /Unique/{tool}/Tradable/{craft}/
//   {target} on both;
// - Unusualifier: classic /Unusual/Unusualifier/Tradable/Non-Craftable/30920
//   (2026-12-14: the Bunnyhopper's), next ?item=Unusualifier&quality=Unusual
//   &craftable=false&priceindex=30920 (the target taunt's defindex).

function statsPath(base, quality, name, item, suffix = null) {
  const craftability = item.isNonCraftable === true ? "Non-Craftable" : "Craftable";
  const path = `${base}/${encodeURIComponent(quality)}/${encodeURIComponent(name)}/Tradable/${craftability}`;
  return { state: LINK_STATES.LINK, href: suffix == null ? path : `${path}/${suffix}` };
}

// Strange tracking on an item of another quality: "Strange Vintage Camera
// Beard", "Strange Unusual Lil' Bitey".
function isStrangeElevated(item) {
  return item.kind === ITEM_KINDS.ITEM && item.isStrange === true && !!item.quality && item.quality !== "Strange" && item.quality !== "Unique";
}

function nextStatsQuery(params) {
  return { state: LINK_STATES.LINK, href: `${baseNextBpUrl}?${new URLSearchParams(params).toString()}` };
}

// The quality word of a skinned weapon or War Paint: Unusual over Strange
// over the site's own "Decorated Weapon".
function skinStatsQuality(item) {
  return item.quality === "Unusual" ? "Unusual" : item.quality === "Strange" || item.isStrange === true ? "Strange" : "Decorated Weapon";
}

/*
@description: The backpack.tf (useNext false) or next.backpack.tf (true)
stats link for an item. The kinds that link by a target item's defindex
(Kits, Fabricators, Strangifiers, a taunt's Unusualifier) need it looked up
first: without it, the "needs key" state. An Unusual whose effect number
isn't known gets the page of every effect (flagged effectUnknown).
*/
function statsLinkFor(item, useNext) {
  const base = useNext ? baseNextBpUrl : baseBpUrl;

  switch (item.kind) {
    case ITEM_KINDS.KILLSTREAK_KIT: {
      if (!item.targetItem || !item.killstreakTier) return NO_LINK;
      if (item.targetDefindex == null) return NEEDS_KEY;
      const priceindex = `${item.killstreakTier}-${item.targetDefindex}`;
      if (useNext) {
        return nextStatsQuery({ item: "Kit", quality: "Unique", killstreakTier: String(item.killstreakTier), craftable: "false", priceindex });
      }
      // A Kit is always Non-Craftable.
      return statsPath(base, "Unique", `${KILLSTREAK_TIER_PREFIXES[item.killstreakTier]}Kit`, { isNonCraftable: true }, priceindex);
    }
    case ITEM_KINDS.FABRICATOR: {
      const prefix = FABRICATOR_PRICEINDEX_PREFIX_BY_TIER[item.killstreakTier];
      if (!item.targetItem || !prefix) return NO_LINK;
      if (item.targetDefindex == null) return NEEDS_KEY;
      return statsPath(base, "Unique", "Fabricator", item, `${prefix}-${item.targetDefindex}`);
    }
    case ITEM_KINDS.TARGET_TOOL:
      if (!item.name || !item.targetItem) return NO_LINK;
      if (item.targetDefindex == null) return NEEDS_KEY;
      return statsPath(base, "Unique", item.name, item, item.targetDefindex);
    case ITEM_KINDS.UNUSUALIFIER:
      // Without its taunt, the page of every Unusualifier.
      if (!item.targetItem) return statsPath(base, "Unusual", "Unusualifier", item);
      if (item.targetDefindex == null) return NEEDS_KEY;
      if (useNext) {
        return nextStatsQuery({
          item: "Unusualifier",
          quality: "Unusual",
          craftable: item.isNonCraftable === true ? "false" : "true",
          priceindex: String(item.targetDefindex),
        });
      }
      return statsPath(base, "Unusual", "Unusualifier", item, item.targetDefindex);
    case ITEM_KINDS.WAR_PAINT:
      if (!item.skin || !item.wear) return NO_LINK;
      if (useNext) return nextStatsQuery({ item: "War Paint", quality: skinStatsQuality(item), wearTier: item.wear, texture: item.skin });
      return statsPath(base, skinStatsQuality(item), `${item.skin} | War Paint (${item.wear})`, item);
    case ITEM_KINDS.DECORATED_WEAPON: {
      if (!item.name || !item.skin) return NO_LINK;
      const quality = skinStatsQuality(item);
      if (useNext) {
        const params = { item: item.name, quality: quality === "Decorated Weapon" ? String(QUALITY_ID_BY_NAME[quality]) : quality, texture: item.skin };
        // Left out when unknown: a non-marketable skin's title has no wear.
        if (item.wear) params.wearTier = item.wear;
        if (item.killstreakTier) params.killstreakTier = String(item.killstreakTier);
        return nextStatsQuery(params);
      }
      return statsPath(base, quality, `${item.skin} | ${item.name}${item.wear ? ` (${item.wear})` : ""}`, item);
    }
    default:
      break;
  }

  if (!item.name) return NO_LINK;
  const quality = item.quality || "Unique";
  const festivized = item.isFestivized === true ? "Festivized " : "";
  const killstreak = KILLSTREAK_TIER_PREFIXES[item.killstreakTier] ?? "";
  if (item.isAustralium === true && useNext && !festivized && !killstreak) {
    return nextStatsQuery({ item: item.name, quality, australium: "true" });
  }
  const australium = item.isAustralium === true ? "Australium " : "";
  const name = `${festivized}${killstreak}${australium}${item.name}`;
  const effectNumber = quality === "Unusual" ? item.effectNumber : null;
  if (isStrangeElevated(item)) {
    if (useNext) {
      return nextStatsQuery({
        item: name,
        quality,
        elevatedQuality: "Strange",
        ...(effectNumber != null ? { priceindex: effectNumber } : {}),
        ...(item.isNonCraftable === true ? { craftable: "false" } : {}),
      });
    }
    return statsPath(base, `Strange ${quality}`, name, item, effectNumber);
  }
  return statsPath(base, quality, name, item, effectNumber);
}

// --- backpack.tf and next.backpack.tf classifieds ------------------------------
// Two searches with different parameter names and yes/no values:
// https://backpack.tf/classifieds?item=...&quality={Valve's id}&tradable=1
// &craftable={1|-1}&australium={1|-1}&killstreak_tier={0-3}... and
// https://next.backpack.tf/classifieds?itemName=...&quality=...&tradable=1
// &craftable={1|0}&australium={1|0}&killstreakTier=...&festivized={1|0}...
// Confirmed live (most first through scrap.tf's item card):
// - classic: spell takes the spell's NAME, or "None" when it has none (#80);
//   paint the paint's decimal RGB (#141414 -> 1315860); particle, sheen and
//   killstreaker their ids, only when known; a numbered crate
//   numeric=crate&value={n}&low={n} with the name without "Series #n";
// - next: festivized (no classic equivalent); particle, texture and spell
//   as the id or "none" (left out, the search mixes in Unusual, skinned and
//   spelled listings); paint next.backpack.tf's own id or "none", never for
//   an Unusual (it would hide painted ones); crateSeries={n};
//   targetItem={target} for a Strangifier and for a taunt's Unusualifier
//   (itemName=Unusualifier&quality=5&...&targetItem=Taunt: The Bunnyhopper);
// - an Unusual whose effect number isn't known: particle left out on both,
//   which searches every effect (2026-12-14);
// - Strange tracking on another quality (2026-12-15, backpack.tf's own
//   links): classic elevated=11, next elevatedQuality=11, with the item's
//   own quality ("Strange Vintage": quality=3);
// - Kits and Fabricators search by their target: classic item={weapon}
//   &item_type=target&killstreak_tier={tier}, craftable=-1 for a Kit and
//   the Fabricator's own for a Fabricator (2026-12-14: craftable=1 lists the
//   Fabricators); next itemName=Kit|Fabricator&quality=6&targetItem=
//   {weapon}&killstreakTier={tier} and nothing else;
// - War Paint: classic item=War Paint&texture_name={paint}&wear={wear NAME};
//   next itemName=War Paint&quality=15&texture={paint kit}&wearTier={wear id};
//   quality 11 for a Strange one, 5 for an Unusual one;
// - skinned weapon: the weapon's name; classic texture, wear, texture_name
//   and wear_tier; next texture and wearTier (ids).
// Not confirmed: sheen, killstreaker and spell on a skin; particle on a War
// Paint.

const CLASSIFIEDS = "https://backpack.tf/classifieds";
const NEXT_CLASSIFIEDS = "https://next.backpack.tf/classifieds";

function classifiedsLink(base, entries) {
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value != null && value !== "") params.append(key, String(value));
  return { state: LINK_STATES.LINK, href: `${base}?${params.toString()}` };
}

// A numbered crate's name without its series ("Mann Co. Supply Crate").
function crateBaseName(item) {
  return item.crateSeries ? item.name.replace(/\s+Series\s+#\d+$/i, "") : item.name;
}

/*
@description: The backpack.tf (useNext false) or next.backpack.tf (true)
classifieds search for an item. An Unusual whose effect number isn't known
searches every effect (flagged effectUnknown). Sheen and killstreaker only
when the setting allows.
*/
function classifiedsLinkFor(item, useNext, { sheenKillstreakerFilter }) {
  const sheenId = sheenKillstreakerFilter ? idByName(SHEEN_IDS, item.sheen) : null;
  const killstreakerId = sheenKillstreakerFilter ? idByName(KILLSTREAKER_IDS, item.killstreaker) : null;
  const killstreakEntries = [
    ["sheen", sheenId],
    ["killstreaker", killstreakerId],
  ];
  const isUnusualItem = item.quality === "Unusual" && item.kind !== ITEM_KINDS.UNUSUALIFIER;
  // The effect's number; "none" on next.backpack.tf for an item known to have
  // none; left out for an Unusual whose number isn't known (every effect).
  const particle = item.effectNumber != null ? item.effectNumber : useNext && !isUnusualItem && !item.effectName ? "none" : null;
  const spell = useNext ? idByName(SPELL_IDS, item.spell) || "none" : item.spell || "None";
  const craftable = item.isNonCraftable === true ? (useNext ? "0" : "-1") : "1";
  const no = useNext ? "0" : "-1";
  const yes = "1";

  switch (item.kind) {
    case ITEM_KINDS.KILLSTREAK_KIT:
    case ITEM_KINDS.FABRICATOR: {
      if (!item.targetItem || item.killstreakTier == null) return NO_LINK;
      const isFabricator = item.kind === ITEM_KINDS.FABRICATOR;
      if (useNext) {
        return classifiedsLink(NEXT_CLASSIFIEDS, [
          ["itemName", isFabricator ? "Fabricator" : "Kit"],
          ["quality", QUALITY_ID_BY_NAME.Unique],
          ["targetItem", item.targetItem],
          ["killstreakTier", item.killstreakTier],
          ...killstreakEntries,
        ]);
      }
      return classifiedsLink(CLASSIFIEDS, [
        ["item", item.targetItem],
        ["quality", QUALITY_ID_BY_NAME.Unique],
        ["tradable", "1"],
        // A Kit is always Non-Craftable.
        ["craftable", isFabricator && item.isNonCraftable !== true ? "1" : "-1"],
        ["australium", "-1"],
        ["killstreak_tier", item.killstreakTier],
        ["item_type", "target"],
        ...killstreakEntries,
      ]);
    }
    case ITEM_KINDS.WAR_PAINT: {
      if (!item.skin) return NO_LINK;
      const quality = QUALITY_ID_BY_NAME[skinStatsQuality(item)];
      if (useNext) {
        return classifiedsLink(NEXT_CLASSIFIEDS, [
          ["itemName", "War Paint"],
          ["quality", quality],
          ["texture", item.skinNumber],
          ["wearTier", WEAR_TIER_IDS[item.wear]],
          ["particle", particle],
        ]);
      }
      return classifiedsLink(CLASSIFIEDS, [
        ["item", "War Paint"],
        ["quality", quality],
        ["tradable", "1"],
        ["craftable", craftable],
        ["texture_name", item.skin],
        ["wear", item.wear],
        ["australium", "-1"],
        ["killstreak_tier", "0"],
        ["particle", particle],
      ]);
    }
    case ITEM_KINDS.DECORATED_WEAPON: {
      if (!item.name) return NO_LINK;
      const quality = QUALITY_ID_BY_NAME[skinStatsQuality(item)];
      const wearId = WEAR_TIER_IDS[item.wear];
      if (useNext) {
        return classifiedsLink(NEXT_CLASSIFIEDS, [
          ["itemName", item.name],
          ["quality", quality],
          ["tradable", "1"],
          ["craftable", craftable],
          ["texture", item.skinNumber],
          ["wearTier", wearId],
          ["killstreakTier", item.killstreakTier ?? 0],
          ...killstreakEntries,
          ["particle", particle],
          ["festivized", item.isFestivized == null ? null : item.isFestivized ? yes : no],
          ["australium", "0"],
          // A skin can't be painted: no paint filter.
          ["spell", spell],
        ]);
      }
      return classifiedsLink(CLASSIFIEDS, [
        ["item", item.name],
        ["quality", quality],
        ["tradable", "1"],
        ["craftable", craftable],
        ["australium", "-1"],
        ["killstreak_tier", item.killstreakTier ?? 0],
        ["texture", item.skinNumber],
        ["wear", wearId],
        ["texture_name", item.skin],
        ["wear_tier", wearId],
        ...killstreakEntries,
        ["particle", particle],
        ["spell", spell],
      ]);
    }
    default:
      break;
  }

  if (!item.name) return NO_LINK;
  const isUnusualifier = item.kind === ITEM_KINDS.UNUSUALIFIER;
  const name = isUnusualifier ? "Unusualifier" : crateBaseName(item);
  const quality = QUALITY_ID_BY_NAME[item.quality] ?? QUALITY_ID_BY_NAME.Unique;
  // A Paint Can is its own paint.
  const paint = isUnusualItem ? null : item.paint ? findPaintEntry(item.paint) : item.kind === ITEM_KINDS.ITEM ? findPaintEntry(item.name) : null;
  const australium = item.isAustralium === true ? yes : no;
  const killstreakTier = item.killstreakTier ?? 0;

  if (useNext) {
    return classifiedsLink(NEXT_CLASSIFIEDS, [
      ["itemName", name],
      ["quality", quality],
      ["elevatedQuality", isStrangeElevated(item) ? QUALITY_ID_BY_NAME.Strange : null],
      ["tradable", "1"],
      ["craftable", craftable],
      ["australium", australium],
      ["killstreakTier", killstreakTier],
      ["festivized", item.isFestivized == null ? null : item.isFestivized ? yes : no],
      ["particle", particle],
      ["texture", "none"],
      ["targetItem", item.kind === ITEM_KINDS.TARGET_TOOL || isUnusualifier ? item.targetItem : null],
      ...killstreakEntries,
      ["spell", spell],
      ["paint", isUnusualItem ? null : paint?.id ?? "none"],
      ["crateSeries", item.crateSeries],
    ]);
  }
  return classifiedsLink(CLASSIFIEDS, [
    ["item", name],
    ["quality", quality],
    ["tradable", "1"],
    ["craftable", craftable],
    ["australium", australium],
    ["killstreak_tier", killstreakTier],
    ["elevated", isStrangeElevated(item) ? QUALITY_ID_BY_NAME.Strange : null],
    ...(item.crateSeries
      ? [
          ["numeric", "crate"],
          ["value", item.crateSeries],
          ["low", item.crateSeries],
        ]
      : []),
    ["particle", particle],
    ...killstreakEntries,
    ["spell", spell],
    ["paint", paint ? parseInt(paint.color.slice(1), 16) : null],
  ]);
}

// An Unusual whose effect a destination needs but doesn't get (marketplace.tf,
// posts.tf, the stats pages and the classifieds need its number, the rest its
// name). An Unusualifier has no effect, and the stats pages of a skin or War
// Paint don't go by it.
const NEEDS_EFFECT_NUMBER = new Set([
  DESTINATIONS.MARKETPLACE,
  DESTINATIONS.POSTS_TF,
  DESTINATIONS.BACKPACK_TF_STATS,
  DESTINATIONS.NEXT_BACKPACK_TF_STATS,
  DESTINATIONS.BACKPACK_TF_CLASSIFIEDS,
  DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS,
]);
const STATS_DESTINATIONS = new Set([DESTINATIONS.BACKPACK_TF_STATS, DESTINATIONS.NEXT_BACKPACK_TF_STATS]);
function isEffectUnknown(item, destination) {
  if (item.quality !== "Unusual" || item.kind === ITEM_KINDS.UNUSUALIFIER) return false;
  if (STATS_DESTINATIONS.has(destination) && item.kind !== ITEM_KINDS.ITEM) return false;
  return NEEDS_EFFECT_NUMBER.has(destination) ? item.effectNumber == null : !item.effectName;
}

function withEffectNote(item, destination, entry) {
  const isUsable = entry.state === LINK_STATES.LINK || entry.state === LINK_STATES.LOOKUP;
  return isUsable && isEffectUnknown(item, destination) ? { ...entry, effectUnknown: true } : entry;
}

/*
@description: Every destination's link state for one item.
@param {?Object} item - the item identity (null: nothing is known about the
item, so no destination gets a link).
@param {boolean} [options.sheenKillstreakerFilter] - the popup's
sheen/killstreaker filter setting: when false, links leave sheen and
killstreaker out.
@returns {Object<string, {state: string, href?: string, searchName?: string, effectUnknown?: boolean}>}
keyed by DESTINATIONS.
*/
// The destinations that name an Unusualifier after its taunt ("Unusual
// Taunt: The Bunnyhopper Unusualifier"): there is no page for a bare
// "Unusualifier". When the taunt isn't known (scrap.tf reads it off the
// tile icon through the item schema, so without a Steam key it can't), they
// need a key; the rest search every Unusualifier.
const NAMED_BY_TAUNT = new Set([
  DESTINATIONS.STN_TRADING,
  DESTINATIONS.STEAM_MARKET,
  DESTINATIONS.GLADIATOR,
  DESTINATIONS.PRICEDB,
  DESTINATIONS.NEXT_BACKPACK_TF_SNAPSHOT,
]);

function isUnusualifierWithoutTaunt(item) {
  return item.kind === ITEM_KINDS.UNUSUALIFIER && !item.targetItem;
}

export function linksFor(item, { sheenKillstreakerFilter = true } = {}) {
  if (!item) return Object.fromEntries(Object.values(DESTINATIONS).map((destination) => [destination, NO_LINK]));
  const links = {
    [DESTINATIONS.MANNCO_STORE]: mannStoreLinkFor(item, { sheenKillstreakerFilter }),
    [DESTINATIONS.STN_TRADING]: stnLinkFor(item),
    [DESTINATIONS.STEAM_MARKET]: steamMarketLinkFor(item, { sheenKillstreakerFilter }),
    [DESTINATIONS.GLADIATOR]: gladiatorLinkFor(item),
    [DESTINATIONS.PRICEDB]: pricedbLookupFor(item),
    [DESTINATIONS.MARKETPLACE]: marketplaceLinkFor(item, { sheenKillstreakerFilter }),
    [DESTINATIONS.POSTS_TF]: postsTfLinkFor(item),
    [DESTINATIONS.BACKPACK_TF_STATS]: statsLinkFor(item, false),
    [DESTINATIONS.NEXT_BACKPACK_TF_STATS]: statsLinkFor(item, true),
    [DESTINATIONS.BACKPACK_TF_CLASSIFIEDS]: classifiedsLinkFor(item, false, { sheenKillstreakerFilter }),
    [DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS]: classifiedsLinkFor(item, true, { sheenKillstreakerFilter }),
    [DESTINATIONS.NEXT_BACKPACK_TF_SNAPSHOT]: snapshotLinkFor(item),
  };
  if (isUnusualifierWithoutTaunt(item)) for (const destination of NAMED_BY_TAUNT) links[destination] = NEEDS_KEY;
  return Object.fromEntries(Object.entries(links).map(([destination, entry]) => [destination, withEffectNote(item, destination, entry)]));
}

// The href of one destination's link, or null when it has none.
export function hrefFor(links, destination) {
  const entry = links?.[destination];
  return entry?.state === LINK_STATES.LINK ? entry.href : null;
}

// Whether one destination's link needs a schema lookup that couldn't be done
// (see the header: the site decides whether a key would help).
export function needsKeyFor(links, destination) {
  return links?.[destination]?.state === LINK_STATES.NEEDS_KEY;
}

// Whether one destination's link or lookup searches every Unusual effect
// because the item's effect isn't known.
export function effectUnknownFor(links, destination) {
  return links?.[destination]?.effectUnknown === true;
}

// The name to search one destination for, or null when it needs no lookup.
export function searchNameFor(links, destination) {
  const entry = links?.[destination];
  return entry?.state === LINK_STATES.LOOKUP ? entry.searchName : null;
}
