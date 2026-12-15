/*
@description: Killstreak Kit Fabricator item type handling (see index.js for
this folder's overview).
*/

import { stripCraftabilityAndArticle, KILLSTREAK_TIER_BY_WORD } from "./common.js";

/**
 * Detect whether an item is a Killstreak Kit Fabricator (e.g. "Professional
 * Killstreak Rocket Launcher Kit Fabricator") - the crafting tool that
 * PRODUCES a Kit, not the Kit itself - and split it into its target weapon's
 * name and tier. Same shape/parsing as matchKillstreakKit (killstreakKit.js),
 * just matching the "Kit Fabricator" suffix instead of "Kit" alone (no
 * overlap between the two: this regex requires " Fabricator" at the end,
 * which matchKillstreakKit's own `$`-anchored " Kit" ending never matches).
 *
 * A Fabricator's own stats priceindex encodes its tier as a fixed per-tier
 * prefix, NOT the tier number itself the way a Kit's priceindex does -
 * confirmed live: every Professional Fabricator uses a "6526-6" prefix and
 * every Specialized one uses "6523-6", regardless of target weapon (see
 * FABRICATOR_PRICEINDEX_PREFIX_BY_TIER below). Basic tier is unconfirmed -
 * TF2 may not even have a standalone "Killstreak Kit Fabricator" (no tier
 * word) as its own catalog item the way Kits do.
 *
 * @param {string} itemNameRaw
 * @returns {{targetName: string, tier: number, isNonCraftable: boolean} | null}
 */
export function matchFabricatorKit(itemNameRaw) {
  const { name, isNonCraftable } = stripCraftabilityAndArticle(itemNameRaw);

  const match = /^(Professional |Specialized )?Killstreak (.+) Kit Fabricator$/i.exec(name);
  if (!match) return null;

  const tier = KILLSTREAK_TIER_BY_WORD[match[1]?.trim()] ?? 1;
  const targetName = match[2].trim();

  return { targetName, tier, isNonCraftable };
}

// Fixed stats priceindex prefix per Fabricator tier, confirmed for
// Professional (3) and Specialized (2) regardless of target weapon. No Basic
// (1) entry: it is unconfirmed whether a tier-less Fabricator exists, so
// callers return no stats link rather than guess. Also used by
// scrap.tf/itemLinks/itemShape.js.
export const FABRICATOR_PRICEINDEX_PREFIX_BY_TIER = { 3: "6526-6", 2: "6523-6" };
