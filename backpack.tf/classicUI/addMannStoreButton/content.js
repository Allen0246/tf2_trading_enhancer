/*
@description: Adds a "mannco.store" button into classic backpack.tf's item
hover popover, inserted into the shared "secondary" link-buttons row
../linkButtonsRow.js manages (stntrading.eu, marketplace.tf, mannco.store, in
that fixed order - see that file's own header note) - same placement/architecture
as this feature's own sibling buttons (../addGladiatorButton/content.js,
../addPricedbButton/content.js) in this folder.

Unlike those two, this file needs mannco.store's own STRUCTURED filter params
(search/quality/killstreak/sheen/killstreaker/paint/warpaints/effect), not one
joined display-name string - same param shapes
../../nextUI/addMannStoreButton/content.js's own header note documents
(confirmed live against several real mannco.store/tf2 search URLs), built here
from this popover's own classifieds href + "Label: value" Item Details lines
instead of next.backpack.tf's Vue tooltip - same DOM-reading helpers
../popoverItemDetails.js provides.

Two confirmed differences from the next.backpack.tf version, both flagged
rather than silently guessed at:
- Festivized: classic's own classifieds href has NO Festivized signal at all
  (confirmed live - see ../addMarketplaceButton/content.js's own header note),
  so the "festivized" param is omitted entirely here (mannco treats an absent
  param as "don't care", same as its own "unique"/"unusual" filter examples
  that never touched that dropdown) rather than guessed as "No festivized",
  which next.backpack.tf's version CAN state with certainty.
- Australium: unlike next.backpack.tf's tooltip title text (which embeds
  "Australium" as a literal word in itemName - see
  ../../nextUI/addPricedbButton/content.js's own header note), classic's own
  "item" param is structurally clean of it (a separate australium=1/-1 param
  instead) - manually prepended into the search text here to match, following
  the word ordering confirmed live from mannco's own item-PAGE slug examples
  (NOT independently confirmed for the filtered-search "search" param
  specifically - an assumption, not a confirmed-live fact).
*/

import { QUALITY_NAME_BY_ID } from "../../../utils/tf2Quality.js";
import { ITEM_KINDS } from "../../../utils/tf2StatsLinks/itemIdentity.js";
import { linksFor, hrefFor, DESTINATIONS } from "../../../utils/tf2StatsLinks/linkCatalogue.js";
import { findExistingLinkButton, insertLinkButton } from "../linkButtonsRow.js";
import { isSheenKillstreakerFilterEnabled } from "../../../utils/sheenKillstreakerFilterSetting.js";
import {
  findPopoverRoot,
  findKnownEffectName,
  findKnownSheenName,
  findKnownKillstreakerName,
  findKnownPaintName,
  findTargetToolFullName,
  readClassifiedsLinkParams,
  watchAdditionalLinksRows,
} from "../popoverItemDetails.js";

// Cached rather than read fresh (async) on every button build - this file's
// own addMannStoreButtonTo is fully synchronous (no network/schema call
// needed at all). Started by addMannStoreButton() at feature start-up (see
// its own note), and lazily by buildMannStoreHref below as a fallback -
// never at module load, which keeps a plain import of this file
// side-effect-free (no top-level chrome.* call).
// Kept live afterward via chrome.storage.onChanged, same "read once, react to
// changes" pattern used elsewhere in this extension - a toggle flip mid-session is picked up on the NEXT popover/tab render, not
// instantly, same latency this feature's every other DOM-scraped signal
// already has.
let sheenKillstreakerFilterEnabled = true;
let sheenKillstreakerFilterWatcherStarted = false;
function ensureSheenKillstreakerFilterWatcher() {
  if (sheenKillstreakerFilterWatcherStarted) return;
  sheenKillstreakerFilterWatcherStarted = true;
  isSheenKillstreakerFilterEnabled().then((enabled) => {
    sheenKillstreakerFilterEnabled = enabled;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.sheenKillstreakerFilterEnabled) {
      sheenKillstreakerFilterEnabled = changes.sheenKillstreakerFilterEnabled.newValue !== false;
    }
  });
}

const MANNSTORE_BUTTON_CLASS = "tf2te-mannco-store-button";

// Confirmed live, same " | (wear)"-joined shape
// ../popoverItemDetails.js's own SKINNED_WEAPON_PATTERN documents, extended to also capture the trailing "(Wear Tier)" - mannco.store's own
// search/warpaints params want the BARE weapon name and skin name kept
// separate (unlike gladiator.tf/pricedb.io's own single joined display-name
// string), so wear has to be split off here too, not just skin from weapon.
const SKINNED_WEAPON_PATTERN = /^(.+?)\s*\|\s*(.+?)\s*\([^)]+\)\s*$/;

function splitDecoratedWeapon(itemName) {
  const match = SKINNED_WEAPON_PATTERN.exec(itemName);
  if (!match) return null;
  const [, skinName, weaponName] = match;
  return { skinName: skinName.trim(), weaponName: weaponName.trim() };
}

/*
@description: classic backpack.tf's reader for the item identity (see
docs/GLOSSARY.md): turns what the popover shows into the flat identity the
link catalogue (utils/tf2StatsLinks/linkCatalogue.js) builds the mannco.store
link from. Festivized is unknown (null): the popover never shows it, so its
filter is left out rather than guessed. itemName is the classifieds link's
bare item param; Australium comes from its separate australium param.
*/
export function itemIdentityFromPopover({
  itemName,
  qualityId,
  knownEffectName,
  knownSkinName,
  knownSheenName,
  knownKillstreakerName,
  knownPaintName,
  killstreakTier,
  isAustralium,
  isNonCraftable,
  targetToolFullName,
}) {
  const qualityName = QUALITY_NAME_BY_ID[qualityId] ?? null;
  const identity = {
    kind: ITEM_KINDS.ITEM,
    name: itemName,
    fullName: itemName,
    quality: qualityName,
    effectName: knownEffectName || null,
    effectNumber: null,
    killstreakTier: killstreakTier ?? 0,
    sheen: knownSheenName || null,
    killstreaker: knownKillstreakerName || null,
    paint: knownPaintName || null,
    skin: null,
    wear: null,
    isAustralium: !!isAustralium,
    isFestivized: null,
    isNonCraftable: isNonCraftable ?? null,
    crateSeries: null,
    targetItem: null,
  };

  // The popover title's full name (see ../popoverItemDetails.js's
  // findTargetToolFullName). See #2.
  if (targetToolFullName) {
    return { ...identity, kind: ITEM_KINDS.TARGET_TOOL, fullName: targetToolFullName, quality: "Unique" };
  }
  if (knownSkinName) {
    const quality = qualityName === "Unusual" || qualityName === "Strange" ? qualityName : "Unique";
    return { ...identity, kind: ITEM_KINDS.DECORATED_WEAPON, skin: knownSkinName, quality, isAustralium: false };
  }
  return identity;
}

// The mannco.store link for one popover's item, with the popup's
// sheen/killstreaker setting applied by the link catalogue.
export function buildMannStoreHref(attrs) {
  ensureSheenKillstreakerFilterWatcher();
  return hrefFor(linksFor(itemIdentityFromPopover(attrs), { sheenKillstreakerFilter: sheenKillstreakerFilterEnabled }), DESTINATIONS.MANNCO_STORE);
}

// Same "clone a real sibling's own classes, no icon" approach
// ../addGladiatorButton/content.js's own buildGladiatorButtonEl documents.
function buildMannStoreButtonEl(referenceButton, href) {
  const button = document.createElement("a");
  button.className = referenceButton.className || "btn btn-default btn-xs";
  button.classList.add(MANNSTORE_BUTTON_CLASS);
  button.setAttribute("href", href);
  button.setAttribute("target", "_blank");
  button.setAttribute("rel", "noopener noreferrer");

  const label = document.createElement("span");
  label.textContent = "mannco.store";
  button.appendChild(label);

  return button;
}

/*
@description: Resolves and appends the mannco.store button for one
"#popover-additional-links" row. Fully synchronous, same as
../addGladiatorButton/content.js's own version - no network call needed at
all.
*/
function addMannStoreButtonTo(additionalLinksEl) {
  const root = findPopoverRoot(additionalLinksEl);
  if (!root) return;
  if (findExistingLinkButton(root, MANNSTORE_BUTTON_CLASS)) return;

  const params = readClassifiedsLinkParams(root);
  if (!params) return;
  const { itemName: rawItemName, qualityId, killstreakTier, isAustralium, isNonCraftable } = params;

  // The popover title is the confirmed-live bare-search value for a target-item
  // tool (see itemIdentityFromPopover). See #2.
  const targetToolFullName = findTargetToolFullName(root, rawItemName).fullName;

  const decorated = targetToolFullName ? null : splitDecoratedWeapon(rawItemName);
  const itemName = decorated ? decorated.weaponName : rawItemName;
  const knownSkinName = decorated ? decorated.skinName : null;

  const knownEffectName = findKnownEffectName(root);
  const knownSheenName = findKnownSheenName(root);
  const knownKillstreakerName = findKnownKillstreakerName(root);
  const knownPaintName = findKnownPaintName(root);

  const referenceButton = additionalLinksEl.children?.[0];
  if (!referenceButton) return; // markup changed - don't guess where/how to build it

  const href = buildMannStoreHref({
    itemName,
    qualityId,
    knownEffectName,
    knownSkinName,
    knownSheenName,
    knownKillstreakerName,
    knownPaintName,
    killstreakTier,
    isAustralium,
    isNonCraftable,
    targetToolFullName,
  });

  insertLinkButton(root, additionalLinksEl, buildMannStoreButtonEl(referenceButton, href), MANNSTORE_BUTTON_CLASS);
}

export function addMannStoreButton() {
  // Started here, at feature start-up, not only lazily on the first button
  // build: the setting read is async, so a watcher first started BY a build
  // can't affect that same build - the first popover hovered on every page
  // load would otherwise ignore a Sheen/Killstreaker filter turned off.
  ensureSheenKillstreakerFilterWatcher();
  watchAdditionalLinksRows(addMannStoreButtonTo);
}
