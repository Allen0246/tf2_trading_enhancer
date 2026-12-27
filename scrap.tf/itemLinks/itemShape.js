/*
@description: Central identity-resolution step for the hover item card: turns
a hovered item's raw tooltip name + DOM element into one resolved "shape"
(quality, skin, killstreak tier, festivized, tool targets, every id link
building needs). skinDetection.js/toolVariants.js/tooltipData.js each
resolve one slice; links.js turns the finished shape into URLs.
*/
import { getEffectId, getItemDefindex, getItemNameByDefindex, getCanonicalItemName, getTauntNameByIcon, iconNameFromUrl, hasSchemaAccess } from "../../utils/tf2Schema.js";
import { getQualityNameFromClassList } from "../../utils/tf2Quality.js";
import { stripNamePrefix } from "../../utils/tf2ItemName.js";
import { findStrangeRank } from "../../utils/strangeRanks.js";
import { PAINT_IDS } from "../../utils/tf2AttributeIds.js";
import { getKillstreakTier } from "../shared/getKillstreakTier.js";
import { detectSkin } from "./skinDetection.js";
import { detectToolVariants } from "./toolVariants.js";
import {
  getUnusualEffectName,
  getSpellName,
  getLevel,
  getPaintName,
  getSheenName,
  getKillstreakerName,
  isFestivized,
  isMarkedUncraftableInTooltip,
  getStrangeScore,
} from "./tooltipData.js";

// Matches a Name Tag'd item's tooltip title: Steam shows `<Quality> "<custom
// name>"` instead of the item's real name (confirmed live: a Strange
// Wandering Wraith renamed to "FALL." has a tooltip title of
// `Strange "FALL."`, with the real item only identifiable via its own
// data-defindex). Captures whatever precedes the quote (the quality/prefix
// words, if any) separately from the quoted custom text itself. Some pages
// (seen live on a raffle) quote with two apostrophes instead:
// `Strange ''Thriller - Michael Jackson''`. A real item name never contains
// two apostrophes in a row, so that can't misfire.
const CUSTOM_NAME_PATTERN = /^(.*?)(?:"|'')(.+)(?:"|'')\s*$/;

/*
@description: Resolves a Name Tag'd item's tooltip title back to its real
item name via data-defindex/schema lookup (same technique as
skinDetection.js's own weaponName resolution), since every other piece of
this feature - quality/killstreak/kit/skin/spell detection, and every stats/
classifieds/Steam Market link built from any of it - depends on `name`
actually being the item's real name, not a player-chosen custom one. Returns
the raw name unchanged when it doesn't look Name Tag'd, or when the schema
lookup cannot resolve it (best effort, like skinDetection.js).
*/
async function resolveCustomNamedItem(name, itemEl) {
  const match = CUSTOM_NAME_PATTERN.exec(name);
  if (!match) return name;

  const defindexAttr = itemEl.getAttribute("data-defindex");
  const defindex = defindexAttr ? Number(defindexAttr) : null;
  const realName = defindex ? await getItemNameByDefindex(defindex) : null;

  return realName ? match[1] + realName : name;
}

/*
@description: Removes the Strange rank a player-listed item (auction, raffle)
carries in its scrap.tf title: "Fabulous Polar Pullover" (seen live, the rank
in place of "Strange", like in game; data-defindex of the Polar Pullover) has
to search "Polar Pullover". scrap.tf's own stock always has 0 kills, so its
titles never carry one. Australiums count kills too: "Hale's Own Australium
Rocket Launcher" (an Australium shares the normal weapon's defindex). Only removed when both hold: the title
ends with the schema's own name for the tile's data-defindex, and a rank name
(utils/strangeRanks.js) sits in the words before it. That keeps item names
that start with a rank word ("Dapper Disguise", "Sharp Dresser") and the other
words before the name ("Australium", a killstreak tier) intact.
@returns {{name: string, rankUnverified: boolean}} rankUnverified: the item
has a score above 0, so its title may carry a rank, and there is no item
schema (no Steam API key) to check it: every link built from the name could
be wrong (the card asks for the key instead).
*/
async function stripStrangeRank(name, itemEl) {
  const unchanged = { name, rankUnverified: false };

  const defindexAttr = itemEl.getAttribute("data-defindex");
  const realName = defindexAttr ? await getItemNameByDefindex(Number(defindexAttr)) : null;
  if (realName) {
    if (!name.endsWith(" " + realName)) return unchanged;
    const found = findStrangeRank(name.slice(0, -realName.length - 1));
    if (!found) return unchanged;
    return { name: found.without ? `${found.without} ${realName}` : realName, rankUnverified: false };
  }

  // With the schema, a defindex it doesn't know (or no defindex) is left as
  // it is: a key wouldn't help. Without it, any score above 0 asks for the
  // key (the user's rule): a rank needs a score, and no rank list is relied
  // on to spot one. A score of 0 (scrap.tf's own stock) never has a rank.
  if (await hasSchemaAccess()) return unchanged;
  return { name, rankUnverified: getStrangeScore(itemEl) > 0 };
}

const KILLSTREAK_PREFIX_BY_TIER = ["", "Killstreak ", "Specialized Killstreak ", "Professional Killstreak "];

/*
@description: Killstreak tier the item ITSELF carries via its own killstreakN
CSS class - distinct from a Killstreak Kit/Fabricator's own target tier (see
toolVariants.js), which is parsed from the tooltip NAME instead, not a class.
*/
function detectOwnKillstreakTier(itemEl) {
  const ksTier = getKillstreakTier(itemEl.classList);
  return { ksPrefix: KILLSTREAK_PREFIX_BY_TIER[ksTier], ksTier };
}

/*
@description: Resolves every schema/id-table-backed lookup detectItemShape
needs (Unusual effect id, Kit/Fabricator/Strangifier target weapon defindex,
Paint): every input is already-parsed name
data, every output is an id or null, kept apart from detectItemShape's
synchronous name parsing for readability.
@returns: exactly the id-related fields detectItemShape's own return object
needs (see call site) - not a separate public shape of its own.
*/
async function resolveShapeIds({
  unusualEffectName,
  isKillstreakKit,
  killstreakKitTargetName,
  isTargetTool,
  targetToolTargetName,
  isFabricatorKit,
  fabricatorKitTargetName,
  paintName,
}) {
  // Several destinations need an Unusual's numeric effect id; without it
  // they search every effect (the link catalogue marks them so).
  const effectId = unusualEffectName ? await getEffectId(unusualEffectName) : null;

  // Killstreak Kits target a weapon's separate "Upgradeable" schema entry, not
  // its normal drop defindex - confirmed live via Valve's schema: stock
  // weapons have two entries sharing the same item_name (e.g. both named
  // "Rocket Launcher"), a plain one ("TF_WEAPON_ROCKETLAUNCHER", defindex 18)
  // and an "Upgradeable " one ("Upgradeable TF_WEAPON_ROCKETLAUNCHER",
  // defindex 205) - Kits/Strangifiers/etc. target the latter. getItemDefindex
  // (tf2Schema.js) already prefers the Upgradeable variant when both exist.
  // The target item's defindex, for the item identity (the link catalogue's
  // stats links say "needs key" without it).
  const kitTargetDefindex = isKillstreakKit ? await getItemDefindex(killstreakKitTargetName) : null;
  const targetToolDefindex = isTargetTool ? await getItemDefindex(targetToolTargetName) : null;
  const fabricatorTargetDefindex = isFabricatorKit ? await getItemDefindex(fabricatorKitTargetName) : null;

  // The paint's own color, for the card's "Painted" line.
  const paintEntry = paintName ? PAINT_IDS[paintName] : null;

  return {
    effectId,
    kitTargetDefindex,
    targetToolDefindex,
    fabricatorTargetDefindex,
    paintEntry,
  };
}

/*
@description: Resolves an item's full identity (quality, skin/weapon,
killstreak tier, festivized, kit/fabricator/strangifier target, every id
needed to build a link, etc.) from its hovered DOM element and tooltip name.
This is the only async/schema-dependent step - everything in links.js that
consumes the returned shape is plain, synchronous string/URL building. Skin/
War Paint identity is delegated to skinDetection.js, and Kit/Fabricator/
Strangifier name matching to toolVariants.js - this function is the
orchestrator that resolves the rest and ties every piece together.
@args:
  - rawName: raw tooltip name of the item, possibly a Name Tag'd custom name
    rather than the item's real name (see resolveCustomNamedItem above)
  - itemEl: the hovered .item.hoverable element (source of quality/killstreak/
    craftability CSS classes and the data-content tooltip attribute)
@returns {ItemShape} - see the property comments below for what each field means.
*/
export async function detectItemShape(rawName, itemEl) {
  // --- CUSTOM NAME (Name Tag) RESOLUTION ---
  // Must happen before anything else below reads the name - a Name Tag
  // corrupts quality/skin/tool-variant detection just as much as it corrupts
  // the final display name if left unresolved.
  const nameTagResolved = await resolveCustomNamedItem(rawName, itemEl);
  // A player-listed Strange can carry its rank in the title, which breaks
  // every link the same way (see stripStrangeRank).
  const { name: rankStripped, rankUnverified } = await stripStrangeRank(nameTagResolved, itemEl);

  // scrap.tf's data-title text can be mis-spelled even for a genuine item
  // (see getCanonicalItemName). A no-op for quality-prefixed names, which
  // never match a schema key; it helps bare Unique-quality names. See #151.
  const name = await getCanonicalItemName(rankStripped);
  // Whether that correction could run: only then does a bare name without
  // "The" mean the item takes none.
  const nameCheckedBySchema = await hasSchemaAccess();

  // --- QUALITY DETECTION ---
  const classQualityName = getQualityNameFromClassList(itemEl.classList);
  // Reassigned below (inside detectSkin) if this turns out to be a Decorated
  // Weapon whose SKIN carries an Unusual effect independent of the base
  // item's own quality (e.g. a Strange-quality weapon with an Unusual-effect
  // skin) - see skinHasUnusualEffect.
  const initialUnusualEffectName = classQualityName === "Unusual" ? getUnusualEffectName(itemEl) : null;

  // --- WAR PAINT / DECORATED WEAPON (SKIN) DETECTION ---
  const skin = await detectSkin(name, itemEl, classQualityName, initialUnusualEffectName);
  const { qualityName, unusualEffectName } = skin;

  // --- KILLSTREAK DETECTION ---
  const { ksPrefix, ksTier } = detectOwnKillstreakTier(itemEl);
  // ksPrefix trimmed for display as its own modal line (e.g. "Professional
  // Killstreak") - it already reads naturally on its own for every tier
  // (including tier 1, which is just "Killstreak"), so no extra "Tier: "
  // label is needed the way Sheen/Killstreaker get one.
  const killstreakTierName = ksTier ? ksPrefix.trim() : null;

  // --- CRAFTABILITY DETECTION ---
  // The "uncraft" class is not always present (e.g. a Waterlogged Lab Coat
  // whose tooltip reads "Uncraftable"), so the tooltip text counts too.
  const isUncraft = itemEl.classList.contains("uncraft") || isMarkedUncraftableInTooltip(itemEl);

  // --- SHEEN / KILLSTREAKER / LEVEL / PAINT / SPELL DETECTION (tooltip data) ---
  const sheenName = getSheenName(itemEl);
  const killstreakerName = getKillstreakerName(itemEl);
  const level = getLevel(itemEl);
  const paintName = getPaintName(itemEl);
  const spellName = getSpellName(itemEl);

  // --- FESTIVIZED DETECTION ---
  // Like killstreak tier, "Festivized" isn't a CSS class or literal text in the
  // tooltip title - only visible in data-content (and a festive.svg mini-icon).
  // Confirmed live: it comes BEFORE the killstreak tier, and uses the full word
  // "Festivized" when combined with one, vs. the shorter "Festive" standalone
  // (e.g. "Strange Festivized Specialized Killstreak Australium Knife" vs.
  // "Festive Knife").
  const itemIsFestivized = isFestivized(itemEl);
  const festivePrefix = itemIsFestivized ? (ksPrefix ? "Festivized " : "Festive ") : "";

  // --- CLEAN NAME LOGIC ---
  // Strips whichever quality/killstreak prefix scrap.tf's raw name already
  // has (utils/tf2ItemName.js also handles the "Strange Part: ..."/"Strange
  // Count Transfer Tool" safeguards), so the canonical prefixes computed
  // above (qualityPrefix/festivePrefix/ksPrefix) can be re-added by links.js
  // without duplicating one. qualityName (the real, CSS-class-derived
  // quality) lets stripNamePrefix keep "Strange" in a literal item name it
  // does not hardcode.
  const baseName = stripNamePrefix(name, qualityName);

  // --- BOTKILLER DETECTION ---
  // A Botkiller weapon is a distinct, permanently-Strange weapon variant
  // ("{Grade} Botkiller {Weapon} Mk.{Tier}") - confirmed live via
  // marketplace.tf's own sbotkiller filter, which takes the grade word and
  // roman-numeral mark tier straight from the item's own name, no id table
  // needed: "Strange Carbonado Botkiller Wrench Mk.I" -> sbotkiller=
  // Carbonado_I. Matched against baseName (already quality-stripped) since
  // the grade word directly follows the quality word in the raw name.
  const botkillerMatch = /^(\w+) Botkiller (.+) Mk\.(I{1,3}|IV)$/i.exec(baseName);
  const isBotkiller = !!botkillerMatch;
  const botkillerGrade = botkillerMatch ? botkillerMatch[1] : null;
  const botkillerWeaponName = botkillerMatch ? botkillerMatch[2].trim() : null;
  const botkillerTier = botkillerMatch ? botkillerMatch[3].toUpperCase() : null;
  const botkillerSlug = isBotkiller ? `${botkillerGrade}_${botkillerTier}` : null;

  // --- TAUNT UNUSUALIFIER DETECTION ---
  // The title is just "Unusualifier" and its defindex (9258) is shared by
  // every target, but scrap.tf draws the tile with the target taunt's own
  // icon (seen live: background-image .../icons/taunt_the_bunnyhopper....png).
  // Always an Unusualifier; the taunt (and its defindex) only when the item
  // schema can read the icon, which needs a Steam Web API key. Without the
  // taunt, the link catalogue gives the links that need it the key hint.
  const isUnusualifier = baseName === "Unusualifier";
  const unusualifierTargetName = isUnusualifier ? await getTauntNameByIcon(iconNameFromUrl(itemEl.getAttribute("style"))) : null;
  const unusualifierTargetDefindex = unusualifierTargetName ? await getItemDefindex(unusualifierTargetName) : null;

  // --- KILLSTREAK KIT / KIT FABRICATOR / TARGET-ITEM TOOL (Strangifier) DETECTION ---
  const toolVariants = detectToolVariants(name);
  const {
    isKillstreakKit,
    killstreakKitTargetName,
    killstreakKitTier,
    killstreakKitTierWord,
    isTargetTool,
    targetToolTargetName,
    targetToolBaseItemName,
    isFabricatorKit,
    fabricatorKitTargetName,
    fabricatorKitTier,
    fabricatorKitTierWord,
  } = toolVariants;

  const {
    effectId,
    kitTargetDefindex,
    targetToolDefindex,
    fabricatorTargetDefindex,
    paintEntry,
  } = await resolveShapeIds({
    unusualEffectName,
    isKillstreakKit,
    killstreakKitTargetName,
    isTargetTool,
    targetToolTargetName,
    isFabricatorKit,
    fabricatorKitTargetName,
    paintName,
  });

  return {
    // --- base identity ---
    qualityName,
    isUncraft,
    baseName,
    // Whether the schema corrected the name (see itemIdentity.js's takesThe).
    nameCheckedBySchema,
    // The title may carry a Strange rank that can't be checked without the
    // item schema, so no link can be trusted (see stripStrangeRank).
    rankUnverified,

    // --- Botkiller weapon variant ---
    isBotkiller,
    botkillerGrade,
    botkillerWeaponName,
    botkillerTier,
    botkillerSlug,

    // --- killstreak tier on the item itself (not a Kit/Fabricator) ---
    ksPrefix,
    ksTier,
    killstreakTierName,

    // --- festivized ---
    isFestivized: itemIsFestivized,
    festivePrefix,

    // --- unusual effect ---
    unusualEffectName,
    effectId,

    // --- display-only attributes (data-content derived) ---
    sheenName,
    killstreakerName,
    level,
    paintName,
    paintEntry,
    spellName,

    // --- Decorated Weapon (skin already applied to a weapon) ---
    isDecoratedWeapon: skin.isDecoratedWeapon,
    skinName: skin.skinName,
    wearName: skin.wearName,
    weaponName: skin.weaponName,
    skinQualityName: skin.skinQualityName,
    skinHasUnusualEffect: skin.skinHasUnusualEffect,
    textureId: skin.textureId,
    // A skin whose weapon couldn't be looked up (needs the TF2 schema).
    skinWeaponUnresolved: !!skin.skinWeaponUnresolved,

    // --- standalone War Paint tool ---
    isWarPaintTool: skin.isWarPaintTool,
    warPaintToolSkinName: skin.warPaintToolSkinName,
    warPaintToolWearName: skin.warPaintToolWearName,
    warPaintToolQuality: skin.warPaintToolQuality,
    warPaintToolTextureId: skin.warPaintToolTextureId,
    // Whether Strange-tracking is attached, independent of qualityName -
    // see detectSkin's own hasStrangeTracking note (used by links.js's
    // marketplace.tf "sstrange" param for either skin branch).
    hasStrangeTracking: skin.hasStrangeTracking,

    // --- Killstreak Kit (crafting tool) ---
    isKillstreakKit,
    killstreakKitTargetName,
    killstreakKitTier,
    killstreakKitTierWord,
    kitTargetDefindex,

    // --- Killstreak Kit Fabricator ---
    isFabricatorKit,
    fabricatorKitTargetName,
    fabricatorKitTier,
    fabricatorKitTierWord,
    fabricatorTargetDefindex,

    // --- target-item tool (Strangifier, or a Strangifier Chemistry Set) ---
    isTargetTool,
    targetToolTargetName,
    targetToolBaseItemName,
    targetToolDefindex,

    // --- Taunt Unusualifier; its target taunt when the schema read it ---
    isUnusualifier,
    unusualifierTargetName,
    unusualifierTargetDefindex,
  };
}
