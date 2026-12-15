/**
 * Adds a "next.backpack.tf:"/"backpack.tf:"/gladiator.tf/pricedb.io/posts.tf/
 * stntrading.eu/marketplace.tf/mannco.store stack of links under the item's preview image,
 * as a block of its own (buildStandaloneBlock). Same link set steamcommunity.com/
 * itemQuickLinks (the inventory page) and stntrading.eu/link2Backpack build
 * for their own single item, reused here via utils/tf2StatsLinks/index.js's
 * resolveStatsAndClassifieds and shared/quickLinkButtons.js instead of
 * re-deriving the (considerable) per-item-type URL logic. No Steam Market
 * button, unlike the inventory page's version - this page IS Steam Market.
 *
 * Resolved once per page from the page-level item title/effect label, not
 * per listing card: every card is the same base item, so per-card links
 * would only repeat the same row.
 */
import { resolveStatsAndClassifieds } from "../../utils/tf2StatsLinks/index.js";
import { hasSteamApiKey } from "../../utils/tf2Schema.js";
import { searchPricedbSkuStatus } from "../../utils/pricedb.js";
import { applyEffectUnknownHint, fillPricedbSlot } from "../../utils/linkButtonStates.js";
import {
  createStatsRow,
  findImagePanel,
  waitForImagePanel,
  unlockImagePanelLayout,
  getMarketListingItemNameFromUrl,
  findLabeledValue,
  findMarketInfoPanels,
} from "../shared/priceWidgets.js";
import {
  createButtonLink,
  createPricedbLoadingSlot,
  createPostsTfButton,
  buildButtonRow,
} from "../shared/quickLinkButtons.js";
import { findItemPicture, showEffectBehindPicture } from "../shared/itemEffectBackground.js";
import { isEnglishSteamPage, loadEnglishPanelForMarketItem } from "../shared/englishItemDescription.js";
// A Kit Fabricator's own fixed Sheen/Killstreaker has no bare "Sheen: X"
// line at all - see that function's own note (exported from itemQuickLinks
// specifically for this reuse).
import { findFabricatorOutputSheenAndKillstreaker } from "../itemQuickLinks/content.js";
import { isSheenKillstreakerFilterEnabled } from "../../utils/sheenKillstreakerFilterSetting.js";
import { linksFor, hrefFor, searchNameFor, effectUnknownFor, DESTINATIONS } from "../../utils/tf2StatsLinks/linkCatalogue.js";

// The info column's "★ Unusual Effect: X" line (findPageKnownSignals and
// showHeaderPictureEffect).
const UNUSUAL_EFFECT_LABEL = /^★?\s*Unusual Effect:\s*(.+)$/i;

// How long an Unusual's page waits for the header's effect line, which
// React can render after the picture (see showHeaderPictureEffect).
const HEADER_EFFECT_WAIT_MS = 3000;

const NO_SIGNALS = { knownEffectName: null, knownSheenName: null, knownKillstreakerName: null };

/*
@description: Reads the page header item's "★ Unusual Effect: X"/"Sheen:
X"/"Killstreaker: X" labels, matching what
steamcommunity.com/itemQuickLinks/content.js already does for the inventory
page and steamcommunity.com/marketListingModal/content.js already does for
this same page's own per-listing modal. When a label can't be read,
buildStatsRowsBlock shows a caption saying the search is unfiltered.

Read from the header row (the image panel and the info column beside it,
the same row showHeaderPictureEffect reads), first. Confirmed live: an
Unusual's header item has no "Inspect in Game..." link or Buy button, so
findMarketInfoPanels (which starts from those) never reached its effect
line, and the links showed every effect while the picture showed the right
one. findMarketInfoPanels' first panel still fills in whatever the row
lacks. On an Unusual's page the row is watched for a short while for the
effect line, which React can render after the picture.

Falls back to findFabricatorOutputSheenAndKillstreaker for Sheen/Killstreaker
specifically - a Kit Fabricator's own listing has no bare "Sheen: X" line at
all, only a parenthesized one inside its OUTPUT section (same DOM shape the
inventory page's own item panel renders, since it's the same underlying
description text) - same fallback order as itemQuickLinks/content.js.
@returns: {knownEffectName: ?string, knownSheenName: ?string, knownKillstreakerName: ?string} -
all null if nothing could be read.
*/
async function findPageKnownSignals(panel) {
  if (!isEnglishSteamPage()) {
    const englishPanel = await loadHeaderEnglishPanel(panel);
    return englishPanel ? readKnownSignals(englishPanel) : NO_SIGNALS;
  }

  const row = panel.parentElement;
  if (row && /\bUnusual\b/.test(getMarketListingItemNameFromUrl() || "")) {
    await waitForLabel(row, UNUSUAL_EFFECT_LABEL, HEADER_EFFECT_WAIT_MS);
  }
  const fromRow = row ? readKnownSignals(row) : NO_SIGNALS;
  const infoPanel = findMarketInfoPanels()[0];
  const fromPanel = infoPanel ? readKnownSignals(infoPanel) : NO_SIGNALS;
  return {
    knownEffectName: fromRow.knownEffectName || fromPanel.knownEffectName,
    knownSheenName: fromRow.knownSheenName || fromPanel.knownSheenName,
    knownKillstreakerName: fromRow.knownKillstreakerName || fromPanel.knownKillstreakerName,
  };
}

function readKnownSignals(container) {
  const fabricatorOutput = findFabricatorOutputSheenAndKillstreaker(container);
  return {
    knownEffectName: findLabeledValue(container, UNUSUAL_EFFECT_LABEL),
    knownSheenName: findLabeledValue(container, /^Sheen:\s*(.+)$/i) || fabricatorOutput.sheenName,
    knownKillstreakerName: findLabeledValue(container, /^Killstreaker:\s*(.+)$/i) || fabricatorOutput.killstreakerName,
  };
}

// Resolves once container shows a label matching pattern, or after
// timeoutMs, whichever comes first.
function waitForLabel(container, pattern, timeoutMs) {
  if (findLabeledValue(container, pattern)) return Promise.resolve();
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (findLabeledValue(container, pattern)) done();
    });
    const timer = setTimeout(done, timeoutMs);
    function done() {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    }
    observer.observe(container, { childList: true, subtree: true, characterData: true });
  });
}

/*
@description: On a non-English page, the header item's English stand-in
panel (see ../shared/englishItemDescription.js) - confirmed live (Steam in
Hungarian), its effect line reads "★ Rendkívüli effekt: Mesés tollak", so
nothing English-labeled could be read off the page itself. Read through the
header picture, which the page script stamps with the item's class ids.
@returns {Promise<?Element>}
*/
function loadHeaderEnglishPanel(panel) {
  return loadEnglishPanelForMarketItem(findItemPicture(panel));
}

const ROW_ID = "tf2te_stats_links_row";

function createCaption(text) {
  const caption = document.createElement("div");
  caption.textContent = text;
  caption.style.fontSize = "11px";
  caption.style.color = "#6b7480";
  return caption;
}

/*
@description: Builds the next:/classic:/marketplace.tf stack from one
resolveStatsAndClassifieds result, with an explanatory caption above the
next:/classic: rows whenever this item IS an Unusual but its effect couldn't
be read off this page's own item panel (findPageKnownSignals' own
knownEffectName came back null - panel not found, or the label hasn't
rendered into it yet), and never shown for a non-Unusual item (a Strange/
Vintage/plain item was never effect-filterable in the first place, so the
caption would just be a non sequitur there). Same idea, second independent
caption, for a Specialized/Professional Killstreak weapon or Kit
(killstreakTier >= 2) whose Sheen/Killstreaker likewise couldn't be read.

The captions only show for what genuinely couldn't be read, not as a blanket
disclaimer. A Basic Killstreak item (tier 1) has neither attribute at all,
so it's excluded (tier >= 2 only). Both captions can show together for the (rare)
case of an Unusual Killstreak weapon.
links: {gladiatorHref, pricedbSlot, mannStoreHref, stnHref, hasKey} (hasKey:
whether a Steam Web API key is saved, for posts.tf's key hint).
@returns: the wrapper element, or null if nothing had anything to show
(mirrors createStatsRow's own null-when-empty behavior).
*/
function buildStatsRowsBlock(resolved, { gladiatorHref, pricedbSlot, mannStoreHref, stnHref, marketplace = {}, hasKey }, knownSignals, sheenKillstreakerFilterEnabled) {
  const wrapper = document.createElement("div");
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.alignItems = "flex-start";
  wrapper.style.gap = "5px";

  // An Unusual of any kind (a skinned weapon too) whose effect the page
  // doesn't label: the links show every effect.
  const isUnusual = resolved.itemIdentity?.quality === "Unusual";
  if (isUnusual && !knownSignals.knownEffectName) {
    wrapper.appendChild(createCaption("Search without unusual effect filter"));
  }

  // The identity's killstreak tier covers every kind: a Killstreak weapon, a
  // skinned or Unusual one, a Kit, and a Fabricator (whose finished Kit has a
  // fixed Sheen/Killstreaker too, see findFabricatorOutputSheenAndKillstreaker),
  // so each needs this caption when neither could be read.
  const killstreakTier = resolved.itemIdentity?.killstreakTier ?? 0;
  // Only shown while the toggle is actually on, once a user turns
  // Sheen/Killstreaker filtering off in General settings, the resulting
  // unfiltered search is expected behavior, not a fallback worth apologizing
  // for the way it is when the page's own labels just haven't rendered yet.
  if (sheenKillstreakerFilterEnabled && killstreakTier >= 2 && !knownSignals.knownSheenName && !knownSignals.knownKillstreakerName) {
    wrapper.appendChild(createCaption("Search without sheen and killstreaker filter"));
  }

  // The stats and classifieds links come from the link catalogue (the
  // effect-unknown "!" when one shows every Unusual effect).
  const statsLinks = linksFor(resolved.itemIdentity);
  const classifiedsLinks = linksFor(resolved.itemIdentity, { sheenKillstreakerFilter: sheenKillstreakerFilterEnabled });
  const nextRow = createStatsRow(
    "next.backpack.tf",
    hrefFor(statsLinks, DESTINATIONS.NEXT_BACKPACK_TF_STATS),
    hrefFor(classifiedsLinks, DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS),
    null,
    {
      statsEffectUnknown: effectUnknownFor(statsLinks, DESTINATIONS.NEXT_BACKPACK_TF_STATS),
      classifiedsEffectUnknown: effectUnknownFor(classifiedsLinks, DESTINATIONS.NEXT_BACKPACK_TF_CLASSIFIEDS),
    }
  );
  if (nextRow) wrapper.appendChild(nextRow);

  const classicRow = createStatsRow(
    "backpack.tf",
    hrefFor(statsLinks, DESTINATIONS.BACKPACK_TF_STATS),
    hrefFor(classifiedsLinks, DESTINATIONS.BACKPACK_TF_CLASSIFIEDS),
    null,
    {
      statsEffectUnknown: effectUnknownFor(statsLinks, DESTINATIONS.BACKPACK_TF_STATS),
      classifiedsEffectUnknown: effectUnknownFor(classifiedsLinks, DESTINATIONS.BACKPACK_TF_CLASSIFIEDS),
    }
  );
  if (classicRow) wrapper.appendChild(classicRow);

  // Same button-styled row pairing steamcommunity.com/itemQuickLinks/content.js
  // established (gladiator.tf+pricedb.io+posts.tf on their own row,
  // stntrading.eu+marketplace.tf+mannco.store on theirs) - no Steam Market button here,
  // unlike that page, since this page IS Steam Market. posts.tf's link comes
  // from the link catalogue, like the others.
  const gladiatorRowButtons = [
    createButtonLink("gladiator.tf", gladiatorHref),
    // Loading slot, settled once the block is on the page (fillPricedbSlot).
    pricedbSlot,
    createPostsTfButton(linksFor(resolved.itemIdentity), { showKeyHint: !hasKey }),
  ].filter(Boolean);
  if (gladiatorRowButtons.length) wrapper.appendChild(buildButtonRow(gladiatorRowButtons));

  // stntrading.eu right before marketplace.tf, same as the inventory page.
  const marketplaceRowButtons = [
    createButtonLink("stntrading.eu", stnHref),
    applyEffectUnknownHint(createButtonLink("marketplace.tf", marketplace.href), marketplace.effectUnknown),
    createButtonLink("mannco.store", mannStoreHref),
  ].filter(Boolean);
  if (marketplaceRowButtons.length) wrapper.appendChild(buildButtonRow(marketplaceRowButtons));

  // Checks for a real link having landed in wrapper, rather than just every
  // individual row being empty - the captions can end up as wrapper's only
  // children when nothing at all resolved, and that alone isn't "something
  // to show". In practice gladiator.tf is always buildable once itemName
  // resolves (see the link catalogue), so this is almost always true.
  return wrapper.querySelector("a") ? wrapper : null;
}

/*
@description: Wraps buildStatsRowsBlock's own result in a standalone,
centered row under the image panel (flexBasis:"100%" puts it on its own line
below the image).
@returns: the wrapper element, always with at least one child - callers
only ever build this when statsRows itself resolved to something (see
marketListingLinks' own check).
*/
function buildStandaloneBlock(statsRows) {
  const wrapper = document.createElement("div");
  wrapper.id = ROW_ID;
  wrapper.style.flexBasis = "100%";
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.alignItems = "center";
  wrapper.style.gap = "8px";
  wrapper.style.marginTop = "8px";

  if (statsRows) wrapper.appendChild(statsRows);

  return wrapper;
}

/*
@description: Shows the page header's Unusual effect behind its large picture,
the way the listing modal shows its own. The header's example item has its
"★ Unusual Effect: X" line in the info column beside the picture; the image
panel and that column share a parent row holding nothing else (confirmed
live), so the effect is read from that row, never from the listing tiles
below. Watches the row, since React may render the effect line or a new
picture after the panel itself (re-applying the same effect does nothing).
Only on an Unusual's page: no other item has an effect, and other pages (a
commodity like Keys, with its order-book layout) are left alone.
*/
export function showHeaderPictureEffect(panel) {
  const row = panel.parentElement;
  if (!row || panel.dataset.tf2teHeaderEffect) return;
  if (!/\bUnusual\b/.test(getMarketListingItemNameFromUrl() || "")) return;
  panel.dataset.tf2teHeaderEffect = "1";

  // On a non-English page the effect comes from the header item's English
  // description (see loadHeaderEnglishPanel) - cached, so re-applying on
  // every change costs nothing after the first.
  const apply = () => {
    if (isEnglishSteamPage()) {
      showEffectBehindPicture(findItemPicture(panel), findLabeledValue(row, UNUSUAL_EFFECT_LABEL));
      return;
    }
    loadHeaderEnglishPanel(panel).then((englishPanel) =>
      showEffectBehindPicture(findItemPicture(panel), findLabeledValue(englishPanel || row, UNUSUAL_EFFECT_LABEL))
    );
  };
  apply();
  new MutationObserver(apply).observe(row, { childList: true, subtree: true, characterData: true });
}

export function marketListingLinks() {
  waitForImagePanel(async (panel) => {
    showHeaderPictureEffect(panel);
    if (panel.dataset.tf2teLinksInserted) return;

    const itemName = getMarketListingItemNameFromUrl();
    if (!itemName) return;

    // Read straight off this page's own item info panel (see
    // findPageKnownSignals' own note): Steam labels the effect separately
    // from the title on this page, so resolveUnusualEffect's raw-text
    // substring search alone would never find it. Degrades to an unfiltered
    // search whenever the panel can't be found or a specific label hasn't
    // rendered into it yet (buildStatsRowsBlock's own captions say so).
    const knownSignals = await findPageKnownSignals(panel);
    // resolveStatsAndClassifieds gates sheen and killstreaker itself; the
    // link catalogue takes the setting as an input.
    const sheenKillstreakerFilterEnabled = await isSheenKillstreakerFilterEnabled();

    // pricedb.io is looked up after the block is shown (fillPricedbSlot
    // below), so its lookup never holds the other links back.
    // Steam's names keep an item's "The".
    const resolved = await resolveStatsAndClassifieds(itemName, { ...knownSignals, shownName: itemName });

    // gladiator.tf and pricedb.io search by the item's community name.
    const gladiatorHref = hrefFor(linksFor(resolved.itemIdentity), DESTINATIONS.GLADIATOR);
    const pricedbSlot = createPricedbLoadingSlot();
    const mannStoreHref = hrefFor(linksFor(resolved.itemIdentity, { sheenKillstreakerFilter: sheenKillstreakerFilterEnabled }), DESTINATIONS.MANNCO_STORE);

    const stnHref = hrefFor(linksFor(resolved.itemIdentity), DESTINATIONS.STN_TRADING);
    const marketplaceLinks = linksFor(resolved.itemIdentity, { sheenKillstreakerFilter: sheenKillstreakerFilterEnabled });
    const marketplace = {
      href: hrefFor(marketplaceLinks, DESTINATIONS.MARKETPLACE),
      effectUnknown: effectUnknownFor(marketplaceLinks, DESTINATIONS.MARKETPLACE),
    };
    const hasKey = await hasSteamApiKey();

    const statsRows = buildStatsRowsBlock(
      resolved,
      { gladiatorHref, pricedbSlot, mannStoreHref, stnHref, marketplace, hasKey },
      knownSignals,
      sheenKillstreakerFilterEnabled
    );
    if (!statsRows) return;
    panel.dataset.tf2teLinksInserted = "1";

    // See unlockImagePanelLayout's own note: lets the block land below the
    // image instead of squeezing beside it or getting clipped.
    unlockImagePanelLayout(panel);

    const standaloneBlock = buildStandaloneBlock(statsRows);
    panel.appendChild(standaloneBlock);

    // Steam's React app can wipe DOM it didn't render, including this block,
    // once its own data finishes loading: put the same block back into
    // whatever findImagePanel finds now.
    new MutationObserver(() => {
      if (document.getElementById(ROW_ID)) return; // still attached

      const freshPanel = findImagePanel();
      if (!freshPanel) return;

      unlockImagePanelLayout(freshPanel);
      freshPanel.appendChild(standaloneBlock);
    }).observe(document.body, { childList: true, subtree: true });

    fillPricedbSlot(pricedbSlot, {
      lookup: () => searchPricedbSkuStatus(searchNameFor(linksFor(resolved.itemIdentity), DESTINATIONS.PRICEDB)),
      buildLink: (href) => createButtonLink("pricedb.io", href),
    });
  });
}
