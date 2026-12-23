import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { preview } from "vite";

const headers = await readFile(new URL("../../public/_headers", import.meta.url), "utf8");
const policy = headers.match(/^[ \t]+Content-Security-Policy:[ \t]+([^\r\n]+)$/m)?.[1];
assert.ok(policy, "Cloudflare Pages content security policy");

test("optimized-models smoke", async (t) => {
  const server = await preview({
    configFile: false,
    preview: {
      host: "127.0.0.1",
      port: 0,
      headers: { "Content-Security-Policy": policy },
    },
  });
  t.after(() => server.close());
  const url = server.resolvedUrls.local[0];

  for (const engine of [chromium, webkit]) {
    await t.test(engine.name(), async () => {
      const browser = await engine.launch({
        args: engine === chromium ? ["--use-gl=angle", "--enable-unsafe-swiftshader"] : [],
      });
      try {
        const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
        page.setDefaultTimeout(120_000);
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          // WebKit also reports this stylesheet diagnostic on the unoptimized baseline.
          const baselineStyleDiagnostic = engine === webkit
            && message.text().startsWith("Refused to apply a stylesheet because its hash");
          if (message.type() === "error" && !baselineStyleDiagnostic) errors.push(message.text());
        });
        const modelPaths = ["/buildings/lot_4x4.glb", "/vehicles/saloon.glb", "/kaiju.glb"];
        const assets = [...modelPaths, "/assets/meshopt-decoder-"];
        const responses = assets.map((path) =>
          page.waitForResponse((response) =>
            response.url().startsWith(`${url.replace(/\/$/, "")}${path}`),
          ),
        );
        await page.goto(url);
        for (const [index, response] of (await Promise.all(responses)).entries()) {
          assert.ok(response.ok(), response.url());
          if (index >= modelPaths.length) continue;
          const glb = await response.body();
          const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
          assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression"), response.url());
          if (modelPaths[index] === "/kaiju.glb") {
            assert.ok(json.extensionsRequired.includes("EXT_texture_webp"));
            assert.match(new URL(response.url()).search, /^\?v=[a-f0-9]{16}$/);
          }
        }
        await page.waitForFunction(() => {
          const scene = window.cityjump?._scene;
          const building = scene?.getMeshByName("building_lot_4x4");
          const vehicle = scene?.getMeshByName("car_body_saloon_0");
          const textures = scene?.getTransformNodeByName("kaiju")?.getChildMeshes()
            .flatMap((mesh) => mesh.material?.getActiveTextures() ?? []);
          return building?.getTotalVertices() > 0 && vehicle?.getTotalVertices() > 0
            && vehicle.metadata?.vehicleAsset && textures?.length > 0
            && textures.every((texture) => texture.isReady());
        }, null, { timeout: 120_000 });
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
});
