import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

// The Firefox Add-ons listing, and every installed copy's saved settings,
// belong to this id. It must never change.
test("manifest.json keeps the store listing's add-on id", () => {
  assert.equal(manifest.browser_specific_settings?.gecko?.id, "tf2-trading-enhancer@allen0246");
});

test("manifest.json keeps the extension's name and toolbar title", () => {
  assert.equal(manifest.name, "TF2 Trading Enhancer");
  assert.equal(manifest.action?.default_title, "TF2 Trading Enhancer");
});
