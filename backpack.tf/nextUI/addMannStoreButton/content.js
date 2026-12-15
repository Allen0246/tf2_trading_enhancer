/*
@description: Adds a "mannco.store" button inside next.backpack.tf's
item-preview tooltip, right next to (inside the SAME row as)
../addMarketplaceButton/content.js's own marketplace.tf button - same "anchor
off a specific sibling button, not a standalone row" approach
../addPricedbButton/content.js already established for the gladiator.tf
button (see that file's own header note on the reasoning), applied here to
marketplace.tf instead.

Unlike pricedb.io, mannco.store needs no network call at all - it has its own
site-wide filtered-search page (https://mannco.store/tf2?search=...&quality=
...&festivized=...&killstreak=...&sheen=...&killstreaker=...&paint=...&
warpaints=...&effect=...), confirmed live against several real filter
combinations built on that page. Every
param value is a literal display-name string (not an id), so this is built
entirely synchronously from the SAME tooltip signals
../addMarketplaceButton/content.js reads (../shared/tooltipItemDetails.js),
with NO Steam Web API schema resolution needed at all (unlike
marketplace.tf's own resolveStatsAndClassifieds) - the only thing this file
depends on marketplace.tf's OWN button for is where to insert itself, not
whether it can build a link at all.

Deliberately links to the FILTERED SEARCH page, not a single item's own page
(https://mannco.store/item/{slug}) - discussed at length with the user: an
item-page slug only encodes quality/skin/weapon/wear/killstreak-tier/
festivized/australium/craftability, since Sheen/Killstreaker/Paint/Spell/Parts
aren't part of an item's NAME at all, they're per-listing rolled attributes -
so two completely different Sheens on the same-named item would share the
exact same item-page slug regardless. The filtered search page can narrow by
those too, which is strictly more precise for a trader checking a SPECIFIC
item's own worth (this extension's own primary audience, not casual buyers
who'd be fine landing on a whole category page).

Confirmed live gaps, not yet handled: Wear tier and Spell/Parts/Class/Type
filters (not in any of the confirmed-live examples this was built from).

The link itself comes from the link catalogue
(utils/tf2StatsLinks/linkCatalogue.js), from the item identity this file reads
off the tooltip (itemIdentityFromTooltip).
*/

import { buildTargetToolFullName } from "../../../utils/tf2StatsLinks/index.js";
import { ITEM_KINDS } from "../../../utils/tf2StatsLinks/itemIdentity.js";
import { linksFor, hrefFor, DESTINATIONS } from "../../../utils/tf2StatsLinks/linkCatalogue.js";
import { QUALITY_NAME_BY_ID } from "../../../utils/tf2Quality.js";
import { copyScopedStyleAttrs } from "../shared/vueScopedStyle.js";
import { isSheenKillstreakerFilterEnabled } from "../../../utils/sheenKillstreakerFilterSetting.js";
import {
  CLASSIFIEDS_BUTTON_SELECTOR,
  findTooltipRoot,
  readClassifiedsAnchorParams,
  findKnownEffectName,
  findKnownSkinName,
  findKnownAttributes,
  findTooltipTitle,
  isKillstreakToolName,
  killstreakTierFromAttributes,
} from "../shared/tooltipItemDetails.js";

// Cached - same reasoning ../../classicUI/addMannStoreButton/content.js's own
// module-level cache documents (this file's own addMannStoreButtonTo is fully
// synchronous). Started by
// addMannStoreButton() at feature start-up, never at module load, so a plain
// import of this file stays side-effect-free.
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
// ../addMarketplaceButton/content.js's own button - this file's own insertion
// point (see this file's own header note on why).
const MARKETPLACE_BUTTON_SELECTOR = ".tf2te-marketplace-tf-button";

/*
@description: next.backpack.tf's reader for the item identity (see
docs/GLOSSARY.md): turns what the tooltip shows into the flat identity the
link catalogue (utils/tf2StatsLinks/linkCatalogue.js) builds the mannco.store
link from. itemName is the Classifieds anchor's own itemName param, already
stripped of quality/killstreak words and of "Australium" (a separate
australium=1 param, see #144). The tooltip always shows Festivized, so it is a
known yes/no here.
- A Killstreak Kit/Fabricator: the anchor's itemName is just "Kit"/
  "Fabricator", so the tooltip title's full name is used (killstreakToolName).
- A Strangifier/Chemistry Set: the anchor's own targetItem param (see #44).
- A skinned weapon: quality Unique unless the anchor says Unusual or Strange
  (its own "Decorated Weapon" quality is unknown to mannco.store).
*/
export function itemIdentityFromTooltip({
  itemName,
  qualityId,
  knownEffectName,
  knownSkinName,
  knownSheenName,
  knownKillstreakerName,
  knownPaintName,
  isFestivized,
  isAustralium,
  isNonCraftable,
  killstreakTier,
  targetItem,
  killstreakToolName,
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
    isFestivized: !!isFestivized,
    isNonCraftable: isNonCraftable ?? null,
    crateSeries: null,
    targetItem: null,
  };

  if (killstreakToolName) {
    const kind = /\bFabricator$/i.test(killstreakToolName) ? ITEM_KINDS.FABRICATOR : ITEM_KINDS.KILLSTREAK_KIT;
    return { ...identity, kind, name: killstreakToolName, fullName: killstreakToolName };
  }
  if (targetItem) {
    return { ...identity, kind: ITEM_KINDS.TARGET_TOOL, fullName: buildTargetToolFullName(itemName, targetItem), targetItem, quality: "Unique" };
  }
  if (knownSkinName) {
    const quality = qualityName === "Unusual" || qualityName === "Strange" ? qualityName : "Unique";
    return { ...identity, kind: ITEM_KINDS.DECORATED_WEAPON, skin: knownSkinName, quality, isAustralium: false };
  }
  return identity;
}

// The mannco.store link for one tooltip's item, with the popup's
// sheen/killstreaker setting applied by the link catalogue.
export function buildMannStoreHref(itemName, qualityId, attrs) {
  ensureSheenKillstreakerFilterWatcher();
  const identity = itemIdentityFromTooltip({ itemName, qualityId, ...attrs });
  return hrefFor(linksFor(identity, { sheenKillstreakerFilter: sheenKillstreakerFilterEnabled }), DESTINATIONS.MANNCO_STORE);
}

function findMarketplaceButton(classifiedsAnchor) {
  return findTooltipRoot(classifiedsAnchor).querySelector?.(MARKETPLACE_BUTTON_SELECTOR) ?? null;
}

/*
@description: Builds the mannco.store button itself - cloned from the
marketplace.tf button's own classes/scoped-style attrs (not the Classifieds
anchor's, since it's the marketplace.tf button this sits directly beside), so
it's visually identical to its new neighbor. Strips the marketplace.tf
button's own marker class out of the clone first - same reasoning
../addPricedbButton/content.js's own buildPricedbButton documents for
gladiator.tf's marker class.
*/
function buildMannStoreButton(referenceButton, href) {
  const button = document.createElement("a");
  button.href = href;
  button.target = "_blank";
  button.rel = "noopener noreferrer";
  const clonedClasses = referenceButton.className
    .replace(new RegExp(`\\b${MARKETPLACE_BUTTON_SELECTOR.slice(1)}\\b`), "")
    .trim();
  button.className = `${clonedClasses} ${MANNSTORE_BUTTON_CLASS}`;
  copyScopedStyleAttrs(referenceButton, button);
  // Rendered flush against the marketplace.tf button with no gap at all -
  // always inserted right after it (see addMannStoreButtonTo's own
  // insertAdjacentElement call below), same fixed-position reasoning
  // ../addPricedbButton/content.js's own buildPricedbButton documents for its
  // own margin. No marginTop/marginBottom here - the row
  // (../shared/tooltipButtonRow.js) owns the vertical margin.
  button.style.marginLeft = "3.5px";
  button.textContent = "mannco.store";
  return button;
}

function findExistingMannStoreButton(classifiedsAnchor) {
  return findTooltipRoot(classifiedsAnchor).querySelector?.(`.${MANNSTORE_BUTTON_CLASS}`) ?? null;
}

/*
@description: Resolves and inserts (or updates) the mannco.store button for
one Classifieds anchor's tooltip, right after the marketplace.tf button in
the SAME row. Fully synchronous (unlike ../addPricedbButton/content.js's own
addPricedbButtonTo) - no network call needed at all, so there's no async
resolve to race-guard against, but the SAME "wait for the dependency button,
retry once it appears" problem still applies, since marketplace.tf's own
button is itself inserted asynchronously (behind its own schema resolve) and
may not exist yet on the very first scan.
*/
function addMannStoreButtonTo(classifiedsAnchor) {
  const href = classifiedsAnchor.getAttribute("href");
  const { itemName, qualityId, targetItem, isAustralium, isNonCraftable } = readClassifiedsAnchorParams(classifiedsAnchor);
  if (!itemName) return;

  const knownEffectName = findKnownEffectName(classifiedsAnchor);
  const knownSkinName = findKnownSkinName(classifiedsAnchor);
  const { knownSheenName, knownKillstreakerName, knownPaintName, isFestivized, isBasicKillstreak } =
    findKnownAttributes(classifiedsAnchor);
  const killstreakTier = killstreakTierFromAttributes(knownSheenName, knownKillstreakerName, isBasicKillstreak);
  const tooltipTitle = findTooltipTitle(classifiedsAnchor);
  const killstreakToolName = isKillstreakToolName(tooltipTitle) ? tooltipTitle : null;

  const signature = [
    href,
    knownEffectName,
    knownSkinName,
    knownSheenName,
    knownKillstreakerName,
    knownPaintName,
    isFestivized,
    killstreakTier,
    killstreakToolName,
  ].join("|");

  // Checked BEFORE claiming the signature below, same ordering
  // ../addPricedbButton/content.js's own addPricedbButtonTo documents - a
  // "not ready yet" bail-out here must not permanently block a later retry
  // once marketplace.tf's own button actually appears.
  const existing = findExistingMannStoreButton(classifiedsAnchor);
  const marketplaceButton = existing ? null : findMarketplaceButton(classifiedsAnchor);
  if (!existing && !marketplaceButton) return;

  if (classifiedsAnchor.dataset.tf2teMannStoreSignature === signature) return;
  classifiedsAnchor.dataset.tf2teMannStoreSignature = signature;

  const mannStoreHref = buildMannStoreHref(itemName, qualityId, {
    knownEffectName,
    knownSkinName,
    knownSheenName,
    knownKillstreakerName,
    knownPaintName,
    isFestivized,
    isAustralium,
    isNonCraftable,
    killstreakTier,
    targetItem,
    killstreakToolName,
  });

  if (existing) {
    existing.href = mannStoreHref;
    return;
  }

  // The tooltip may have already been torn down (hover ended), or Vue may
  // have replaced marketplace.tf's own button, since the checks above -
  // re-find it fresh rather than trusting the reference captured earlier.
  const freshMarketplaceButton = findMarketplaceButton(classifiedsAnchor);
  if (!freshMarketplaceButton) return;

  freshMarketplaceButton.insertAdjacentElement("afterend", buildMannStoreButton(freshMarketplaceButton, mannStoreHref));
}

function scan(root) {
  root.querySelectorAll?.(CLASSIFIEDS_BUTTON_SELECTOR).forEach((anchor) => {
    addMannStoreButtonTo(anchor);
  });
}

// Re-attempts every classifieds anchor in the SAME tooltip a given
// marketplace.tf button belongs to - same reasoning
// ../addPricedbButton/content.js's own retryForGladiatorButton documents for
// gladiator.tf's button, applied here to marketplace.tf's instead.
function retryForMarketplaceButton(marketplaceButton) {
  findTooltipRoot(marketplaceButton).querySelectorAll?.(CLASSIFIEDS_BUTTON_SELECTOR).forEach((anchor) => addMannStoreButtonTo(anchor));
}

function handleAddedNode(node) {
  if (node.matches?.(CLASSIFIEDS_BUTTON_SELECTOR)) {
    addMannStoreButtonTo(node);
  } else {
    scan(node);
  }

  if (node.matches?.(MARKETPLACE_BUTTON_SELECTOR)) {
    retryForMarketplaceButton(node);
  } else {
    node.querySelectorAll?.(MARKETPLACE_BUTTON_SELECTOR).forEach(retryForMarketplaceButton);
  }
}

export function addMannStoreButton() {
  // Started at feature start-up, not only lazily on the first button build -
  // see ../../classicUI/addMannStoreButton/content.js's own addMannStoreButton
  // note (the first tooltip on every page load ignored a filter turned off).
  ensureSheenKillstreakerFilterWatcher();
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
