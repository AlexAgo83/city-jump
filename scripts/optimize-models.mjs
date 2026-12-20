import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer/encoder";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const publicDir = new URL("../public/", import.meta.url);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex").slice(0, 16);

export function optimizeModels() {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

  async function optimize(path) {
    const document = await io.read(fileURLToPath(new URL(path, publicDir)));
    await document.transform(
      prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true, keepExtras: true }),
      dedup({ keepUniqueNames: true }),
      textureCompress({ encoder: sharp, targetFormat: "webp", lossless: true }),
    );
    // The encoder's unfiltered mode preserves the original accessor precision and topology.
    document.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    return io.writeBinary(document);
  }

  let kaiju;
  let decoder;
  let decoderPath;
  return {
    name: "optimize-models",
    apply: "build",
    async config() {
      await MeshoptEncoder.ready;
      kaiju = await optimize("kaiju.glb");
      decoder = await readFile(require.resolve("meshoptimizer/decoder.cjs"));
      decoderPath = `assets/meshopt-decoder-${digest(decoder)}.js`;
      return {
        define: {
          __KAIJU_HASH__: JSON.stringify(digest(kaiju)),
          __MESHOPT_DECODER_URL__: JSON.stringify(`/${decoderPath}`),
        },
      };
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: decoderPath, source: decoder });
    },
    async writeBundle({ dir }) {
      // Vite has already copied public/ into the output directory.
      await writeFile(join(dir, "kaiju.glb"), kaiju);
      for (const folder of ["buildings", "vehicles"]) {
        for (const file of await readdir(new URL(`${folder}/`, publicDir))) {
          if (!file.endsWith(".glb")) continue;
          const path = `${folder}/${file}`;
          await writeFile(join(dir, path), await optimize(path));
        }
      }
    },
  };
}
