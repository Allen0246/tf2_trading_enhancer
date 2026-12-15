import { test } from "node:test";
import assert from "node:assert/strict";
import { matchWarPaintTool } from "../utils/tf2StatsLinks/warPaintTool.js";

test("matchWarPaintTool parses the default (non-Strange) variant", () => {
  assert.deepEqual(matchWarPaintTool("Dragon Slayer War Paint (Factory New)"), {
    skinName: "Dragon Slayer",
    wearTier: "Factory New",
    isStrange: false,
    isNonCraftable: false,
  });
});

test("matchWarPaintTool parses the Strange-tracking variant", () => {
  assert.deepEqual(matchWarPaintTool("Strange Swashbuckled War Paint (Battle Scarred)"), {
    skinName: "Swashbuckled",
    wearTier: "Battle Scarred",
    isStrange: true,
    isNonCraftable: false,
  });
});

test("matchWarPaintTool returns null for a name with no War Paint tool shape", () => {
  assert.equal(matchWarPaintTool("Rocket Launcher"), null);
});
