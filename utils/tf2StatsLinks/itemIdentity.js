/*
@description: The item identity (see docs/GLOSSARY.md): one flat description
of what an item is, the same on every source site, that the link catalogue
(./linkCatalogue.js) turns into destination links.

Every item gets the same fields, each filled in or left empty. A yes/no
attribute is true, false, or null for unknown (a source site that can't see
it, such as Festivized on classic backpack.tf's popover); unknown leaves the
matching filter out of a link instead of claiming "no". Names are kept as the
page shows them; only numbers that need a Steam lookup come in already looked
up (effectNumber, skinNumber, defindex, targetDefindex), null when the lookup
couldn't be done.

The identity states facts: a sheen the item has is in it even when the user
turned the sheen/killstreaker filter off. Applying that setting is the link
catalogue's job, so a later destination can still see the fact.

Built here from the resolver's name-parsing filters (which come in seven
shapes, one per kind of item) plus what the source site read off its
page, so a site that already calls the resolver gets the identity for free.
*/
import { stripCraftabilityQualityAndArticle, hasLiteralAustraliumPrefix, buildSteamMarketName, ITEMS_QUALITY } from "./common.js";
import { buildTargetToolFullName } from "./targetTool.js";
import { tierFromItemName, withTierPrefix } from "../killstreakTiers.js";
import { getUnusualEffectNameById } from "../unusualEffectIds.js";

// "Strange " in front of another quality word: Strange tracking on a
// Genuine, Vintage, Haunted, Unusual... item (confirmed live on backpack.tf
// and Steam: "Strange Vintage Camera Beard", "Strange Genuine Camera Beard",
// "Strange Unusual Lil' Bitey" are each their own Steam listing).
const STRANGE_ELEVATED_PATTERN = new RegExp(
  `^(?:Non-Craftable\\s+)?Strange\\s+(?:${ITEMS_QUALITY.filter((q) => q !== "Strange" && q !== "Unique").join("|")})\\s`,
  "i",
);

// The kinds of item (docs/GLOSSARY.md "Item kind").
export const ITEM_KINDS = Object.freeze({
  ITEM: "item",
  DECORATED_WEAPON: "decoratedWeapon",
  WAR_PAINT: "warPaint",
  KILLSTREAK_KIT: "killstreakKit",
  FABRICATOR: "fabricator",
  TARGET_TOOL: "targetTool",
  UNUSUALIFIER: "unusualifier",
});

const UNUSUALIFIER_PATTERN = /\bUnusualifier$/i;
const FESTIVIZED_PREFIX = /^Festivized\s+/i;

/*
@description: Splits the Festivized, Killstreak and Australium words off the
front of a name (after quality, in the order TF2 writes them: "Festivized
Professional Killstreak Australium Rocket Launcher").
@returns {{name: string, isFestivized: boolean, killstreakTier: number, isAustralium: boolean}}
*/
function splitNamePrefixes(name) {
  let rest = String(name || "").trim();
  const isFestivized = FESTIVIZED_PREFIX.test(rest);
  if (isFestivized) rest = rest.replace(FESTIVIZED_PREFIX, "");
  const killstreakTier = tierFromItemName(rest);
  rest = withTierPrefix(rest, 0);
  const isAustralium = hasLiteralAustraliumPrefix(rest);
  if (isAustralium) rest = rest.replace(/^Australium\s+/i, "");
  return { name: rest, isFestivized, killstreakTier, isAustralium };
}

function emptyIdentity(fullName) {
  return {
    kind: ITEM_KINDS.ITEM,
    name: fullName,
    fullName,
    // The name Steam's Community Market lists the item under (no
    // Non-Craftable, no star marker), with its "The" when it takes one.
    marketName: fullName ? buildSteamMarketName(fullName) : null,
    // Whether the item's name takes "The" ("The Team Captain"): only a plain
    // Unique's bare name can, so false for anything with a word in front.
    // null when the page can't tell and the schema couldn't be read.
    takesThe: null,
    quality: null,
    // Strange tracking: true for a Strange item, and for one that is Strange
    // as its second quality ("Strange Unusual", a Strange skinned weapon).
    isStrange: null,
    effectName: null,
    effectNumber: null,
    killstreakTier: null,
    sheen: null,
    killstreaker: null,
    paint: null,
    spell: null,
    skin: null,
    // The skin's paint-kit number (warpaints.json's defindex).
    skinNumber: null,
    wear: null,
    isAustralium: null,
    isFestivized: null,
    isNonCraftable: null,
    crateSeries: null,
    // The item a Kit, Fabricator, Strangifier or Unusualifier is for (a
    // weapon, a hat, a taunt).
    targetItem: null,
    // TF2's own number for the item (its schema defindex); needs the TF2
    // schema, so a Steam Web API key.
    defindex: null,
    // The same number for the target item (the stats pages link by it);
    // likewise needs the schema.
    targetDefindex: null,
  };
}

/*
@description: The name the TF2 schema knows an item by, to look its defindex
up with: a regular item's or target tool's own name ("Rocket Launcher" for a
Strange Australium one, "Strangifier"), null for the kinds no destination
needs a defindex for.
*/
export function schemaNameOf(identity) {
  if (identity?.kind !== ITEM_KINDS.ITEM && identity?.kind !== ITEM_KINDS.TARGET_TOOL) return null;
  return identity.name || null;
}

const TARGETED_KINDS = new Set([ITEM_KINDS.KILLSTREAK_KIT, ITEM_KINDS.FABRICATOR, ITEM_KINDS.TARGET_TOOL, ITEM_KINDS.UNUSUALIFIER]);

/*
@description: The name to look the target item's defindex up with (the
weapon of a Kit, the taunt of an Unusualifier), null for the kinds without a
target.
*/
export function targetNameOf(identity) {
  return TARGETED_KINDS.has(identity?.kind) ? identity.targetItem || null : null;
}

// The taunt an Unusualifier is for: "Taunt: The Bunnyhopper Unusualifier" ->
// "Taunt: The Bunnyhopper"; null for the bare "Unusualifier".
function unusualifierTarget(name) {
  const target = String(name || "").replace(UNUSUALIFIER_PATTERN, "").trim();
  return target || null;
}

/*
@description: The item identity of one item.
@param {string} itemName - the item's real name as given to the resolver.
@param {?Object} classifiedsFilters - the resolver's name-parsing filters
(null when an Unusual's effect couldn't be looked up: the identity is still
built from the name, with the effect unknown).
@param {Object} [known] - what the source site read off its page:
knownEffectName, knownSheenName, knownKillstreakerName, knownPaintName,
knownSpellName, and shownName: the item's name as the page prints it when
that name keeps its "The" (Steam's market name, a backpack.tf heading), so
a bare name there means the item takes none.
@returns {Object} the identity (see emptyIdentity for its fields).
*/
export function buildItemIdentity(itemName, classifiedsFilters, known = {}) {
  const identity = buildIdentityFromName(itemName, classifiedsFilters, known);
  if (!isBareName(identity)) return { ...identity, takesThe: false };
  if (/^The\s/.test(identity.marketName)) return withTakesThe(identity, true);
  return withTakesThe(identity, takesTheFromShownName(identity, known.shownName));
}

/*
@description: Whether the identity's market name is the item's bare name
(nothing in front but maybe "The"): the only name that can take "The".
*/
function isBareName(identity) {
  if (identity.kind !== ITEM_KINDS.ITEM || !identity.marketName || !identity.name) return false;
  return identity.marketName.replace(/^The\s+/, "") === identity.name;
}

// "The X" -> true, "X" -> false, anything else (a heading still showing the
// previous item, a name with other words in front) -> null. Compared in its
// market-name form, so "Non-Craftable The X" counts as "The X".
function takesTheFromShownName(identity, shownName) {
  const shown = shownName ? buildSteamMarketName(String(shownName).trim()) : "";
  if (shown === `The ${identity.name}`) return true;
  if (shown === identity.name) return false;
  return null;
}

/*
@description: The identity with "The" settled by the name a page prints,
when the fact was still unknown and that name settles it (for a page that
can only read its name after resolving, such as a heading that may still
show the previous item). Unchanged otherwise.
*/
export function settleTakesThe(identity, shownName) {
  if (identity?.takesThe !== null) return identity;
  const takesThe = takesTheFromShownName(identity, shownName);
  return takesThe === null ? identity : withTakesThe(identity, takesThe);
}

/*
@description: The identity with the "The" fact set, its market name
following it. Only for a bare name (see isBareName); exported for the
resolver, which asks the schema when the page couldn't tell.
*/
export function withTakesThe(identity, takesThe) {
  if (takesThe == null) return { ...identity, takesThe: null, marketName: identity.name };
  return { ...identity, takesThe, marketName: takesThe ? `The ${identity.name}` : identity.name };
}

function buildIdentityFromName(
  itemName,
  classifiedsFilters,
  { knownEffectName = null, knownSheenName = null, knownKillstreakerName = null, knownPaintName = null, knownSpellName = null } = {}
) {
  const fullName = String(itemName || "").trim();
  const identity = emptyIdentity(fullName);
  identity.sheen = knownSheenName || null;
  identity.killstreaker = knownKillstreakerName || null;
  identity.paint = knownPaintName || null;
  identity.spell = knownSpellName || null;
  // Strange tracking on another quality keeps "Strange " in front of it in
  // Steam's name ("Strange Unusual Lil' Bitey", "Strange Vintage Camera
  // Beard"), while the name's quality is the other one.
  const isStrangeElevated = STRANGE_ELEVATED_PATTERN.test(identity.marketName || "");
  const filters = classifiedsFilters;

  if (filters?.warPaintTool) {
    const { skinName, wearTier, isStrange, isNonCraftable, effectId, textureId } = filters.warPaintTool;
    // An Unusual War Paint's name never says "Unusual" (its effect is read
    // separately), so a known effect is what makes it Unusual; Unusual
    // outranks Strange, as for a skinned weapon.
    const effect = effectOf(effectId, knownEffectName);
    const quality = effect.effectName ? "Unusual" : isStrange ? "Strange" : "Unique";
    return {
      ...identity,
      kind: ITEM_KINDS.WAR_PAINT,
      name: skinName,
      skin: skinName,
      skinNumber: textureId ?? null,
      wear: wearTier ?? null,
      quality,
      isStrange: !!isStrange,
      isNonCraftable: !!isNonCraftable,
      ...effect,
    };
  }

  if (filters?.decoratedWeapon) {
    const weapon = filters.decoratedWeapon;
    return {
      ...identity,
      kind: ITEM_KINDS.DECORATED_WEAPON,
      name: weapon.weaponName,
      skin: weapon.skinName,
      skinNumber: weapon.textureId ?? null,
      wear: weapon.wearTier ?? null,
      // A market name always has a space between skin and weapon, even when
      // the page's name runs them together (next.backpack.tf's tooltips).
      marketName: identity.marketName.replace(`${weapon.skinName}${weapon.weaponName}`, `${weapon.skinName} ${weapon.weaponName}`),
      // Unusual over Strange over Unique: an Unusual skinned weapon is also
      // Strange-tracked ("Strange Unusual ... Star Crossed Iron Bomber"). See #59.
      quality: weapon.isUnusual ? "Unusual" : weapon.isStrange ? "Strange" : "Unique",
      isStrange: !!weapon.isStrange,
      killstreakTier: weapon.killstreakTier ?? 0,
      isFestivized: weapon.isFestivized ?? null,
      isAustralium: false,
      isNonCraftable: !!weapon.isNonCraftable,
      ...effectOf(weapon.effectId, knownEffectName),
    };
  }

  const kit = filters?.fabricatorKit || filters?.killstreakKit;
  if (kit) {
    return {
      ...identity,
      kind: filters.fabricatorKit ? ITEM_KINDS.FABRICATOR : ITEM_KINDS.KILLSTREAK_KIT,
      name: fullName,
      targetItem: kit.targetName ?? null,
      isStrange: false,
      killstreakTier: kit.tier ?? null,
      isNonCraftable: kit.isNonCraftable ?? null,
    };
  }

  if (filters?.targetItemName) {
    return {
      ...identity,
      kind: ITEM_KINDS.TARGET_TOOL,
      name: filters.itemName,
      fullName: buildTargetToolFullName(filters.itemName, filters.targetItemName),
      targetItem: filters.targetItemName,
      quality: "Unique",
      isStrange: false,
      killstreakTier: 0,
      isFestivized: false,
      isAustralium: false,
      isNonCraftable: !!filters.isNonCraftable,
    };
  }

  if (filters?.quality === "Unusual") {
    // The resolver's Unusual result keeps Festivized and Killstreak words in
    // its base name and has no fields for them: split them off here, so an
    // Unusual Professional Killstreak weapon keeps its tier.
    const parts = splitNamePrefixes(filters.itemName);
    const isUnusualifier = UNUSUALIFIER_PATTERN.test(fullName);
    return {
      ...identity,
      kind: isUnusualifier ? ITEM_KINDS.UNUSUALIFIER : ITEM_KINDS.ITEM,
      name: parts.name,
      targetItem: isUnusualifier ? unusualifierTarget(parts.name) : null,
      // Steam lists an Unusual without its effect ("Unusual Team Captain"),
      // and keeps a Strange-tracking one's "Strange " in front. The page's
      // name may carry the effect (stntrading.eu's titles do), so the market
      // name is rebuilt from the resolver's effect-free base name.
      marketName: `${/^Strange\s+Unusual\s/i.test(identity.marketName) ? "Strange " : ""}Unusual ${filters.itemName}`,
      quality: "Unusual",
      isStrange: isStrangeElevated,
      killstreakTier: parts.killstreakTier,
      isFestivized: parts.isFestivized,
      isAustralium: parts.isAustralium,
      isNonCraftable: !!filters.isNonCraftable,
      effectName: filters.effectName ?? knownEffectName ?? null,
      effectNumber: filters.effectId ?? null,
    };
  }

  if (filters) {
    return {
      ...identity,
      name: filters.itemName,
      quality: filters.quality ?? null,
      isStrange: filters.quality === "Strange" || isStrangeElevated,
      killstreakTier: filters.killstreakTier ?? 0,
      isFestivized: !!filters.isFestivized,
      isAustralium: !!filters.isAustralium,
      isNonCraftable: !!filters.isNonCraftable,
      crateSeries: filters.crateSeries ?? null,
    };
  }

  // No filters: an Unusual whose effect couldn't be looked up (no Steam key
  // and no effect name on the page). Everything else still comes from the name.
  const { name, quality, isNonCraftable } = stripCraftabilityQualityAndArticle(fullName);
  const parts = splitNamePrefixes(name);
  const isUnusualifier = UNUSUALIFIER_PATTERN.test(fullName);
  return {
    ...identity,
    kind: isUnusualifier ? ITEM_KINDS.UNUSUALIFIER : ITEM_KINDS.ITEM,
    name: parts.name,
    targetItem: isUnusualifier ? unusualifierTarget(parts.name) : null,
    quality,
    isStrange: quality === "Strange" || isStrangeElevated,
    killstreakTier: parts.killstreakTier,
    isFestivized: parts.isFestivized,
    isAustralium: parts.isAustralium,
    isNonCraftable,
    effectName: knownEffectName || null,
  };
}

// An effect from its looked-up number, or the page's own name for it.
function effectOf(effectId, knownEffectName) {
  if (effectId == null) return { effectName: knownEffectName || null, effectNumber: null };
  return { effectName: knownEffectName || getUnusualEffectNameById(effectId), effectNumber: effectId };
}
