/*
@description: Decorated Weapon (War Paint applied to a weapon) item type
handling (see index.js for this folder's overview).
*/

import { WEAR_TIER_IDS, findSkinNamePrefix } from "../warpaints.js";
import { stripCraftabilityAndArticle, KILLSTREAK_TIER_BY_WORD } from "./common.js";

/**
 * Detect whether an item is a Decorated Weapon (a War Paint skin already
 * applied to a weapon, e.g. "Necromanced Black Box (Battle Scarred)") and
 * split it into skin name, weapon name, wear tier, and Strange-tracking
 * state.
 *
 * Works from name text alone (unlike scrap.tf/itemLinks/skinDetection.js,
 * which has the item's data-defindex), where skin and weapon are joined with
 * no separator ("{skin}{weapon}"): the longest known skin name
 * (findSkinNamePrefix, bundled warpaints.json) that prefixes the remaining
 * name is the skin. No schema/API lookup needed.
 *
 * @param {string} itemNameRaw
 * @param {{requireWearTier?: boolean}} [options] - requireWearTier (default
 * true) makes a name without a "(Wear Tier)" suffix (nearly every name) return
 * null immediately, without the async findSkinNamePrefix lookup. Only
 * steamcommunity.com/itemQuickLinks/content.js passes false, for a
 * non-marketable item (see the inline note below).
 * @returns {Promise<{skinName: string, weaponName: string, wearTier: ?string, isStrange: boolean, isUnusual: boolean, isFestivized: boolean, isNonCraftable: boolean, killstreakTier: number} | null>}
 */
export async function matchDecoratedWeapon(itemNameRaw, { requireWearTier = true } = {}) {
  const { name, isNonCraftable } = stripCraftabilityAndArticle(itemNameRaw);

  const wearSuffixMatch = new RegExp(`^(.+?)\\s*\\((${Object.keys(WEAR_TIER_IDS).join("|")})\\)\\s*$`).exec(name);
  // A non-marketable (untradeable) item has no Community Market link to
  // resolve a full market_hash_name from (see
  // steamcommunity.com/itemQuickLinks/content.js's own resolveRealItemName),
  // and Steam's own on-page item title never carries a Decorated Weapon's
  // wear tier at all either way (only the market_hash_name does), so a wear
  // suffix simply isn't always there to anchor on.
  //
  // So itemQuickLinks opts out of requireWearTier for a non-marketable item
  // whose recovered name (via the Collection checkmark marker, see
  // resolveRealItemName) is known to be "{skin}{weapon}" with no wear tier. See #18.
  if (!wearSuffixMatch && requireWearTier) return null;

  let preWearName = wearSuffixMatch ? wearSuffixMatch[1].trim() : name;
  const wearTier = wearSuffixMatch ? wearSuffixMatch[2].trim() : null;

  // A standalone War Paint tool also matches this "(Wear Tier)" suffix -
  // warPaintTool.js's matchWarPaintTool already owns that case (ends in the
  // literal word "War Paint"), so bail here rather than double-handle it.
  if (/\bWar Paint$/i.test(preWearName)) return null;

  const isStrange = /^Strange\s+/i.test(preWearName);
  if (isStrange) preWearName = preWearName.replace(/^Strange\s+/i, "").trim();

  // Steam's own text always uses the literal quality word "Unusual", same
  // as it does for every other quality. "Strange" directly ahead of it (if
  // present, stripped above) is just an add-on Strange-tracking descriptor
  // here, not this item's real persisted quality - Unusual is, which is why
  // isUnusual takes priority over isStrange in both builders below. See #100.
  const isUnusual = /^Unusual\s+/i.test(preWearName);
  if (isUnusual) preWearName = preWearName.replace(/^Unusual\s+/i, "").trim();

  // "Festivized " sits right after the quality word(s) and before
  // everything else in Valve's own naming order (same confirmed-live
  // position resolveClassifiedsFilters' own generic branch already
  // documents: "Strange Festivized Professional Killstreak Australium
  // Force-a-Nature"), stripped here the same as the Killstreak-tier/Unusual
  // words above. See #101.
  const isFestivized = /^Festivized\s+/i.test(preWearName);
  if (isFestivized) preWearName = preWearName.replace(/^Festivized\s+/i, "").trim();

  // A market_hash_name (e.g. "Strange Professional Killstreak Dead Reckoner
  // Revolver (Factory New)") can carry a Killstreak tier between quality and
  // skin, and findSkinNamePrefix needs the skin at the front. The tier is
  // returned too (0 when the name has none); resolveClassifiedsFilters still
  // prefers a caller's own knownKillstreakTier over it, since an on-page
  // title (unlike a market_hash_name) may leave the tier out. See #102.
  const killstreakMatch = /^(Professional |Specialized )?Killstreak\s+/i.exec(preWearName);
  const killstreakTier = killstreakMatch ? KILLSTREAK_TIER_BY_WORD[killstreakMatch[1]?.trim()] ?? 1 : 0;
  if (killstreakMatch) preWearName = preWearName.slice(killstreakMatch[0].length).trim();

  const skinName = await findSkinNamePrefix(preWearName);
  if (!skinName) return null;

  const weaponName = preWearName.slice(skinName.length).trim();
  if (!weaponName) return null;

  return { skinName, weaponName, wearTier, isStrange, isUnusual, isFestivized, isNonCraftable, killstreakTier };
}
