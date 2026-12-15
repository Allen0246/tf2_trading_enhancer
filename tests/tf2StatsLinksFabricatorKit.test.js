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
            itemNameToDefindex: { Machina: 200 },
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

const { matchFabricatorKit } = await import(
  "../utils/tf2StatsLinks/fabricatorKit.js"
);

test("matchFabricatorKit parses a Kit Fabricator's own target/tier, distinct from a plain Kit", () => {
  assert.deepEqual(matchFabricatorKit("Professional Killstreak Machina Kit Fabricator"), {
    targetName: "Machina",
    tier: 3,
    isNonCraftable: false,
  });
});

test("matchFabricatorKit returns null for a plain Killstreak Kit name (no overlap with matchKillstreakKit)", () => {
  assert.equal(matchFabricatorKit("Professional Killstreak Machina Kit"), null);
});

test("matchFabricatorKit returns null for a name with no Fabricator shape", () => {
  assert.equal(matchFabricatorKit("Machina"), null);
});
