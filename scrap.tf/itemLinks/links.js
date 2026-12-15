/*
@description: The item card's Steam market name, built from the item shape
(itemShape.js) with no DOM access. Every outbound link comes from the link
catalogue (utils/tf2StatsLinks/linkCatalogue.js) through the item identity
(itemIdentity.js), which takes its full and market name from here.
*/

/*
@description: Builds the Steam Community Market item name for this item.

Unlike backpack.tf, Steam's market_hash_name keeps quality and killstreak
prefixes as part of the name instead of splitting them into their own URL
segments - rebuild the full name from the same quality/killstreak data
already resolved by itemShape.js, rather than trusting the raw tooltip text:
quality words like "Strange"/"Vintage" do appear literally in it, but
"Killstreak"/"Specialized Killstreak"/"Professional Killstreak"/"Unusual"
don't - those are only conveyed via the item's CSS class, so relying on the
raw text silently dropped them (e.g. "Strange Australium Knife" instead of
"Strange Specialized Killstreak Australium Knife").

"Unique" and "Decorated Weapon" are both excluded from the prefix: "Unique"
because it's TF2's baseline/default quality and never shown as a word on
Steam, and "Decorated Weapon" because - unlike every other entry in
QUALITY_ID_BY_NAME - it's backpack.tf's own internal label for that quality
slot (see utils/tf2Quality.js), not a word Steam (or the game) ever actually
displays; a plain (non-Strange) Decorated Weapon's real market_hash_name is
just "{Skin} {Weapon} ({Wear})", the same as its in-game name.

Branches on shape.isDecoratedWeapon and builds the name from
shape.skinName/weaponName/wearName (see skinDetection.js's own note on
resolving them from the skin-preview image URL, since scrap.tf's own raw
tooltip title isn't reliably parseable for skin/wear text at all) rather
than the generic baseName-based return, which for a Decorated Weapon is
just the bare weapon name, not "{skin} {weapon} ({wear})". Steam's real
market_hash_name here is NOT the "{weapon} | {skin} ({wear})" pipe format
CS:GO-style skins use - per this doc comment's own already-confirmed
convention, it's the same plain space-joined "{skin} {weapon} ({wear})"
shape as the item's in-game name (see resolveItemDetails.js's own
decoratedWeaponDisplayName).
See #97.
*/
export function buildSteamMarketName(shape) {
  if (shape.isKillstreakKit) {
    // Killstreak Kits need "Killstreak" reinserted here too, but unlike the
    // stats page (generic name + defindex suffix), Steam's market_hash_name
    // keeps the target weapon's name: "Professional Killstreak Rocket
    // Launcher Kit", confirmed live - not "Professional Rocket Launcher Kit".
    return `${shape.killstreakKitTierWord}Killstreak ${shape.killstreakKitTargetName} Kit`;
  }

  if (shape.isFabricatorKit) {
    // Same "Killstreak" reinsertion as the Kit case above, and for the same
    // reason (see toolVariants.js's own fabricatorKitTierWord note) -
    // confirmed live: scrap.tf's "Specialized Conniver's Kunai Kit
    // Fabricator" is Steam's "Specialized Killstreak Conniver's Kunai Kit
    // Fabricator".
    return `${shape.fabricatorKitTierWord}Killstreak ${shape.fabricatorKitTargetName} Kit Fabricator`;
  }

  const qualityPrefix = shape.qualityName !== "Unique" && shape.qualityName !== "Decorated Weapon" ? `${shape.qualityName} ` : "";

  // Confirmed live: "Unusual Taunt: The Bunnyhopper Unusualifier" (Steam
  // Market and stntrading.eu).
  if (shape.isUnusualifier && shape.unusualifierTargetName) {
    return `${qualityPrefix}${shape.unusualifierTargetName} ${shape.baseName}`;
  }

  // A Strange-tracking Unusual skin is "Strange Unusual ..." on Steam
  // ("Strange Unusual Professional Killstreak Star Crossed Iron Bomber
  // (Factory New)"); qualityName alone says only Unusual.
  if (shape.isDecoratedWeapon && shape.skinName && shape.weaponName && shape.wearName) {
    const isStrange = shape.hasStrangeTracking || shape.skinQualityName === "Strange";
    const prefix = shape.qualityName === "Unusual" && isStrange ? "Strange Unusual " : qualityPrefix;
    return `${prefix}${shape.ksPrefix}${shape.skinName} ${shape.weaponName} (${shape.wearName})`;
  }

  // A War Paint's market name never says "Unusual" (its effect is a separate
  // attribute), only "Strange" for a Strange-tracking one: "Strange Autumn
  // Mk.II War Paint (Factory New)", the name pricedb.io lists it under too.
  if (shape.isWarPaintTool && shape.warPaintToolSkinName && shape.warPaintToolWearName) {
    const isStrange = shape.qualityName === "Strange" || shape.hasStrangeTracking;
    return `${isStrange ? "Strange " : ""}${shape.warPaintToolSkinName} War Paint (${shape.warPaintToolWearName})`;
  }

  return `${qualityPrefix}${shape.festivePrefix}${shape.ksPrefix}${shape.baseName}`;
}
