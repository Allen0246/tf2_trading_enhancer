/*
@description: The sites a Steam account's profile links go to, in the order
they're shown. Used on Steam profile pages (steamcommunity.com/steamLinks);
the trade offer page shows the same links minus steamdb.info from its own
copy in steamcommunity.com/tradeOffer/pages/tradeoffer.js (a classic script
that can't import this; tests/steamLinksContent.test.js keeps them equal).
*/
export const PROFILE_LINKS = Object.freeze(
  [
    { label: "next.bp.tf", url: (steamid64) => `https://next.backpack.tf/profiles/${steamid64}` },
    { label: "bp.tf", url: (steamid64) => `https://backpack.tf/profiles/${steamid64}` },
    { label: "posts.tf", url: (steamid64) => `https://posts.tf/users/${steamid64}` },
    { label: "rep.tf", url: (steamid64) => `https://rep.tf/${steamid64}` },
    { label: "steamdb.info", url: (steamid64) => `https://steamdb.info/calculator/${steamid64}` },
  ].map((link) => Object.freeze(link))
);

// The trade offer page leaves steamdb.info out (an inventory value
// calculator, not about trading with this person).
export const TRADE_OFFER_PROFILE_LINK_LABELS = Object.freeze(["next.bp.tf", "bp.tf", "posts.tf", "rep.tf"]);
