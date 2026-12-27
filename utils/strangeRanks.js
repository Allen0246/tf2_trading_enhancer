/*
@description: Every TF2 Strange rank name, the word(s) the game puts in front
of a Strange item's name as it levels up ("Strange Fabulous Polar Pullover").
scrap.tf keeps the rank in a player-listed item's title (auctions, raffles),
which breaks every link built from that name; see
scrap.tf/itemLinks/itemShape.js. Steam never shows the rank.

Source: the "Ranks" tables on https://wiki.teamfortress.com/wiki/Strange
(read 2026-12-23): Generic, Invis Watch, Holiday Punch, Mantreads,
Razorback, Sapper, Spirit of Giving, Cosmetic, Duck Journal, Soul Gargoyle,
and the campaign coin / ConTracker sets. Taunts use the generic ranks.

Left out on purpose:
- "Strange" (every set's first rank): it is also the quality word.
- "The" (Spirit of Giving's first rank): an ordinary word.
- "Australium" (the coins' top rank): it is also the "Australium" in front
  of an Australium weapon's name.
*/
export const STRANGE_RANK_NAMES = Object.freeze([
  // Generic (weapon kills), also Razorback and taunts
  "Unremarkable", "Scarcely Lethal", "Mildly Menacing", "Somewhat Threatening", "Uncharitable", "Notably Dangerous",
  "Sufficiently Lethal", "Truly Feared", "Spectacularly Lethal", "Gore-Spattered", "Wicked Nasty", "Positively Inhumane",
  "Totally Ordinary", "Face-Melting", "Rage-Inducing", "Server-Clearing", "Epic", "Legendary", "Australian", "Hale's Own",
  // Invis Watch, Sapper
  "Scarcely Shocking", "Mildly Magnetizing", "Somewhat Inducting", "Unfortunate", "Notably Deleterious", "Sufficiently Ruinous",
  "Truly Conducting", "Spectacularly Pseudoful", "Ion-Spattered", "Wickedly Dynamizing", "Positively Plasmatic",
  "Circuit-Melting", "Nullity-Inducing", "Mann Co. Select",
  // Holiday Punch
  "Almost Amusing", "Mildly Mirthful", "Somewhat Droll", "Thigh-Slapping", "Notably Cheery", "Sufficiently Wry",
  "Spectacularly Jocular", "Riotous", "Wicked Funny", "Totally Unamusing", "Positively Persiflagious", "Frown-Annihilating",
  "Grin-Inducing",
  // Mantreads
  "Broken-In", "Scarcely Worn", "Mildly Minatory", "Crushingly Crushing", "Inauspicious", "Profoundly Penumbric",
  "Sufficiently Eclipsing", "Truly Tenebrific", "Spectacularly Fell", "Fashion-Splattered", "Wicked Stinky",
  "Positively Planar", "Totally Comfortable", "Face-Flattening", "Hale's Custom",
  // Spirit of Giving (the wiki spells "Consumate" so)
  "The Baseline Benefactor's", "The Competent Contributor's", "The Adequate Altruist's", "The Satisfactory Santa's",
  "The Sufficient Samaritan's", "The Distinguished Donator's", "The Dynamic Do-Gooder's", "The Consumate Contributor's",
  "The Baron of Bequeathment's", "The Lord of Largesse's", "The Chieftain of Charity's", "The Generalissimo of Generosity's",
  "The Bigshot Benefactor's", "The Caesar of Pleasers'", "The First-Class Philanthropist's", "The Humanitarian Hotshot's",
  "The Selfless Samaritan's", "The Über-Altruist's", "Saxton's Own",
  // Cosmetic (points scored)
  "Ragged", "Tacky", "Secondhand", "Odious", "Garish", "Comfortable", "Dapper", "Sharp", "Fancy", "Fancy Shmancy",
  "Fashionable", "Glamorous", "Posh", "Fabulous", "Stunning", "Mannceaux Signature Collection",
  // Duck Journal
  "Crumb Chasing", "Kinda Ducky", "Fairly Fowl", "Somewhat Quackworthy", "Quacknowledged", "Duckstinguished",
  "Pleasantly Paddling", "Perfectly Preened", "Duckalicious", "Quacktastic", "Duckrageous", "Feather-Ruffling",
  "Down-Melting", "Plumage-Clearing", "Reduckulous", "Quackphoric", "Positively Duckulent", "Legenducky", "Specquackular",
  "Quackston's Own",
  // Soul Gargoyle
  "Sad", "Silly", "Sneering", "Happy", "Pleased", "Delighted", "Cheerful", "Joyous", "Dignified", "Proud", "Noble", "Honored",
  "Exalted", "Breathtaking", "Outrageous", "Spectacular", "Majestic", "Merasmus's Own",
  // Campaign coins, ConTracker
  "Gravel", "Bronze", "Silver",
]);

// Longest first, so a two-word rank ("Fancy Shmancy") is matched before the
// one-word rank it starts with ("Fancy").
const RANKS_LONGEST_FIRST = [...new Set(STRANGE_RANK_NAMES)].sort((a, b) => b.length - a.length);

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const RANK_PATTERNS = RANKS_LONGEST_FIRST.map((rank) => ({ rank, pattern: new RegExp(`(^|\\s)${escapeRegExp(rank)}(?=\\s|$)`) }));

/*
@description: The first rank name found as whole words in `text` (longest
rank first), with `text` minus that rank; null when none is there.
*/
export function findStrangeRank(text) {
  for (const { rank, pattern } of RANK_PATTERNS) {
    if (!pattern.test(text)) continue;
    const without = text.replace(pattern, "$1").replace(/\s+/g, " ").trim();
    return { rank, without };
  }
  return null;
}
