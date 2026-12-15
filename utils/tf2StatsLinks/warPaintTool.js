/*
@description: Standalone War Paint tool item type handling (see index.js for
this folder's overview).
*/

import { stripCraftabilityAndArticle } from "./common.js";

/**
 * Detect whether an item is a standalone War Paint tool (e.g. "Strange
 * Swashbuckled War Paint (Factory New)" or "Misfortunate War Paint (Factory
 * New)") - a skin not yet applied to a weapon, unlike a Decorated Weapon
 * (a weapon already wearing one, see decoratedWeapon.js). It comes in two
 * Valve qualities: a default one (id 15, backpack.tf calls it "Decorated
 * Weapon") and a Strange-tracking variant (id 11, same id Strange weapons
 * use) - the "Strange " prefix here is a genuine quality word, not a
 * literal-name false positive like LITERAL_NAME_QUALITY_EXCEPTIONS guards
 * against elsewhere.
 *
 * @param {string} itemNameRaw
 * @returns {{skinName: string, wearTier: string, isStrange: boolean, isNonCraftable: boolean} | null}
 */
export function matchWarPaintTool(itemNameRaw) {
  const { name, isNonCraftable } = stripCraftabilityAndArticle(itemNameRaw);

  const match = /^(Strange )?(.+) War Paint \((.+)\)$/i.exec(name);
  if (!match) return null;

  return {
    skinName: match[2].trim(),
    wearTier: match[3].trim(),
    isStrange: !!match[1],
    isNonCraftable,
  };
}
