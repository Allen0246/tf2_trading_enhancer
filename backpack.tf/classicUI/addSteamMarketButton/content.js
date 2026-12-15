/*
@description: Adds a "Steam Market" button into classic backpack.tf's item
hover popover, on its own row under the stntrading.eu / marketplace.tf /
mannco.store row (the "tertiary" row ../linkButtonsRow.js manages), the same
layout as the next.backpack.tf tooltip's version
(../../nextUI/addSteamMarketButton/content.js, see its header note).

The link comes from the link catalogue (the Steam Community Market section):
the item's listing page, narrowed by the Unusual effect and, when the popup
setting allows, the killstreaker and sheen. The listing needs an item's
"The" ("The All-Father"), which the classifieds link drops: the popover's
title keeps it ("The Team Captain", confirmed live), else the resolver asks
the item schema, and with neither (no title, no Steam Web API key) a bare
name gets the key hint instead.

Same popover-parsing pipeline as ../addStnButton/content.js
(../popoverItemDetails.js).
*/

import { resolveStatsAndClassifieds } from "../../../utils/tf2StatsLinks/index.js";
import { linksFor, hrefFor, needsKeyFor, DESTINATIONS } from "../../../utils/tf2StatsLinks/linkCatalogue.js";
import { isSheenKillstreakerFilterEnabled } from "../../../utils/sheenKillstreakerFilterSetting.js";
import { applyApiKeyHint, STEAM_MARKET_KEY_HINT_TITLE } from "../../../utils/linkButtonStates.js";
import { findExistingLinkButton, insertLinkButton } from "../linkButtonsRow.js";
import {
  findPopoverRoot,
  findKnownEffectName,
  findKnownSheenName,
  findKnownKillstreakerName,
  findKnownSpellName,
  findKnownPaintName,
  findTargetToolFullName,
  readClassifiedsLinkParams,
  findPopoverTitleText,
  buildItemNameRaw,
  buildSchemaDecoratedWeaponName,
  watchAdditionalLinksRows,
} from "../popoverItemDetails.js";

const STEAM_MARKET_BUTTON_CLASS = "tf2te-steam-market-button";
const LABEL = "Steam Market";

// Copies the popover's own first button's class, the same way
// ../addStnButton/content.js's buildStnButtonEl does.
function buildSteamMarketButtonEl(referenceButton, href) {
  const button = document.createElement("a");
  button.className = referenceButton.className || "btn btn-default btn-xs";
  button.classList.add(STEAM_MARKET_BUTTON_CLASS);
  if (href) button.setAttribute("href", href);
  button.setAttribute("target", "_blank");
  button.setAttribute("rel", "noopener noreferrer");

  const label = document.createElement("span");
  label.textContent = LABEL;
  button.appendChild(label);

  return button;
}

async function addSteamMarketButtonTo(additionalLinksEl) {
  const root = findPopoverRoot(additionalLinksEl);
  if (!root) return;
  if (findExistingLinkButton(root, STEAM_MARKET_BUTTON_CLASS)) return;

  const params = readClassifiedsLinkParams(root);
  if (!params) return;
  const { itemName, qualityId, killstreakTier, isAustralium, isNonCraftable, knownEffectId, isStrangeElevated } = params;

  const itemNameRaw =
    findTargetToolFullName(root, itemName).fullName ??
    buildSchemaDecoratedWeaponName(itemName, qualityId) ??
    buildItemNameRaw(itemName, qualityId, { isNonCraftable, killstreakTier, isAustralium, isStrangeElevated });

  const resolved = await resolveStatsAndClassifieds(itemNameRaw, {
    knownEffectName: findKnownEffectName(root),
    knownEffectId,
    knownSheenName: findKnownSheenName(root),
    knownKillstreakerName: findKnownKillstreakerName(root),
    knownPaintName: findKnownPaintName(root),
    knownSpellName: findKnownSpellName(root),
    knownKillstreakTier: killstreakTier,
    shownName: findPopoverTitleText(root),
  });

  const sheenKillstreakerFilter = await isSheenKillstreakerFilterEnabled();
  const links = linksFor(resolved.itemIdentity, { sheenKillstreakerFilter });
  const href = hrefFor(links, DESTINATIONS.STEAM_MARKET);
  // A bare name the schema couldn't settle "The" for (see the header note).
  const needsKey = needsKeyFor(links, DESTINATIONS.STEAM_MARKET);
  if (!href && !needsKey) return;

  // The popover may have closed (DOM torn down) or already gotten a button
  // while the resolve above was in flight.
  if (!additionalLinksEl.isConnected) return;
  if (findExistingLinkButton(root, STEAM_MARKET_BUTTON_CLASS)) return;

  const referenceButton = additionalLinksEl.children?.[0];
  if (!referenceButton) return; // markup changed - don't guess where/how to build it

  const button = buildSteamMarketButtonEl(referenceButton, href);
  if (needsKey) applyApiKeyHint(button, { label: LABEL, title: STEAM_MARKET_KEY_HINT_TITLE });
  insertLinkButton(root, additionalLinksEl, button, STEAM_MARKET_BUTTON_CLASS);
}

export function addSteamMarketButton() {
  watchAdditionalLinksRows(addSteamMarketButtonTo);
}
