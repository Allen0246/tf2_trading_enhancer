/*
@description: Adds a "Hide Festivized items"/"Show Festivized items" toggle
button to classic backpack.tf's /classifieds pages, in the shared controls
row underneath the Killstreak-tier nav (see ../classifiedsControlsRow.js),
next to the spell and Strange toggles (../spellFilterToggle,
../strangeFilterToggle). Same show-by-default, hide-on-click mechanism.

Classic's classifieds search has no Festivized filter (next.backpack.tf's
has, festivized=0/1), so a search for an item lists its Festivized copies
mixed in with the plain ones, at different prices. A listing's own .item
element says which is which: data-festivized="1" (confirmed live
2026-12-15 on three Festivized Rocket Launcher listings, sell and buy, next
to their "Festivized Rocket Launcher" title). It is item data, like the
Strange toggle's data-qe_name, so it doesn't depend on the listing's
wording. Checked on buy and sell listings alike, same as that toggle.

Shares setListingHiddenBy with the other toggles in the row, so a listing
hidden by more than one of them stays hidden until all are switched off.
*/

import { ensureClassifiedsControlsRow, setListingHiddenBy } from "../classifiedsControlsRow.js";

const LISTING_SELECTOR = "li.listing";
const ITEM_SELECTOR = ".listing-item .item";
const BUTTON_CLASS = "tf2te-oldui-festivized-filter-toggle";

function isFestivized(item) {
  return item.getAttribute("data-festivized") === "1";
}

function findFestivizedListings(root = document) {
  const flagged = [];
  root.querySelectorAll(LISTING_SELECTOR).forEach((listing) => {
    const item = listing.querySelector(ITEM_SELECTOR);
    if (item && isFestivized(item)) flagged.push(listing);
  });
  return flagged;
}

// "Hide"/"Show": the button only ever changes what is shown.
function buttonLabel(hidden) {
  return hidden ? "Show Festivized items" : "Hide Festivized items";
}

function buildButton(flaggedListings) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn btn-default btn-sm ${BUTTON_CLASS}`;

  let hidden = false; // flagged listings start visible, as with the other toggles
  button.textContent = buttonLabel(hidden);

  button.addEventListener("click", () => {
    hidden = !hidden;
    flaggedListings.forEach((listing) => setListingHiddenBy(listing, "festivized", hidden));
    button.textContent = buttonLabel(hidden);
  });

  return button;
}

export function festivizedFilterToggle() {
  if (document.querySelector(`.${BUTTON_CLASS}`)) return; // already inserted

  const flaggedListings = findFestivizedListings();
  if (flaggedListings.length === 0) return; // nothing to toggle: no button

  ensureClassifiedsControlsRow().appendChild(buildButton(flaggedListings));
}
