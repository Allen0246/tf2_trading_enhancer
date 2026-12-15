/*
@description: The four Killstreak tiers of a TF2 weapon, and how backpack.tf
puts a tier into its addresses. Pure (no page access), shared by the tier
switchers on backpack.tf and by the link builders that add a tier's name
prefix to an item name.

backpack.tf names the same tier two ways:
- in a /stats address, as a prefix on the item name path part
  ("/stats/Unique/Professional Killstreak Rocket Launcher/Tradable/Craftable");
- in a /classifieds search, as the killstreak_tier parameter (0 to 3).
*/

export const KILLSTREAK_TIERS = Object.freeze(
  [
    { tier: 0, label: "No Kit", namePrefix: "", color: "#000000" },
    { tier: 1, label: "Normal KS", namePrefix: "Killstreak ", color: "#5B6060" },
    { tier: 2, label: "Specialized KS", namePrefix: "Specialized Killstreak ", color: "#68765C" },
    { tier: 3, label: "Professional KS", namePrefix: "Professional Killstreak ", color: "#B15820" },
  ].map((entry) => Object.freeze(entry))
);

// Tier number -> item name prefix ("" for no kit).
export const KILLSTREAK_TIER_PREFIXES = Object.freeze(Object.fromEntries(KILLSTREAK_TIERS.map(({ tier, namePrefix }) => [tier, namePrefix])));

// Longest prefix first: "Professional Killstreak " and "Specialized
// Killstreak " both end in "Killstreak ".
const PREFIXED_TIERS = KILLSTREAK_TIERS.filter(({ namePrefix }) => namePrefix).sort((a, b) => b.namePrefix.length - a.namePrefix.length);

function isTier(tier) {
  return Number.isInteger(tier) && tier >= 0 && tier < KILLSTREAK_TIERS.length;
}

/*
@description: The tier an item name carries, from its prefix (any letter
case, as backpack.tf's addresses don't always match TF2's casing).
@returns {number} 0 (no prefix) to 3.
*/
export function tierFromItemName(itemName) {
  const lower = String(itemName ?? "").toLowerCase();
  return PREFIXED_TIERS.find(({ namePrefix }) => lower.startsWith(namePrefix.toLowerCase()))?.tier ?? 0;
}

/*
@description: The item name with the given tier's prefix in place of
whatever tier prefix it had ("Specialized Killstreak Bill's Hat", 3 ->
"Professional Killstreak Bill's Hat"; tier 0 removes the prefix).
*/
export function withTierPrefix(itemName, tier) {
  const name = String(itemName ?? "");
  const current = KILLSTREAK_TIERS[tierFromItemName(name)].namePrefix;
  const bare = name.slice(current.length);
  return (isTier(tier) ? KILLSTREAK_TIERS[tier].namePrefix : "") + bare;
}

// The item name part of a /stats/{quality}/{item}/... path: its index in
// pathname.split("/"), whose first part is the empty string before "/".
const STATS_ITEM_PART = 3;

function statsItemName(pathname) {
  const parts = String(pathname ?? "").split("/");
  if (parts[1] !== "stats" || !parts[STATS_ITEM_PART]) return null;
  try {
    return { parts, itemName: decodeURIComponent(parts[STATS_ITEM_PART]) };
  } catch {
    return null; // a malformed %-escape: not something to rewrite
  }
}

/*
@description: The tier a /stats page shows, read off its item name.
@returns {number} 0 to 3; 0 for anything that isn't a /stats item path.
*/
export function tierFromStatsPath(pathname) {
  const found = statsItemName(pathname);
  return found ? tierFromItemName(found.itemName) : 0;
}

/*
@description: The /stats path for the same item at another tier. Only the
item name part changes; quality, tradability, craftability and an effect id
or other trailing parts stay exactly as they were. A path that isn't a /stats
item path comes back unchanged.
*/
export function statsPathForTier(pathname, tier) {
  const found = statsItemName(pathname);
  if (!found) return String(pathname ?? "");
  const { parts, itemName } = found;
  parts[STATS_ITEM_PART] = encodeURIComponent(withTierPrefix(itemName, tier));
  return parts.join("/");
}

/*
@description: The tier a /classifieds search filters on (killstreak_tier);
no or an unknown value counts as 0.
@param {URL|string} url
*/
export function tierFromClassifiedsUrl(url) {
  const tier = Number(new URL(url).searchParams.get("killstreak_tier"));
  return isTier(tier) ? tier : 0;
}

/*
@description: The same /classifieds search at another tier: every other
filter kept, the page number dropped (the other tier has its own number of
result pages, so staying on page 3 could land past the last one).
@param {URL|string} url
@returns {string} the full address.
*/
export function classifiedsUrlForTier(url, tier) {
  const next = new URL(url);
  next.searchParams.set("killstreak_tier", String(isTier(tier) ? tier : 0));
  next.searchParams.delete("page");
  return next.href;
}
