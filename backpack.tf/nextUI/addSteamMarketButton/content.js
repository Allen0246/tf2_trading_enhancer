/*
@description: Adds a "Steam Market" button inside next.backpack.tf's
item-preview tooltip, on its own row right under the stntrading.eu /
marketplace.tf / mannco.store row. backpack.tf's own Steam price row only
shows up when it has a Steam price for the item; this button is always
there.

The link comes from the link catalogue (utils/tf2StatsLinks/linkCatalogue.js,
the Steam Community Market section): the item's listing page, narrowed by
the Unusual effect and, when the popup setting allows, the killstreaker and
sheen.

The listing page needs the exact market name, and that keeps an item's
"The" for a plain Unique ("The All-Father"), while the tooltip and its
Classifieds link drop it ("All-Father", confirmed live). So the resolver
looks the bare name up in the item schema. That needs the schema, so with no
Steam Web API key (and no saved copy of the schema) a bare Unique name gets
the key hint instead of a listing that may not exist. A name with anything
in front ("Strange All-Father") never has the "The" and needs no lookup.

The item name is rebuilt from the tooltip the same way
../addStnButton/content.js does (target tool, Killstreak Kit/Fabricator,
Decorated Weapon, or the plain prefixed name), and inserted only once
marketplace.tf's own button (and so its row) exists, retried when it
appears (same reasoning as that file's header note).
*/

import { resolveStatsAndClassifieds, buildTargetToolFullName } from "../../../utils/tf2StatsLinks/index.js";
import { linksFor, hrefFor, needsKeyFor, DESTINATIONS } from "../../../utils/tf2StatsLinks/linkCatalogue.js";
import { isSheenKillstreakerFilterEnabled } from "../../../utils/sheenKillstreakerFilterSetting.js";
import { applyApiKeyHint, STEAM_MARKET_KEY_HINT_TITLE } from "../../../utils/linkButtonStates.js";
import { buildTooltipButtonRow } from "../shared/tooltipButtonRow.js";
import {
  CLASSIFIEDS_BUTTON_SELECTOR,
  findTooltipRoot,
  readClassifiedsAnchorParams,
  findKnownEffectName,
  findKnownSkinName,
  findTooltipTitle,
  findKnownAttributes,
  killstreakTierFromAttributes,
  KILLSTREAK_TIER_PREFIXES,
  buildItemNameRaw,
  buildDecoratedWeaponNameRaw,
  isKillstreakToolName,
} from "../shared/tooltipItemDetails.js";

const STEAM_MARKET_BUTTON_CLASS = "tf2te-steam-market-button";
const MARKETPLACE_BUTTON_SELECTOR = ".tf2te-marketplace-tf-button";
const LABEL = "Steam Market";

function findMarketplaceButton(classifiedsAnchor) {
  return findTooltipRoot(classifiedsAnchor).querySelector?.(MARKETPLACE_BUTTON_SELECTOR) ?? null;
}

function findExistingSteamMarketButton(classifiedsAnchor) {
  return findTooltipRoot(classifiedsAnchor).querySelector?.(`.${STEAM_MARKET_BUTTON_CLASS}`) ?? null;
}

async function addSteamMarketButtonTo(classifiedsAnchor) {
  const href = classifiedsAnchor.getAttribute("href");
  const { itemName, qualityId, targetItem, isAustralium, knownEffectId, isStrangeElevated, isNonCraftable } = readClassifiedsAnchorParams(classifiedsAnchor);
  if (!itemName) return;

  const knownEffectName = findKnownEffectName(classifiedsAnchor);
  const knownSkinName = findKnownSkinName(classifiedsAnchor);
  const { knownSheenName, knownKillstreakerName, knownSpellName, knownWearTier, knownPaintName, isFestivized, isBasicKillstreak } =
    findKnownAttributes(classifiedsAnchor);
  const tooltipTitle = findTooltipTitle(classifiedsAnchor);
  const sheenKillstreakerFilter = await isSheenKillstreakerFilterEnabled();

  const signature = [
    href,
    knownEffectName,
    knownSkinName,
    knownSheenName,
    knownKillstreakerName,
    knownSpellName,
    knownWearTier,
    knownPaintName,
    isFestivized,
    isBasicKillstreak,
    tooltipTitle,
    sheenKillstreakerFilter,
  ].join("|");
  // Same applied/pending signature pair as ../addStnButton/content.js (see
  // its notes): only skip when a button already shows this exact state, and
  // let a newer hover's resolve win over an older one.
  if (findExistingSteamMarketButton(classifiedsAnchor) && classifiedsAnchor.dataset.tf2teSteamMarketSignature === signature) return;
  classifiedsAnchor.dataset.tf2teSteamMarketPendingSignature = signature;

  const killstreakTier = killstreakTierFromAttributes(knownSheenName, knownKillstreakerName, isBasicKillstreak);

  const itemNameRaw = targetItem
    ? buildTargetToolFullName(itemName, targetItem)
    : isKillstreakToolName(tooltipTitle)
      ? tooltipTitle
      : knownSkinName && knownWearTier
        ? buildDecoratedWeaponNameRaw(knownSkinName, itemName, qualityId, knownWearTier, isNonCraftable)
        : buildItemNameRaw(itemName, qualityId, {
            isFestivized,
            isAustralium,
            isStrangeElevated,
            isNonCraftable,
            killstreakPrefix: KILLSTREAK_TIER_PREFIXES[killstreakTier],
          });

  const resolved = await resolveStatsAndClassifieds(itemNameRaw, {
    knownEffectName,
    knownEffectId,
    knownSheenName,
    knownKillstreakerName,
    knownSpellName,
    knownKillstreakTier: killstreakTier,
    knownPaintName,
  });
  if (classifiedsAnchor.dataset.tf2teSteamMarketPendingSignature !== signature) return;

  const links = linksFor(resolved.itemIdentity, { sheenKillstreakerFilter });
  const steamMarketHref = hrefFor(links, DESTINATIONS.STEAM_MARKET);
  // A bare name the schema couldn't settle "The" for (see the header note).
  const needsKey = needsKeyFor(links, DESTINATIONS.STEAM_MARKET);
  if (!steamMarketHref && !needsKey) return;

  const marketplaceButton = findMarketplaceButton(classifiedsAnchor);
  const existing = findExistingSteamMarketButton(classifiedsAnchor);
  if (!existing && !marketplaceButton) return; // retried once marketplace.tf's button appears

  const row = buildTooltipButtonRow(classifiedsAnchor, { href: steamMarketHref || "", label: LABEL, markerClass: STEAM_MARKET_BUTTON_CLASS });
  if (needsKey) applyApiKeyHint(row.firstChild, { label: LABEL, title: STEAM_MARKET_KEY_HINT_TITLE });

  // Replaced whole (not patched), so a reused tooltip switching between a
  // link and the key hint never keeps the other state's leftovers.
  if (existing) existing.parentElement.replaceWith(row);
  else marketplaceButton.parentElement.insertAdjacentElement("afterend", row);
  classifiedsAnchor.dataset.tf2teSteamMarketSignature = signature;
}

function scan(root) {
  root.querySelectorAll?.(CLASSIFIEDS_BUTTON_SELECTOR).forEach((anchor) => {
    addSteamMarketButtonTo(anchor);
  });
}

function retryForMarketplaceButton(marketplaceButton) {
  findTooltipRoot(marketplaceButton).querySelectorAll?.(CLASSIFIEDS_BUTTON_SELECTOR).forEach((anchor) => addSteamMarketButtonTo(anchor));
}

function handleAddedNode(node) {
  if (node.matches?.(CLASSIFIEDS_BUTTON_SELECTOR)) {
    addSteamMarketButtonTo(node);
  } else {
    scan(node);
  }

  if (node.matches?.(MARKETPLACE_BUTTON_SELECTOR)) {
    retryForMarketplaceButton(node);
  } else {
    node.querySelectorAll?.(MARKETPLACE_BUTTON_SELECTOR).forEach(retryForMarketplaceButton);
  }
}

export function addSteamMarketButton() {
  scan(document);

  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        handleAddedNode(node);
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}
