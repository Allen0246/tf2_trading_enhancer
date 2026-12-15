/*
@description: The link buttons and button rows shared by every
steamcommunity.com feature that shows the same "extra sites" row backpack.tf's
own item hover tooltip/popover established: the inventory page
(steamcommunity.com/itemQuickLinks/content.js) and the Market listing page
(steamcommunity.com/marketListingLinks/content.js,
steamcommunity.com/marketListingModal/content.js). The links themselves come
from the link catalogue (utils/tf2StatsLinks/linkCatalogue.js) and
utils/tf2StatsLinks/index.js.
*/
import { applyLoadingState, applyPostsTfKeyHint, applyEffectUnknownHint } from "../../utils/linkButtonStates.js";
import { hrefFor, effectUnknownFor, needsKeyFor, DESTINATIONS } from "../../utils/tf2StatsLinks/linkCatalogue.js";

/*
@description: Builds one dark, bordered button-styled link (not a plain
inline text link). Returns null for a missing href.
@param {boolean} [compact] - smaller padding/font, for
steamcommunity.com/itemQuickLinks/content.js's own inventory-page sidebar
(7 buttons across 2 rows don't comfortably fit at the default size).
*/
export function createButtonLink(label, href, { compact = false } = {}) {
  if (!href) return null;

  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = label;
  link.style.display = "inline-flex";
  link.style.alignItems = "center";
  link.style.justifyContent = "center";
  link.style.padding = compact ? "4px 8px" : "6px 12px";
  link.style.borderRadius = "6px";
  link.style.textDecoration = "none";
  link.style.background = "#201C1A";
  link.style.color = "#ffffff";
  link.style.fontWeight = "600";
  link.style.fontSize = compact ? "11px" : "12px";
  link.style.border = "1px solid rgba(255,255,255,0.15)";
  link.style.transition = "0.15s ease";

  link.addEventListener("mouseenter", () => {
    link.style.filter = "brightness(1.15)";
  });
  link.addEventListener("mouseleave", () => {
    link.style.filter = "none";
  });

  return link;
}

/*
@description: Non-clickable twin of createButtonLink, same visual shape
(dimmed via opacity) - for a placeholder button that has no link (yet): a
"needs a Steam Web API key" hint, or pricedb.io's loading slot (see
createPricedbLoadingSlot). A <span>, never an <a> with no href
(that would coerce to a literal "null"/relative-URL navigation if clicked) -
same reasoning scrap.tf/itemLinks/itemCard.js's own null-href entries follow.
*/
export function createDisabledButtonLink(label, { compact = false } = {}) {
  const span = document.createElement("span");
  span.textContent = label;
  span.style.display = "inline-flex";
  span.style.alignItems = "center";
  span.style.justifyContent = "center";
  span.style.padding = compact ? "4px 8px" : "6px 12px";
  span.style.borderRadius = "6px";
  span.style.textDecoration = "none";
  span.style.background = "#201C1A";
  span.style.color = "#ffffff";
  span.style.fontWeight = "600";
  span.style.fontSize = compact ? "11px" : "12px";
  span.style.border = "1px solid rgba(255,255,255,0.15)";
  span.style.opacity = "0.55";
  span.style.cursor = "default";
  return span;
}

/*
@description: pricedb.io's slot while its lookup is still running
(utils/linkButtonStates.js's loading state: label + spinner), so a row never
waits on pricedb.io. The caller settles it with fillPricedbSlot once the row
is on the page.
*/
export function createPricedbLoadingSlot({ compact = false } = {}) {
  const slot = createDisabledButtonLink("pricedb.io", { compact });
  applyLoadingState(slot);
  return slot;
}

/*
@description: posts.tf's button: the link when there is one (with the
effect-unknown hint when it searches every effect); otherwise, when the link
catalogue says posts.tf needs a key and the caller wants the hint shown, the
"needs a key" placeholder; otherwise null (an item posts.tf doesn't cover,
so no button at all).
@param {Object} links - the link catalogue's linksFor result.
@param {boolean} showKeyHint - false when a key is saved, or when another
key hint on the same block already covers posts.tf.
*/
export function createPostsTfButton(links, { showKeyHint, compact = false }) {
  const href = hrefFor(links, DESTINATIONS.POSTS_TF);
  if (href) return applyEffectUnknownHint(createButtonLink("posts.tf", href, { compact }), effectUnknownFor(links, DESTINATIONS.POSTS_TF));
  if (!showKeyHint || !needsKeyFor(links, DESTINATIONS.POSTS_TF)) return null;
  const button = createDisabledButtonLink("posts.tf", { compact });
  applyPostsTfKeyHint(button);
  return button;
}

export function buildButtonRow(buttons, marginTop, { compact = false } = {}) {
  const row = document.createElement("div");
  row.style.display = "flex";
  row.style.flexWrap = "wrap";
  row.style.gap = compact ? "5px" : "8px";
  if (marginTop) row.style.marginTop = marginTop;
  buttons.forEach((button) => row.appendChild(button));
  return row;
}

