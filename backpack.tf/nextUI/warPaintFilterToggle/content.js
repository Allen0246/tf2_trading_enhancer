/*
@description: Adds a "Hide War Paint items" / "Show War Paint items" toggle
button next to next.backpack.tf classifieds' own "Refresh" button (inside its
PrimeVue paginator's .p-paginator-left-content, alongside
../spellFilterToggle/content.js's own button), driving the site's own real
"War Paints" filter UI - NOT a DOM class hide/show hack.

Same funnel/trait-filter MultiSelect mechanism as ../spellFilterToggle/content.js
(../shared/traitFilterPanel.js) - confirmed live: "War Paints" is just one
more entry in the same "Add filters" funnel's own category list, and its own
value panel has a "No War Paint" option (each value option an
<li role="option"> with an ".item-trait__name" div, same shape "No Spells"
already established) - checking it filters the page down to listings with no
weapon skin, exactly the "No Spells" mechanism, so (unlike
../strangeFilterToggle/content.js's own "Elevated Qualities" case, which has
no such "None" value) this can drive the real filter instead of a client-side
scan.

Whether "No War Paint" is applied is read from the War Paints column's own
chip every time (../shared/traitFilterPanel.js's readSelectedTraitValues),
not remembered: it used to be a module-level flag set only by this button's
own clicks, so a filter set through the site's dropdown, a link, or before a
reload left the label saying the opposite (reported live 2026-12-13). The
page address isn't used: not every filter change updates it.

Called site-wide with its own pathname self-check on every scan - same
"router runs once, Vue SPA can navigate without a reload" fix
../spellFilterToggle/content.js's own header note documents.
*/

import { openTraitFilterPanel, setOptionChecked, readSelectedTraitValues, closeOpenPanel, runPanelAutomation } from "../shared/traitFilterPanel.js";

const LEFT_CONTENT_SELECTOR = ".p-paginator-left-content";
const BUTTON_CLASS = "tf2te-warpaint-filter-toggle";
const CATEGORY_LABEL = "War Paints";
const VALUE_LABEL = "No War Paint";

// Whether the page currently filters War Paint items out.
function isActive() {
  return readSelectedTraitValues().has(VALUE_LABEL);
}

function buttonLabel() {
  return isActive() ? "Show War Paint items" : "Hide War Paint items";
}

function trace(...args) {
  console.log("[TF2 Trading Enhancer] warPaintFilterToggle:", ...args);
}

async function toggleWarPaintFilter() {
  trace("button clicked");
  await runPanelAutomation(async () => {
    const panel = await openTraitFilterPanel({ categoryLabel: CATEGORY_LABEL, markerValue: VALUE_LABEL });
    trace("War Paints panel found/opened:", Boolean(panel));
    if (!panel) return; // couldn't find/add the War Paints filter - don't guess further

    // The opposite of what the column shows now; setOptionChecked waits for
    // the site to apply it.
    const wanted = !isActive();
    const applied = await setOptionChecked(VALUE_LABEL, wanted);
    trace("'No War Paint' set to", wanted, "applied:", applied);

    await closeOpenPanel(panel);
  });
}

function buildButton(referenceButton) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `${referenceButton.className} ${BUTTON_CLASS}`;
  button.style.marginLeft = "8px";
  // The label also follows the chip on every scan; this just updates it
  // right away once the click's change is applied.
  button.addEventListener("click", async () => {
    await toggleWarPaintFilter();
    button.textContent = buttonLabel();
  });
  return button;
}

// Same "router runs once, self-check pathname on every scan instead" fix
// ../spellFilterToggle/content.js's own header note documents.
const CLASSIFIEDS_PATHNAME_SUBSTRING = "classifieds";

function ensureButton(leftContent) {
  const existing = leftContent.querySelector(`.${BUTTON_CLASS}`);

  if (!window.location.pathname.includes(CLASSIFIEDS_PATHNAME_SUBSTRING)) {
    existing?.remove();
    return;
  }

  const referenceButton = leftContent.querySelector("button");
  if (!referenceButton) return; // markup changed - nothing to clone style from

  let button = existing;
  if (!button) {
    button = buildButton(referenceButton);
    leftContent.appendChild(button);
  }

  // Guarded, not an unconditional assignment - see
  // ../spellFilterToggle/content.js's own ensureButton note on why an
  // unconditional textContent reassignment here can freeze the tab (a
  // childList-mutation feedback loop with this module's own observer).
  const label = buttonLabel();
  if (button.textContent !== label) button.textContent = label;
}

function scan(root) {
  root.querySelectorAll?.(LEFT_CONTENT_SELECTOR).forEach(ensureButton);
}

export function warPaintFilterToggle() {
  scan(document);

  const observer = new MutationObserver(() => scan(document));
  observer.observe(document.body, { childList: true, subtree: true });
}
