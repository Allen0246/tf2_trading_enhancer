/*
@description: Killstreak Kit item type handling (see index.js for this
folder's overview).
*/

import { stripCraftabilityAndArticle, KILLSTREAK_TIER_BY_WORD } from "./common.js";

/**
 * Detect whether an item is a Killstreak Kit (e.g. "Specialized Killstreak
 * Machina Kit") and split it into its target weapon's name and tier.
 * Expects the real name with the literal word "Killstreak" (scrap.tf's raw
 * names drop it, see scrap.tf/itemLinks/toolVariants.js): an optional tier
 * word, "Killstreak ", the target weapon name, then " Kit".
 *
 * @param {string} itemNameRaw
 * @returns {{targetName: string, tier: number, isNonCraftable: boolean} | null}
 */
export function matchKillstreakKit(itemNameRaw) {
  const { name, isNonCraftable } = stripCraftabilityAndArticle(itemNameRaw);

  const match = /^(Professional |Specialized )?Killstreak (.+) Kit$/i.exec(name);
  if (!match) return null;

  const tier = KILLSTREAK_TIER_BY_WORD[match[1]?.trim()] ?? 1;
  const targetName = match[2].trim();

  return { targetName, tier, isNonCraftable };
}
