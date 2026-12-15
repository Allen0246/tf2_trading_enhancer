/*
@description: A Killstreak tier switcher (No Kit / Normal / Specialized /
Professional) on classic backpack.tf's item /stats pages and /classifieds
searches: one click shows the same item or search at another tier. Loaded by
backpack.tf/content.js on those pages (classic site only; next.backpack.tf
has its own, see ../../nextUI/killstreakTierFilter and
../../nextUI/statsPageQuickLinks).

The tiers and how they go into each page's address live in
utils/killstreakTiers.js; this file only draws them. Each page differs in
where the switcher goes, which tier is active and what a tier's link is, so
each is one entry in PAGES, drawn by the same renderTierNav.
*/
import {
  KILLSTREAK_TIERS,
  tierFromStatsPath,
  statsPathForTier,
  tierFromClassifiedsUrl,
  classifiedsUrlForTier,
} from "../../../utils/killstreakTiers.js";

// Other features find the switcher by these (statsPageQuickLinks moves the
// stats one; the classifieds filter toggles and controls row sit under the
// classifieds one), so they stay as they are.
export const STATS_TIER_NAV_CLASS = "stats-killstreak-list";
export const CLASSIFIEDS_TIER_NAV_ID = "ks-tier-nav";

/*
@description: Draws the switcher: one link per tier, in backpack.tf's own
button-group look, the page's current tier marked active.
@param {number} activeTier
@param {(tier: number) => string} hrefFor
@param {Object} look - navClasses / buttonClasses (backpack.tf's own
Bootstrap classes), optional id, padding, and roundEnds (round only the
group's two outer corners).
*/
function renderTierNav({ activeTier, hrefFor, look }) {
  const nav = document.createElement("div");
  if (look.id) nav.id = look.id;
  nav.classList.add(...look.navClasses);
  if (look.padding) nav.style.padding = look.padding;

  const lastIndex = KILLSTREAK_TIERS.length - 1;
  KILLSTREAK_TIERS.forEach(({ tier, label, color }, index) => {
    const button = document.createElement("a");
    button.classList.add(...look.buttonClasses);
    if (tier === activeTier) button.classList.add("active");
    button.textContent = label;
    button.style.color = color;
    button.href = hrefFor(tier);
    if (look.roundEnds && index === 0) button.style.borderRadius = "5px 0 0 5px";
    if (look.roundEnds && index === lastIndex) button.style.borderRadius = "0 5px 5px 0";
    nav.appendChild(button);
  });

  return nav;
}

/*
@description: Each page the switcher appears on. findAnchor returns where it
goes (null when the page isn't laid out as expected: nothing is added), and
place puts it there.
*/
const PAGES = [
  {
    // An item's price page: /stats/{quality}/{item}/{tradable}/{craftable}[/...]
    matches: (url) => url.pathname.startsWith("/stats/"),
    alreadyShown: () => document.querySelector(`.${STATS_TIER_NAV_CLASS}`),
    findAnchor: () => document.getElementsByClassName("stats-header-controls")[0] || null,
    activeTier: (url) => tierFromStatsPath(url.pathname),
    hrefFor: (url, tier) => {
      const target = new URL(url);
      target.pathname = statsPathForTier(url.pathname, tier);
      return target.href;
    },
    look: { navClasses: ["btn-group", "btn-group-sm", STATS_TIER_NAV_CLASS], buttonClasses: ["btn", "btn-variety"] },
    // On its own line right after the header's first control (the quality
    // picker): the <br> keeps the controls after it on the next line.
    place: (header, nav) => {
      const qualityPicker = header.querySelector("div");
      const following = qualityPicker?.nextSibling;
      if (!following) {
        header.appendChild(nav);
        return;
      }
      for (const node of [nav, document.createElement("br")]) header.insertBefore(node, following);
    },
  },
  {
    // The search results page itself, not its sub-pages (such as
    // /classifieds/sell/{id}, the create-listing form): only a search has a
    // tier to switch.
    matches: (url) => /^\/classifieds\/?$/.test(url.pathname),
    alreadyShown: () => document.getElementById(CLASSIFIEDS_TIER_NAV_ID),
    findAnchor: () => document.querySelector(".panel.panel-main .panel-body"),
    activeTier: (url) => tierFromClassifiedsUrl(url),
    hrefFor: (url, tier) => classifiedsUrlForTier(url, tier),
    look: {
      id: CLASSIFIEDS_TIER_NAV_ID,
      navClasses: ["btn-group", "btn-group-sm"],
      buttonClasses: ["btn", "btn-default"],
      padding: "8px 0px",
      roundEnds: true,
    },
    // Under the search's filter summary (the "crumbs"), else at the top.
    place: (panel, nav) => {
      const filterSummary = panel.querySelector("#search-crumbs");
      if (filterSummary) filterSummary.insertAdjacentElement("afterend", nav);
      else panel.prepend(nav);
    },
  },
];

/*
@description: Adds the switcher to the current page, once (the content
script can run more than once on a page). Nothing happens on any other page.
@param {URL|string} locationUrl - the page's address.
*/
export function showKillstreakTierNav(locationUrl) {
  const url = new URL(locationUrl);
  const page = PAGES.find((candidate) => candidate.matches(url));
  if (!page || page.alreadyShown()) return;

  const anchor = page.findAnchor();
  if (!anchor) return;

  const nav = renderTierNav({
    activeTier: page.activeTier(url),
    hrefFor: (tier) => page.hrefFor(url, tier),
    look: page.look,
  });
  page.place(anchor, nav);
}
