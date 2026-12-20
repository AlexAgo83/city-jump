import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url);
const files = (await readdir(src, { recursive: true })).filter((file) => file.endsWith(".ts"));

function imports(source) {
  return [...source.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[^"']*?from\s*)?["']([^"']+)["']/g)].map(
    (match) => match[1],
  );
}

test("source layers keep their dependency direction", async () => {
  for (const file of files) {
    const source = await readFile(new URL(file, src), "utf8");
    const dependencies = imports(source);

    if (file.startsWith("sim/")) {
      assert.equal(/\b(?:document|window)\b/.test(source), false, `${file} uses a browser global`);
      for (const dependency of dependencies) {
        assert.equal(
          dependency.startsWith("@babylonjs") || /(?:^|\/)\.\.\/(?:app|render|ui)(?:\/|$)/.test(dependency),
          false,
          `${file} imports ${dependency}`,
        );
      }
    }

    if (file.startsWith("render/")) {
      for (const dependency of dependencies) {
        assert.equal(/(?:^|\/)\.\.\/(?:app|ui)(?:\/|$)/.test(dependency), false, `${file} imports ${dependency}`);
      }
    }
  }
});

test("only app code installs the active terrain", async () => {
  for (const file of files.filter((file) => file !== "sim/terrain.ts" && !file.endsWith(".test.ts"))) {
    const source = await readFile(new URL(file, src), "utf8");
    if (source.includes("setTerrain(")) assert.equal(file.startsWith("app/"), true, `${file} calls setTerrain`);
  }
});

test("render code does not mutate the road graph", async () => {
  const mutators = ["graph.addNode(", "graph.addNodeAt(", "graph.addSegment(", "graph.addElevatedSegment(", "graph.removeSegment(", "graph.setRoundabout(", "commitSegment("];
  for (const file of files.filter((file) => file.startsWith("render/") && !file.endsWith(".test.ts"))) {
    const source = await readFile(new URL(file, src), "utf8");
    for (const mutator of mutators) {
      assert.equal(source.includes(mutator), false, `${file} calls ${mutator}`);
    }
  }
});

test("main is only the application bootstrap", async () => {
  const source = await readFile(new URL("main.ts", src), "utf8");
  assert.deepEqual(imports(source), ["./app/app"]);
});

test("district dark path raises the alert surface", async () => {
  const hud = await readFile(new URL("ui/hud.ts", src), "utf8");
  const app = await readFile(new URL("app/app.ts", src), "utf8");

  assert.match(hud, /export function showAlert/);
  assert.match(app, /showAlert\("A district went dark\."\)/);
});

function inlineHash(html, tag) {
  const match = html.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
  assert.ok(match, `missing inline ${tag}`);
  return createHash("sha256").update(match[1]).digest("base64");
}

function regexEscape(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("HUD and CSP keep loaded city values out of HTML sinks", async () => {
  const hud = await readFile(new URL("ui/hud.ts", src), "utf8");
  const render = await readFile(new URL("../render.yaml", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.doesNotMatch(hud, /\.innerHTML\b/);
  // JSON-quoted strings are valid YAML scalars even when the policy contains colon-space.
  const policy = render.match(/name: Content-Security-Policy\n(?: *#.*\n)* *value: (.*)/)?.[1];
  assert.equal(typeof JSON.parse(policy), "string");
  execFileSync(process.execPath, ["scripts/csp-hashes.mjs", "--check"]);
  assert.match(render, /Content-Security-Policy/);
  assert.match(render, /default-src 'self'/);
  assert.match(render, /img-src 'self' data: blob:;/, "embedded GLB textures need blob image URLs");
  assert.match(render, /object-src 'none'/);
  assert.match(render, /base-uri 'none'/);
  assert.match(render, new RegExp(`script-src 'self' 'sha256-${regexEscape(inlineHash(html, "script"))}'`));
  assert.match(render, /style-src 'self';/);
  assert.doesNotMatch(html, /<style\b/i, "HUD styles must load from the same-origin stylesheet");
  assert.match(html, /<link rel="stylesheet" href="\/src\/ui\/hud\.css" \/>/);
  const css = await readFile(new URL("ui/hud.css", src), "utf8");
  assert.match(css, /#app\s*\{/);
  assert.doesNotMatch(render, /style-src[^\\n]*'unsafe-inline'/);
});

test("shared link threat model matches the decompression cap", async () => {
  const threatModel = await readFile(new URL("../docs/shared-link-threat-model.md", import.meta.url), "utf8");
  const share = await readFile(new URL("sim/share.ts", src), "utf8");
  const largeCity = await readFile(new URL("../perf/cities/ma-ville.json", import.meta.url), "utf8");

  assert.match(share, /export const MAX_SHARE_JSON = 1_000_000;/);
  assert.match(threatModel, /Cap decompressed JSON at 1 MB while streaming\./);
  assert.ok(Buffer.byteLength(largeCity) > 96 * 1024, "perf/cities/ma-ville.json proves 96 KB is too small");
  assert.ok(Buffer.byteLength(largeCity) < 1_000_000, "perf/cities/ma-ville.json fits under the documented cap");
});

test("the composition root only shrinks", async () => {
  // The module-size reason below marks app.ts as deliberately large; it does not stop it growing.
  // Four slices have been extracted from it with their tests -- cityRebuild, drawController,
  // persistence, waveLoop, and now cityLoad -- and nothing prevented the next change putting the
  // lines straight back. Lower this ceiling when a slice leaves; never raise it.
  const ceiling = 1346;
  const lines = (await readFile(new URL("app/app.ts", src), "utf8")).split("\n").length;

  assert.ok(lines <= ceiling, `app/app.ts is ${lines} lines, past its ${ceiling}-line ceiling`);
});

test("large source modules carry their reason", async () => {
  const budget = 700;
  for (const file of files.filter((file) => !file.endsWith(".test.ts"))) {
    const source = await readFile(new URL(file, src), "utf8");
    const lines = source.split("\n").length;
    if (lines > budget) assert.match(source, /ponytail: module-size\b/, `${file} has ${lines} lines without a module-size reason`);
  }
});

test("static hosting and asset cache keys stay diagnosable", async () => {
  const render = await readFile(new URL("../render.yaml", import.meta.url), "utf8");
  const assets = await readFile(new URL("render/assets.ts", src), "utf8");
  const buildings = await readFile(new URL("render/buildings.ts", src), "utf8");
  const kaiju = await readFile(new URL("render/kaiju.ts", src), "utf8");
  const vite = await readFile(new URL("../vite.config.mjs", import.meta.url), "utf8");

  assert.doesNotMatch(render, /type:\s*rewrite/);
  assert.match(assets, /package-derived query key/);
  assert.match(vite, /package\.json/);
  assert.match(vite, /__APP_VERSION__/);
  assert.match(buildings, /v=\$\{ASSET_VERSION\}/);
  assert.match(kaiju, /v=\$\{KAIJU_ASSET_VERSION\}/);
  assert.match(assets, /KAIJU_ASSET_VERSION = .*__KAIJU_HASH__/);
  for (const path of ["/buildings/*", "/vehicles/*", "/kaiju.glb"]) {
    assert.ok(render.includes(`path: ${path}\n        name: Cache-Control\n        value: public, max-age=31536000, immutable`));
  }
});

test("release deploy workflow keeps secrets out of templated shell", async () => {
  const workflow = await readFile(new URL("../.github/workflows/render-release-deploy.yml", import.meta.url), "utf8");
  const runBlocks = workflow.match(/run: \|\n(?: {10}.*\n| {10}\n)+/g) ?? [];

  assert.equal(runBlocks.some((block) => block.includes("${{")), false);
  assert.match(workflow, /git rev-parse --verify "refs\/tags\/\$\{release_tag\}\^\{commit\}"/);
  assert.doesNotMatch(workflow, /git rev-list/);
  assert.match(workflow, /RENDER_API_KEY: \$\{\{ secrets\.RENDER_API_KEY \}\}/);
  assert.match(workflow, /RENDER_SERVICE_ID: \$\{\{ secrets\.RENDER_SERVICE_ID \}\}/);
  assert.match(workflow, /RENDER_POLL_TIMEOUT_SECONDS: 900/);
  assert.match(workflow, /RENDER_POLL_INTERVAL_SECONDS: 15/);
  assert.match(workflow, /\/v1\/services\/\$\{RENDER_SERVICE_ID\}\/deploys\?limit=20/);
  assert.match(workflow, /live\|deactivated/);
  assert.match(workflow, /build_failed\|canceled/);
});

test("something proposes to advance the pinned actions", async () => {
  // The SHA pinning the next test enforces is only a discipline while something moves it. Without
  // this configuration a pinned action never advances, and correct pinning turns into dormant debt.
  const config = await readFile(new URL("../.github/dependabot.yml", import.meta.url), "utf8");

  assert.match(config, /package-ecosystem:\s*github-actions/);
  assert.match(config, /package-ecosystem:\s*npm/);
  // Majors stay a deliberate change with their own validation, not a weekly batch.
  assert.match(config, /version-update:semver-major/);
});

test("third-party workflow actions are pinned by SHA", async () => {
  const workflows = new URL("../.github/workflows/", import.meta.url);
  for (const file of (await readdir(workflows)).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))) {
    const source = await readFile(new URL(file, workflows), "utf8");
    for (const match of source.matchAll(/uses:\s*([^\s#]+)/g)) {
      const spec = match[1];
      if (!spec || spec.startsWith("./")) continue;
      assert.match(spec, /^[^/\s]+\/[^/\s]+@[0-9a-f]{40}$/, `${file} uses ${spec}`);
    }
  }
});
