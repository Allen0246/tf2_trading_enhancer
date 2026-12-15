/*
@description: The item identity the link catalogue (./linkCatalogue.js)
builds every destination's link from (backpack.tf's stats pages and
classifieds too), from a plain item display name (quality prefix intact,
e.g. "Strange Voodoo Juju"); callers read that name off their own page.
Each special item type has its own match* module in this folder (unusual.js,
targetTool.js, killstreakKit.js, fabricatorKit.js, warPaintTool.js,
decoratedWeapon.js), common.js holds shared name-parsing helpers, and this
file is the orchestration layer: plain items, Steam Market names, attribute
id lookups, and resolveStatsAndClassifieds, the public entry point.
*/

import { buildItemIdentity, schemaNameOf, targetNameOf, withTakesThe } from "./itemIdentity.js";
import { getTextureId } from "../warpaints.js";
import { getItemDefindex, getCanonicalItemName, nameWithSchemaArticle } from "../tf2Schema.js";
import { SHEEN_IDS, KILLSTREAKER_IDS, SPELL_IDS, PAINT_IDS } from "../tf2AttributeIds.js";
import {
  ITEMS_CRAFTABILITY,
  KILLSTREAK_TIER_BY_WORD,
  stripStarMarker,
  buildSteamMarketName,
  stripQualityPrefix,
  stripCraftabilityQualityAndArticle,
  hasLiteralAustraliumPrefix,
} from "./common.js";
import { resolveUnusualEffect } from "./unusual.js";
import { matchTargetItemTool, buildTargetToolFullName } from "./targetTool.js";
import { matchKillstreakKit } from "./killstreakKit.js";
import { matchFabricatorKit } from "./fabricatorKit.js";
import { matchWarPaintTool } from "./warPaintTool.js";
import { matchDecoratedWeapon } from "./decoratedWeapon.js";

// Re-exported for callers that import everything from this module
// (stntrading.eu/link2Backpack, and the next.backpack.tf tooltip buttons,
// which classify bare attribute names by table membership).
export { ITEMS_CRAFTABILITY, stripQualityPrefix, stripStarMarker, buildSteamMarketName };
export { SHEEN_IDS, KILLSTREAKER_IDS, SPELL_IDS, PAINT_IDS, buildTargetToolFullName };

// --- gladiator.tf and pricedb.io ---------------------------------------

/**
 * Build a gladiator.tf sales search URL. Its search takes a single plain
 * `item` param holding a full display name (confirmed live:
 * "https://gladiator.tf/sales?item=Smoking+Splitting+Headache", spaces as
 * "+", URLSearchParams' own encoding). Only the backpack.tf tooltips and
 * popovers call this, with the name the page shows; every other site gets
 * gladiator.tf from the link catalogue (see its header for why).
 *
 * @param {string} searchName
 * @returns {string} URL
 */
export function buildGladiatorHref(searchName) {
  const params = new URLSearchParams();
  params.set("item", searchName);
  return `https://gladiator.tf/sales?${params.toString()}`;
}

/*
@description: The Sheen/Killstreaker name for one of SHEEN_IDS'/
KILLSTREAKER_IDS' ids (e.g. 7 -> "Hot Rod"), or null. For a caller that
only has the id - a resolved filter, or a page link carrying next.backpack.tf's
own "sheen=7&killstreaker=2004" params (marketplace.tf).
*/
export function attributeNameForId(table, id) {
  if (id == null || id === "") return null;
  const numeric = Number(id);
  return Object.keys(table).find((name) => table[name] === numeric) ?? null;
}

// --- Sheen / Killstreaker id lookups ---------------------------------------
// Matches SHEEN_IDS/KILLSTREAKER_IDS' own key names against a caller-supplied
// name case-insensitively, same matching convention resolveUnusualEffect's
// own knownEffectName branch uses - both are static, so no schema/async
// lookup is needed the way effect names (fetched from the TF2 schema) do.

/**
 * Looks up a known name (case-insensitively) in a static Sheen/Killstreaker
 * id table - shared by both, since the lookup itself (unlike effect names,
 * which are fetched from the TF2 schema) is identical either way.
 *
 * @param {Record<string, number>} map - SHEEN_IDS or KILLSTREAKER_IDS
 * @param {?string} knownName
 * @returns {?number} the id, or null if no name was supplied or it didn't match.
 */
export function resolveIdByName(map, knownName) {
  if (!knownName) return null;
  const matchedName = Object.keys(map).find((n) => n.toLowerCase() === knownName.toLowerCase());
  return matchedName ? map[matchedName] : null;
}

// --- Classifieds filter resolution ------------------------------------

/**
 * Strips an actual Killstreak WEAPON's tier prefix (not a Kit - see
 * killstreakKit.js's matchKillstreakKit for that) off the front of a name
 * already past its quality-word prefix, e.g. "Professional Killstreak Rocket
 * Launcher" -> { name: "Rocket Launcher", tier: 3 }. Same tier-word
 * convention matchKillstreakKit already uses (Professional=3, Specialized=2,
 * plain "Killstreak" alone with no adjective=1/Basic), just without that
 * function's own " Kit" suffix requirement, since this is a plain weapon, not
 * a crafting-tool item type of its own.
 *
 * Must run before the Australium-prefix check in resolveClassifiedsFilters'
 * generic branch: in "Professional Killstreak Australium Rocket Launcher"
 * the tier words sit in front of "Australium ".
 * @returns {{name: string, tier: number}} tier is 0 (no Killstreak prefix found).
 */
function stripKillstreakWeaponPrefix(name) {
  const match = /^(Professional |Specialized )?Killstreak /i.exec(name);
  if (!match) return { name, tier: 0 };

  const tier = KILLSTREAK_TIER_BY_WORD[match[1]?.trim()] ?? 1;
  return { name: name.slice(match[0].length), tier };
}

/**
 * Resolves the classifieds search filters (item name, quality name,
 * craftability, Australium, and - for Unusual items - the effect id) shared
 * by both backpack.tf's and next.backpack.tf's classifieds search links,
 * using the shared name-parsing rules (quality/craftability/"The " prefix
 * stripping) plus Australium, which classifieds splits into its own filter
 * param instead of keeping it in the item name the way the stats page does. Target-item tools (Strangifiers) search for
 * the tool itself (itemName=Strangifier) same as their stats link, but -
 * unlike the stats link, which has no equivalent slot for it - next.
 * backpack.tf's classifieds search also takes the target weapon as its own
 * targetItem param (confirmed live: itemName=Strangifier&quality=6&
 * tradable=1&craftable=1&australium=0&targetItem=Righteous%20Bison), so the
 * target weapon's name is carried through as targetItemName. Classic backpack.tf has no confirmed
 * equivalent param for this, so its link stays a plain "Strangifier" search
 * with no target filtering. Killstreak Kits return a killstreakKit field
 * instead of the generic fields, since their classifieds search filters by
 * the target weapon, not the Kit itself. Fabricators return a fabricatorKit
 * field for the same reason. War Paint tools return a warPaintTool field,
 * with textureId already resolved here (the only async lookup a War Paint
 * tool needs, since - unlike Kits/Strangifiers/Fabricators - it needs no
 * schema/defindex lookup at all).
 *
 * @param {string} itemNameRaw
 * @param {{knownEffectName: ?string, knownEffectId: ?number, knownKillstreakTier: ?number, allowSkinWithoutWearTier: boolean}} [options] -
 * see resolveStatsAndClassifieds' own note for each option.
 * knownEffectName: see resolveUnusualEffect's own note.
 * @returns {Promise<{itemName: string, quality: string, isNonCraftable: boolean, isAustralium: boolean, effectId: ?number, targetItemName: ?string, killstreakTier: ?number, isFestivized: boolean, crateSeries: ?number} | {killstreakKit: {targetName: string, tier: number}} | {fabricatorKit: {targetName: string, tier: number, isNonCraftable: boolean}} | {warPaintTool: {skinName: string, wearTier: string, isStrange: boolean, textureId: ?number}} | null>}
 * null if this is an Unusual and the effect schema itself couldn't be
 * resolved (resolveUnusualEffect's own null case) - effectId
 * coming back null within a successful result just means this particular
 * Unusual has no effect, not a failure.
 */
async function resolveClassifiedsFilters(
  itemNameRaw,
  {
    knownEffectName = null,
    knownEffectId = null,
    knownKillstreakTier = null,
    allowSkinWithoutWearTier = false,
  } = {}
) {
  let name = String(itemNameRaw || "").trim();

  // resolveUnusualEffect's own knownEffectName/knownEffectId paths don't need
  // "Unusual" in the string either way - so it's safe to call for a War Paint
  // tool/Decorated Weapon too, using only the returned effectId
  // (baseName/isNonCraftable aren't needed there - already have both from
  // matchWarPaintTool/matchDecoratedWeapon's own skin+weapon+wear parsing).
  // Only attempted when a known value was actually given, same "skip the
  // (possibly expensive/schema-dependent) call entirely when there's nothing
  // to resolve" pattern every other known* option here uses.
  const resolveEffectId = async () =>
    knownEffectName || knownEffectId != null
      ? (await resolveUnusualEffect(name, knownEffectName, knownEffectId))?.effectId ?? null
      : null;

  // Skins are tried before the plain-Unusual branch: Steam's
  // market_hash_name for an Unusual Decorated Weapon (e.g. "Strange Unusual
  // Professional Killstreak Star Crossed Iron Bomber (Factory New)") contains
  // "Unusual" too, and matchDecoratedWeapon handles that word itself
  // (matchWarPaintTool does not strip it; a War Paint tool's effect comes
  // only from knownEffectName/knownEffectId). See #76.
  const warPaintTool = matchWarPaintTool(name);
  if (warPaintTool) {
    const textureId = await getTextureId(warPaintTool.skinName);
    return { warPaintTool: { ...warPaintTool, textureId, effectId: await resolveEffectId() } };
  }

  const decoratedWeapon = await matchDecoratedWeapon(name, { requireWearTier: !allowSkinWithoutWearTier });
  if (decoratedWeapon) {
    const textureId = await getTextureId(decoratedWeapon.skinName);
    // killstreakTier prefers the caller's own knownKillstreakTier (an
    // on-page title may leave the tier out of the name) and otherwise falls
    // back to whatever tier matchDecoratedWeapon parsed off a
    // market_hash_name-style name (the Steam Market listing pages and
    // stntrading.eu pass no knownKillstreakTier at all).
    return {
      decoratedWeapon: {
        ...decoratedWeapon,
        textureId,
        effectId: await resolveEffectId(),
        killstreakTier: knownKillstreakTier ?? decoratedWeapon.killstreakTier ?? 0,
      },
    };
  }

  if (name.includes("Unusual")) {
    const resolved = await resolveUnusualEffect(name, knownEffectName, knownEffectId);
    if (!resolved) return null;
    return {
      itemName: resolved.baseName,
      quality: "Unusual",
      isNonCraftable: resolved.isNonCraftable,
      isAustralium: false,
      effectId: resolved.effectId,
      effectName: resolved.effectName,
      targetItemName: null,
    };
  }

  const fabricatorKit = matchFabricatorKit(name);
  // A Kit's or Fabricator's fixed Sheen/Killstreaker are the caller's known
  // names, which the item identity takes directly.
  if (fabricatorKit) return { fabricatorKit };

  const killstreakKit = matchKillstreakKit(name);
  if (killstreakKit) return { killstreakKit };

  const targetTool = matchTargetItemTool(name);
  if (targetTool) {
    return {
      itemName: targetTool.baseItemName,
      quality: "Unique",
      isNonCraftable: targetTool.isNonCraftable,
      isAustralium: false,
      effectId: null,
      targetItemName: targetTool.targetName,
    };
  }

  // Article is stripped last, after quality (see
  // stripCraftabilityQualityAndArticle).
  const stripped = stripCraftabilityQualityAndArticle(name);
  const isNonCraftable = stripped.isNonCraftable;
  name = stripped.name;
  const quality = stripped.quality;

  // A numbered Crate/Strongbox/etc. (e.g. "Mann Co. Supply Crate Series #26",
  // "Mann Co. Strongbox Series #81") carries its own series number as a
  // literal "Series #{n}" suffix, and next.backpack.tf's classifieds
  // "crateSeries" filter takes that printed number directly (confirmed for
  // both Mann Co. Supply Crate and Mann Co. Strongbox).
  //
  // Deliberately does NOT strip this suffix off `name` itself the way the
  // Festivized/Killstreak/Australium prefixes below do - `name` here becomes
  // the shared `itemName` this whole function returns, consumed by
  // the item identity's name AND posts.tf's own schema defindex lookup (each
  // numbered crate is its own DISTINCT Valve schema item - "Mann Co. Supply
  // Crate" alone, with the suffix stripped, isn't even a resolvable item
  // name there, unlike an actual crate weapon) - neither has a confirmed
  // crateSeries-equivalent filter, so both keep searching the FULL name.
  // Classic backpack.tf's OWN classifieds DOES have a confirmed equivalent
  // (numeric=crate&value={n}&low={n}, see the link catalogue) - it searches
  // the stripped name just like next.backpack.tf does, just with a
  // different param shape.
  const crateSeriesMatch = /^(.+) Series #(\d+)$/i.exec(name);
  const crateSeries = crateSeriesMatch ? Number(crateSeriesMatch[2]) : null;

  // Must run BEFORE the killstreak/Australium checks below - confirmed live
  // ("Strange Festivized Professional Killstreak Australium Force-a-Nature"),
  // "Festivized " sits right after the quality word and before everything
  // else, same relative position scrap.tf/itemLinks/itemShape.js's own
  // festivePrefix already established for its own (differently-sourced,
  // data-content-based rather than text-parsed) Festivized detection.
  const isFestivized = /^Festivized /i.test(name);
  if (isFestivized) name = name.replace(/^Festivized /i, "");

  // Must run BEFORE the Australium check below - see
  // stripKillstreakWeaponPrefix's own note on why this order matters
  // (Killstreak sits between the quality word and "Australium" in a real
  // item name, e.g. "Strange Professional Killstreak Australium Rocket
  // Launcher").
  const killstreakStrip = stripKillstreakWeaponPrefix(name);
  name = killstreakStrip.name;
  const killstreakTier = killstreakStrip.tier;

  const isAustralium = hasLiteralAustraliumPrefix(name);
  if (isAustralium) name = name.replace(/^Australium /i, "");

  return {
    itemName: name,
    quality,
    isNonCraftable,
    isAustralium,
    effectId: null,
    targetItemName: null,
    killstreakTier,
    isFestivized,
    crateSeries,
  };
}

// --- Public API --------------------------------------------------------

// A name's schema defindex, null without a key. backpack.tf's names drop an
// item's "The" ("All-Father") where the schema keeps it ("The All-Father"),
// so a miss tries the schema's own spelling of the name too.
async function lookUpDefindex(name) {
  return (await getItemDefindex(name)) ?? (await getItemDefindex(await getCanonicalItemName(name)));
}

/**
 * Resolves everything a "link out to backpack.tf and beyond" UI needs for
 * a given item display name, in one call: the item identity, with its
 * schema numbers looked up, for the link catalogue (which dispatches on item
 * type: War Paint tool / Decorated Weapon / Unusual / Fabricator / Killstreak
 * Kit / target tool / plain item).
 *
 * @param {string} itemName - full display name, quality prefix intact
 * @param {{knownEffectName: ?string, knownEffectId: ?number, knownSheenName: ?string, knownKillstreakerName: ?string, knownSpellName: ?string, knownKillstreakTier: ?number, knownPaintName: ?string, allowSkinWithoutWearTier: boolean}} [options] -
 * knownEffectName: see resolveUnusualEffect's own note - pass this when the
 * caller's page already labels the exact Unusual effect somewhere separate
 * from the item name itself. steamcommunity.com's Market listing page does
 * ("★ Unusual Effect: X" next to the listing); so does stntrading.eu's own
 * item page (confirmed live, same label text - see
 * stntrading.eu/link2Backpack/content.js's own findKnownUnusualEffectName,
 * added specifically so an Unusual doesn't need a Steam Web API key at all
 * just to know a name that's already printed right there on the page - only
 * the numeric effect id, needed for an exact effect-filtered URL, still
 * needs the schema). knownEffectId: see
 * resolveUnusualEffect's own note - pass this instead (knownEffectName can
 * still be passed alongside it, just for display/fallback purposes) when the
 * caller's page already has the exact numeric particle id, bypassing the
 * schema-backed name->id lookup (and its "no Steam Web API key configured"
 * failure mode) entirely - e.g. classic backpack.tf's item hover popover
 * and /stats page do. knownSheenName/
 * knownKillstreakerName/knownSpellName: same idea, for a caller that
 * separately labels a specific listing/item's own Sheen/Killstreaker/
 * Halloween Spell, which the item name never carries - currently
 * steamcommunity.com's Market listing detail modal (Sheen/Killstreaker) and
 * itemQuickLinks (all three) do. knownKillstreakTier: a Decorated Weapon's
 * Killstreak tier (1/2/3) has no name-text signal to parse the way a plain
 * weapon's does (see decoratedWeapon's own killstreakTier note) - only
 * matters for the decoratedWeapon branch, silently ignored by every other
 * item type. knownPaintName: a cosmetic's Paint name; the link catalogue
 * decides which destinations filter by it.
 * allowSkinWithoutWearTier: opt-in (default false) - lets matchDecoratedWeapon
 * recognize a Decorated Weapon with no "(Wear Tier)" suffix in itemName at
 * all (see that function's own header note on why this is opt-in, not the
 * default). Only steamcommunity.com/itemQuickLinks/content.js passes true,
 * and only for a non-marketable item (see its own isMarketable note) - a
 * Decorated Weapon's on-page title never carries a wear tier, unlike its
 * Community Market market_hash_name.
 * shownName: the item's name as the page prints it, when the page keeps an
 * item's "The" (Steam's market name, stntrading.eu's and mannco.store's
 * titles, a next.backpack.tf heading); it settles whether a bare name takes
 * "The". Without it the schema is asked (a Steam Web API key).
 * @returns {Promise<{
 *   itemIdentity: Object,
 * }>}
 * itemIdentity: the item identity (./itemIdentity.js) for the link
 * catalogue (./linkCatalogue.js), built from the name-parsing filters plus
 * the known* names as facts (the catalogue applies the sheen/killstreaker
 * setting itself).
 */
export async function resolveStatsAndClassifieds(
  itemName,
  {
    knownEffectName = null,
    knownEffectId = null,
    knownSheenName = null,
    knownKillstreakerName = null,
    knownSpellName = null,
    knownKillstreakTier = null,
    knownPaintName = null,
    allowSkinWithoutWearTier = false,
    shownName = null,
  } = {}
) {
  itemName = stripStarMarker(itemName);

  // The name-parsing filters (an Unusual's effect id can need a schema
  // fetch), from which the item identity is built.
  const classifiedsFilters = await resolveClassifiedsFilters(itemName, {
    knownEffectName,
    knownEffectId,
    knownKillstreakTier,
    allowSkinWithoutWearTier,
  });
  let itemIdentity = buildItemIdentity(itemName, classifiedsFilters, {
    knownEffectName,
    knownSheenName,
    knownKillstreakerName,
    knownPaintName,
    knownSpellName,
    shownName: shownName ? stripStarMarker(shownName) : null,
  });
  // A bare name the page couldn't settle: the schema knows whether it takes
  // "The" (null without a key, so the fact stays unknown).
  if (itemIdentity.takesThe === null) {
    const withArticle = await nameWithSchemaArticle(itemIdentity.name);
    if (withArticle !== null) itemIdentity = withTakesThe(itemIdentity, withArticle !== itemIdentity.name);
  }
  // The schema lookup (a Steam Web API key) the link catalogue's posts.tf
  // link needs; null without a key.
  const schemaName = schemaNameOf(itemIdentity);
  if (schemaName) itemIdentity.defindex = await lookUpDefindex(schemaName);
  // The target item's (a Kit's weapon, an Unusualifier's taunt), for the
  // catalogue's stats links.
  const targetName = targetNameOf(itemIdentity);
  if (targetName) itemIdentity.targetDefindex = await lookUpDefindex(targetName);

  return { itemIdentity };
}
