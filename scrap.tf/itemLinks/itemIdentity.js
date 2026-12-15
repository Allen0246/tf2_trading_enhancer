/*
@description: scrap.tf's reader for the item identity (see docs/GLOSSARY.md):
turns the item card's shape (itemShape.js, read off scrap.tf's hover tooltip)
into the flat item identity the link catalogue
(utils/tf2StatsLinks/linkCatalogue.js) builds destination links from.

Everything the shape reads off the tooltip is a known fact here, yes or no:
scrap.tf's tooltip always says whether an item is Festivized or Killstreak, so
neither is ever unknown. Sheen and killstreaker go in as facts even when the
user turned that filter off; the catalogue applies the setting.
*/
import { ITEM_KINDS } from "../../utils/tf2StatsLinks/itemIdentity.js";
import { hasLiteralAustraliumPrefix } from "../../utils/tf2StatsLinks/common.js";
import { buildTargetToolFullName } from "../../utils/tf2StatsLinks/targetTool.js";
import { buildSteamMarketName } from "./links.js";

/*
@description: The item identity of the hovered item.
@param {Object} shape - detectItemShape's result.
@returns {Object} the identity (fields as utils/tf2StatsLinks/itemIdentity.js).
*/
export function itemIdentityFromShape(shape) {
  const identity = identityFromShape(shape);
  return { ...identity, takesThe: takesTheOf(identity, shape) };
}

/*
@description: Whether the item's name takes "The". The tooltip can drop it
("Quackenbirdt" for "The Quäckenbirdt"), so a bare name is settled by the
schema-corrected name (detectItemShape): its "The" means yes, its absence
means no once the schema was read, unknown without it. Anything with a word
in front never takes one.
*/
function takesTheOf(identity, shape) {
  if (identity.kind !== ITEM_KINDS.ITEM || identity.marketName !== identity.name) return false;
  if (/^The\s/.test(identity.name)) return true;
  return shape.nameCheckedBySchema ? false : null;
}

function identityFromShape(shape) {
  const identity = {
    kind: ITEM_KINDS.ITEM,
    name: shape.baseName,
    fullName: buildSteamMarketName(shape),
    marketName: buildSteamMarketName(shape),
    quality: shape.qualityName ?? null,
    // The tooltip shows no Strange tracking on an Unusual: unknown there.
    isStrange: shape.qualityName === "Strange" ? true : shape.qualityName === "Unusual" ? null : false,
    effectName: shape.unusualEffectName ?? null,
    effectNumber: shape.effectId ?? null,
    killstreakTier: shape.ksTier ?? 0,
    sheen: shape.sheenName ?? null,
    killstreaker: shape.killstreakerName ?? null,
    paint: shape.paintName ?? null,
    spell: shape.spellName ?? null,
    skin: null,
    skinNumber: null,
    wear: null,
    isAustralium: false,
    isFestivized: !!shape.isFestivized,
    isNonCraftable: !!shape.isUncraft,
    // A numbered crate keeps "Series #n" in its name ("Mann Co. Supply Crate
    // Series #26"); the classifieds searches filter by the number.
    crateSeries: Number(/\sSeries\s+#(\d+)$/i.exec(shape.baseName ?? "")?.[1]) || null,
    targetItem: null,
    // Looked up later, off the card's critical path (resolveItemDetails.js).
    defindex: null,
    targetDefindex: null,
  };

  if (shape.isKillstreakKit || shape.isFabricatorKit) {
    return {
      ...identity,
      kind: shape.isFabricatorKit ? ITEM_KINDS.FABRICATOR : ITEM_KINDS.KILLSTREAK_KIT,
      name: identity.fullName,
      isStrange: false,
      targetItem: (shape.isFabricatorKit ? shape.fabricatorKitTargetName : shape.killstreakKitTargetName) ?? null,
      targetDefindex: (shape.isFabricatorKit ? shape.fabricatorTargetDefindex : shape.kitTargetDefindex) ?? null,
      killstreakTier: (shape.isFabricatorKit ? shape.fabricatorKitTier : shape.killstreakKitTier) ?? null,
    };
  }

  if (shape.isTargetTool) {
    return {
      ...identity,
      kind: ITEM_KINDS.TARGET_TOOL,
      name: shape.targetToolBaseItemName,
      fullName: buildTargetToolFullName(shape.targetToolBaseItemName, shape.targetToolTargetName),
      targetItem: shape.targetToolTargetName ?? null,
      targetDefindex: shape.targetToolDefindex ?? null,
      quality: "Unique",
      isStrange: false,
    };
  }

  if (shape.isUnusualifier) {
    return {
      ...identity,
      kind: ITEM_KINDS.UNUSUALIFIER,
      isStrange: false,
      targetItem: shape.unusualifierTargetName ?? null,
      targetDefindex: shape.unusualifierTargetDefindex ?? null,
    };
  }

  if (shape.isWarPaintTool) {
    return {
      ...identity,
      kind: ITEM_KINDS.WAR_PAINT,
      name: shape.warPaintToolSkinName ?? null,
      skin: shape.warPaintToolSkinName ?? null,
      skinNumber: shape.warPaintToolTextureId ?? null,
      wear: shape.warPaintToolWearName ?? null,
      // skinDetection.js already ranks Unusual over Strange (and derives
      // warPaintToolQuality from the same qualityName); anything else is
      // scrap.tf's "Decorated Weapon" label.
      quality: shape.qualityName === "Unusual" ? "Unusual" : shape.qualityName === "Strange" ? "Strange" : "Unique",
      // Strange tracking is read before an effect promotes the quality to
      // Unusual (skinDetection.js's hasStrangeTracking).
      isStrange: shape.qualityName === "Strange" || !!shape.hasStrangeTracking,
    };
  }

  if (shape.isDecoratedWeapon && shape.weaponName) {
    return {
      ...identity,
      kind: ITEM_KINDS.DECORATED_WEAPON,
      name: shape.weaponName,
      skin: shape.skinName ?? null,
      skinNumber: shape.textureId ?? null,
      wear: shape.wearName ?? null,
      // Unusual over Strange over Unique (see #59). detectSkin already promotes
      // qualityName to Unusual for a skin with an effect, and to the skin's own
      // quality otherwise; anything else is scrap.tf's "Decorated Weapon" label.
      quality: shape.qualityName === "Unusual" ? "Unusual" : shape.qualityName === "Strange" ? "Strange" : "Unique",
      isStrange: !!shape.hasStrangeTracking || shape.skinQualityName === "Strange",
    };
  }

  // The tooltip names an Australium "Australium {weapon}"; the identity keeps
  // the word as a fact instead.
  if (hasLiteralAustraliumPrefix(shape.baseName)) {
    return { ...identity, name: shape.baseName.replace(/^Australium\s+/i, ""), isAustralium: true };
  }
  return identity;
}
