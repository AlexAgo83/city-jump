import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("Cloudflare Pages headers match the Render Blueprint", async () => {
  const expected = execFileSync(process.execPath, ["scripts/pages-headers.mjs"], { encoding: "utf8" });
  const actual = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.equal(actual, expected, "Regenerate with: node scripts/pages-headers.mjs > public/_headers");
});
