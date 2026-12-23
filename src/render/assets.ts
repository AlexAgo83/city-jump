import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression";

declare const __APP_VERSION__: string;
declare const __KAIJU_HASH__: string;
declare const __MESHOPT_DECODER_URL__: string;

if (typeof __MESHOPT_DECODER_URL__ === "string") {
  MeshoptCompression.Configuration.decoder.url = __MESHOPT_DECODER_URL__;
}

/**
 * public/_headers sets one year of immutable caching for /buildings/*. Every model URL must carry
 * this package-derived query key so a release that changes assets also refreshes returning users.
 */
export const ASSET_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "test";

export const KAIJU_ASSET_VERSION = typeof __KAIJU_HASH__ === "string" ? __KAIJU_HASH__ : ASSET_VERSION;
