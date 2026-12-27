import { test } from "node:test";
import assert from "node:assert/strict";
import { STRANGE_RANK_NAMES, findStrangeRank } from "../utils/strangeRanks.js";

test("the rank list leaves out the words that are also quality/item words", () => {
  for (const word of ["Strange", "The", "Australium"]) assert.ok(!STRANGE_RANK_NAMES.includes(word), word);
  for (const rank of ["Fabulous", "Hale's Own", "Face-Melting", "Mann Co. Select", "The Über-Altruist's", "Australian"]) {
    assert.ok(STRANGE_RANK_NAMES.includes(rank), rank);
  }
});

test("findStrangeRank matches whole words, the longest rank first", () => {
  assert.deepEqual(findStrangeRank("Strange Fancy Shmancy"), { rank: "Fancy Shmancy", without: "Strange" });
  assert.deepEqual(findStrangeRank("Strange Professional Killstreak Hale's Own Australium"), {
    rank: "Hale's Own",
    without: "Strange Professional Killstreak Australium",
  });
  // "." in "Mann Co. Select" is literal, not any character.
  assert.equal(findStrangeRank("Strange Mann Cox Select"), null);
  assert.equal(findStrangeRank("Strange Mann Co. Select")?.rank, "Mann Co. Select");
  // Part of a longer word isn't a match.
  assert.equal(findStrangeRank("Strange Sadness"), null);
  assert.equal(findStrangeRank("Strange Australium"), null);
});
