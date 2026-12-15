/*
@description: The item card on scrap.tf: middle-clicking an item tile shows
that item's identity and outbound links (see ./itemCard.js and
./resolveItemDetails.js).
*/
import { createItemCard } from "./itemCard.js";
import { SHEEN_KILLSTREAKER_FILTER_ENABLED_KEY } from "../../utils/sheenKillstreakerFilterSetting.js";

/*
@description: Strips scrap.tf's data-title down to plain text via a real HTML
parse rather than a regex - that attribute can contain quality spans like
"<span class='quality'>Strange</span> Commando", and item names containing an
apostrophe/ampersand need real entity decoding, which a plain regex strip
would leave encoded.

Parsed with DOMParser, not innerHTML on an element from the page's document:
DOMParser builds a separate inert document, so markup like
<img src=x onerror=...> neither loads nor runs its handler.
*/
function stripTags(html) {
  const parsed = new DOMParser().parseFromString(html || "", "text/html");
  return parsed.body.textContent.trim();
}

// scrap.tf's item tiles (inventories, banks, auctions, New Items clones).
const ITEM_TILE_SELECTOR = ".item.hoverable";
// MouseEvent.button for the wheel button.
const MIDDLE_BUTTON = 1;

/*
@description: Shows an item's card (identity and outbound links, see
./itemCard.js) when its tile is middle-clicked. Only on pages with
scrap.tf's own item tooltip (.hover-over), which every page with item tiles
has.

Only the middle button: scrap.tf's Sell and Bank pages use left-click and
Ctrl+click to select items. The tile comes from the click itself (whatever
the pointer is on when the button goes down), and its name from its
data-title attribute, which a copied (cloned) tile keeps even though it
never gets scrap.tf's own tooltip listeners.
*/
export function itemLinks() {
  if (!document.querySelector(".hover-over")) {
    console.warn("[TF2 Trading Enhancer] Scrap.tf hover-over not found.");
    return;
  }

  const { update } = createItemCard();

  // The item the card shows, shown again when a setting it depends on changes.
  let shown = null;

  // Capture phase: before scrap.tf's own handlers, so the wheel's autoscroll
  // can be stopped for a click that shows a card.
  document.addEventListener(
    "mousedown",
    (event) => {
      if (event.button !== MIDDLE_BUTTON) return;
      const tile = event.target?.closest?.(ITEM_TILE_SELECTOR);
      if (!tile) return;
      const name = stripTags(tile.getAttribute("data-title"));
      if (!name) return;

      event.preventDefault();
      shown = { name, tile };
      return update(name, tile);
    },
    true
  );

  // A Steam API key saved, or the popup's sheen/killstreaker filter changed:
  // the card's links may differ now, so it's resolved again.
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !shown) return;
    if (!("steamApiKey" in changes) && !(SHEEN_KILLSTREAKER_FILTER_ENABLED_KEY in changes)) return;
    return update(shown.name, shown.tile);
  });

  console.log("[TF2 Trading Enhancer] scrap.tf item card: middle-click an item to show it.");
}
