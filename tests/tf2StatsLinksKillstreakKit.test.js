import { test } from "node:test";
import assert from "node:assert/strict";

// See tests/tf2StatsLinksTargetTool.test.js's own header comment for why
// this fixture is installed once, module-scope, before import.
globalThis.chrome = {
  storage: {
    local: {
      async get() {
        return {
          tf2SchemaCache: {
            itemNameToDefindex: { Machina: 200, "Big Kill": 205 },
            defindexToItemName: {},
            effectNameToId: {},
            fetchedAt: Date.now(),
            schemaShapeVersion: 4,
          },
        };
      },
      async set() {},
    },
  },
  runtime: {
    async sendMessage() {
      throw new Error("should not need a real fetch - schema cache is pre-seeded and fresh");
    },
  },
};

const { matchKillstreakKit } = await import(
  "../utils/tf2StatsLinks/killstreakKit.js"
);

test("matchKillstreakKit parses a Professional Killstreak Kit", () => {
  assert.deepEqual(matchKillstreakKit("Specialized Killstreak Machina Kit"), {
    targetName: "Machina",
    tier: 2,
    isNonCraftable: false,
  });
});

test("matchKillstreakKit defaults to tier 1 (Basic) with no tier word", () => {
  assert.deepEqual(matchKillstreakKit("Killstreak Machina Kit"), {
    targetName: "Machina",
    tier: 1,
    isNonCraftable: false,
  });
});

test("matchKillstreakKit returns null for a name with no Killstreak Kit shape", () => {
  assert.equal(matchKillstreakKit("Machina"), null);
  // A Fabricator's own name ends in "Kit Fabricator", not "Kit" - the $ anchor
  // on matchKillstreakKit's own regex must not accidentally match this too.
  assert.equal(matchKillstreakKit("Professional Killstreak Machina Kit Fabricator"), null);
});
