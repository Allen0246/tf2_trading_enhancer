/*
@description: Adds a row of outbound profile links (next.bp.tf, bp.tf,
posts.tf, rep.tf, steamdb.info) next to Steam's own profile action buttons
(Message/More.../Edit Profile) on a steamcommunity.com profile page, plus a
rep.tf ban-check banner underneath. Dispatched from
steamcommunity.com/content.js on /profiles/* and /id/* pages, skipped on the
handful of profile subpages listed in EXCLUDED_PROFILE_SUBPATHS where either
.profile_header_actions doesn't exist or already means something else.
*/
import { getSteamId64FromPage } from "../../utils/steamId.js";

const linksInfo = [
  {
    label: "next.bp.tf",
    href: (id) => `https://next.backpack.tf/profiles/${id}`,
    classes: ["btn_profile_action", "btn_medium"],
  },
  {
    label: "bp.tf",
    href: (id) => `https://backpack.tf/profiles/${id}`,
    classes: ["btn_profile_action", "btn_medium"],
  },
  {
    label: "posts.tf",
    href: (id) => `https://posts.tf/users/${id}`,
    classes: ["btn_profile_action", "btn_medium"],
  },
  {
    label: "rep.tf",
    href: (id) => `https://rep.tf/${id}`,
    classes: ["btn_profile_action", "btn_medium"],
  },
  {
    label: "steamdb.info",
    href: (id) => `https://steamdb.info/calculator/${id}`,
    classes: ["btn_profile_action", "btn_medium"],
  },
];

/*
Banner states: neutral while the check runs; amber ("warning") when it
didn't finish, so an unchecked account never looks the same as a checked
one; red or green only for a real rep.tf answer.
*/
const REP_CHECK_BANNER_COLORS = {
  neutral: { border: "rgba(255, 255, 255, 0.25)", background: "rgba(255, 255, 255, 0.05)", title: "#fff" },
  warning: { border: "#f0b429", background: "rgba(240, 180, 41, 0.12)", title: "#ffc83d" },
  banned: { border: "#e74c3c", background: "rgba(231, 76, 60, 0.15)", title: "#fff" },
  clean: { border: "#2ecc71", background: "rgba(46, 204, 113, 0.1)", title: "#fff" },
};

/*
What the amber banner says for each way the check can fail to finish (see
utils/repTfInfo.js's lookUpRepTfBans). Same text as tradeoffer.js's own copy
(a test keeps them equal; that file can't import this one).
*/
export const REP_CHECK_NOT_FINISHED_TITLE = "Ban check didn't finish";
export const REP_CHECK_NOT_FINISHED_DETAILS = {
  timeout: "Rep.TF didn't answer in time, so this account hasn't been checked for bans.",
  failed: "Rep.TF couldn't check this account right now, so it hasn't been checked for bans.",
  paused: "Rep.TF failed several times in a row, so automatic ban checks are paused until {time}. This account hasn't been checked.",
};

// When the pause can't say its end time (an older stored pause, a clock
// change), "until {time}" reads like this instead. Matches the 3h cooldown
// in utils/repTfInfo.js.
export const REP_CHECK_PAUSED_FALLBACK = "for up to 3 hours";

/*
@description: The amber banner's line for a check that didn't finish.
"paused" names the time automatic checks resume (in the browser's own
time format, e.g. "15:42"), or REP_CHECK_PAUSED_FALLBACK when the end time
isn't a time still to come.
*/
export function repCheckNotFinishedDetail(reason, until = null, now = Date.now()) {
  const text = REP_CHECK_NOT_FINISHED_DETAILS[reason] || REP_CHECK_NOT_FINISHED_DETAILS.failed;
  if (!text.includes("{time}")) return text;
  const ends = Number(until);
  if (!Number.isFinite(ends) || ends <= now) return text.replace("until {time}", REP_CHECK_PAUSED_FALLBACK);
  return text.replace("{time}", new Date(ends).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
}

/*
@description: Puts the banner into one of REP_CHECK_BANNER_COLORS' states.
Same colors/shape as steamcommunity.com/tradeOffer/pages/tradeoffer.js's own
setRepCheckBanner - duplicated here rather than shared, since that file runs
as a classic MAIN-world script (see its own header) with no import/export at
all, so there's no common module either side could actually import from.
titleText/detailText are always inserted as plain text, never HTML - rep.tf's
own data is untrusted third-party content (see utils/repTfInfo.js's own
note), and bannedSites (the only piece of that data used here) flows straight
into detailText.
@param {Element[]} [actions] - controls for the banner's own action row
(only the amber state has any); the row is emptied otherwise.
*/
function setRepCheckBanner(banner, state, titleText, detailText, actions = []) {
  const { border, background, title: titleColor } = REP_CHECK_BANNER_COLORS[state];

  banner.style.cssText = `
    flex-basis: 100%;
    width: 100%;
    margin-top: 8px;
    padding: 8px 12px;
    border-radius: 4px;
    border: 1px solid ${border};
    background: ${background};
    color: #fff;
    font-size: 12px;
    line-height: 1.4;
    box-sizing: border-box;
    max-width: 480px;
    outline: none;
  `;

  const [title, detail, actionRow] = banner.children;
  title.textContent = titleText;
  title.style.color = titleColor;
  detail.textContent = detailText;
  for (const child of [...actionRow.children]) actionRow.removeChild(child);
  for (const action of actions) actionRow.appendChild(action);
  actionRow.style.cssText = actions.length ? "display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px;" : "display: none;";
}

const ACTION_STYLE = `
  display: inline-block;
  padding: 3px 12px;
  border-radius: 3px;
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  color: #fff;
  cursor: pointer;
  text-decoration: none;
`;

/*
@description: The amber banner's two ways forward: Retry (runs the check
again, even while automatic checks are paused) and rep.tf's own page for
this account.
*/
function buildNotFinishedActions(steamid64, onRetry) {
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry";
  retry.style.cssText = `${ACTION_STYLE} border: 1px solid #f0b429; background: rgba(240, 180, 41, 0.25);`;
  retry.addEventListener("click", onRetry);

  const open = document.createElement("a");
  open.href = `https://rep.tf/${steamid64}`;
  open.target = "_blank";
  open.rel = "noopener noreferrer";
  open.textContent = "Check on rep.tf ↗";
  open.style.cssText = `${ACTION_STYLE} border: 1px solid rgba(255, 255, 255, 0.3); background: transparent;`;

  return [retry, open];
}

/*
@description: Runs the rep.tf check into an existing banner: "Checking
bans…" first, then a red caution banner if the profile is flagged "bad" on
any site rep.tf aggregates, a green all-clear otherwise. A clean profile
still gets a banner (a green tick is useful information, not just an
unflagged default). A check that didn't finish (no answer in time, an
error, or checks paused) turns amber with the reason, a Retry button and a
rep.tf link, never a green "No bans found" for a check that didn't happen.
@param {boolean} [options.force] - a Retry click (see lookUpRepTfBans).
*/
async function runRepCheck(banner, steamid64, { force = false } = {}) {
  setRepCheckBanner(banner, "neutral", "Checking bans…", "Looking this account up on Rep.TF.");

  let result;
  let getBannedSiteLabels;
  try {
    const repTf = await import(chrome.runtime.getURL("utils/repTfInfo.js"));
    getBannedSiteLabels = repTf.getBannedSiteLabels;
    result = await repTf.lookUpRepTfBans(steamid64, { force });
  } catch (e) {
    console.warn("[TF2 Trading Enhancer] Rep check failed:", e.message);
    result = { status: "failed" };
  }

  if (result.status !== "ok") {
    const detail = repCheckNotFinishedDetail(result.status, result.until);
    const onRetry = () => {
      // The Retry button goes away with the amber state; focus stays on the
      // banner instead of dropping to the page, and its role="status" reads
      // out the new result.
      banner.focus?.({ preventScroll: true });
      runRepCheck(banner, steamid64, { force: true });
    };
    setRepCheckBanner(banner, "warning", `⚠ ${REP_CHECK_NOT_FINISHED_TITLE}`, detail, buildNotFinishedActions(steamid64, onRetry));
    return;
  }

  const bannedSites = getBannedSiteLabels(result.bans);
  if (bannedSites.length > 0) {
    setRepCheckBanner(banner, "banned", "⚠ Potential scammer", `Banned at the following sites: ${bannedSites.join(", ")}`);
  } else {
    setRepCheckBanner(banner, "clean", "✓ No bans found", "Not banned at any site according to Rep.TF.");
  }
}

/*
@description: Appends the rep.tf status banner into container straight away
and runs the check into it (see runRepCheck). Updated in place, so the page
doesn't shift when the result lands.
*/
async function showRepCheckStatus(container, steamid64) {
  const banner = document.createElement("div");
  // Announces each new state to screen readers (polite: never interrupts).
  banner.setAttribute("role", "status");
  // Focusable from script only, for Retry (see runRepCheck).
  banner.tabIndex = -1;
  banner.appendChild(document.createElement("strong"));
  banner.appendChild(document.createElement("div"));
  banner.appendChild(document.createElement("div"));
  container.appendChild(banner);
  await runRepCheck(banner, steamid64);
}

// Profile subpages where the header markup this feature relies on
// (.profile_header_actions) either doesn't exist or already means something
// else, so the links are skipped there rather than risking a
// double-injection or inserting into the wrong element.
const EXCLUDED_PROFILE_SUBPATHS = [
  "friends",
  "tradeoffers",
  "tradehistory",
  "games",
  "groups",
  "badges",
  "inventory",
  "screenshots",
  "images",
  "videos",
  "myworkshopfiles", // workshop items, merchandising, collections and guides
  "home", // the profile's community/activity-feed page
  "edit", // the profile editor
];

/*
@description: Whether a profile pathname is one of the subpages steamLinks
should skip. Matches whole path segments (e.g. "/id/<vanity>/home") rather
than a plain substring search, so a vanity name that happens to contain one of
these words (e.g. "/id/homerun_bot") isn't mistaken for the excluded subpage.
Only the segments AFTER "/id/<vanity>" or "/profiles/<id>" count: a vanity
name that IS one of these words ("/id/home") is still the profile itself.
*/
export function isExcludedProfileSubpath(pathname) {
  const subpathSegments = pathname.split("/").filter(Boolean).slice(2);
  return subpathSegments.some((segment) => EXCLUDED_PROFILE_SUBPATHS.includes(segment));
}

/*
@description: Appends each of linksInfo directly into .profile_header_actions
- confirmed live that this same container exists on other people's profiles
too (wrapping their "Message"/"More..." buttons), not just your own (wrapping
"Edit Profile"), so there's no need to special-case "own vs. other profile"
at all - one insertion point, same visible inline-button styling, either way
(rather than burying them in another profile's "More..." dropdown).
*/
export function steamLinks() {
  const { pathname } = new URL(window.location.href);
  if (isExcludedProfileSubpath(pathname)) return;

  const locationButtons = document.getElementsByClassName("profile_header_actions")[0];
  if (!locationButtons) return;

  const steamid64 = getSteamId64FromPage();
  if (!steamid64) return; // couldn't extract the id from the page - don't insert dead links

  // Forces these links onto their own row below Steam's native buttons
  // (Message/More.../Edit Profile), regardless of whether
  // .profile_header_actions lays its children out as a flex row
  // (flex-basis: 100% triggers a wrap) or plain inline/block flow (a
  // block-level, full-width element always starts its own line) - covers
  // both without needing to know which one Steam's own CSS actually uses.
  const rowBreak = document.createElement("div");
  rowBreak.style.cssText = "flex-basis: 100%; width: 100%; height: 0; display: block;";
  locationButtons.appendChild(rowBreak);

  linksInfo.forEach(({ label, href, classes }) => {
    const link = document.createElement("a");
    link.href = href(steamid64);
    link.target = "_blank";
    link.rel = "noopener noreferrer"; // safety for new tabs
    link.classList.add(...classes);

    const span = document.createElement("span");
    span.textContent = label;

    link.appendChild(span);
    locationButtons.appendChild(link);
  });

  showRepCheckStatus(locationButtons, steamid64);
}