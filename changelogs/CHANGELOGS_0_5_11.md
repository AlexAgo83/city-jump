# city-jump 0.5.11

Release date: 2026-12-20.

Prepared from main at `153b9e3e0b47eefebc3172c3d202e7524fa55c62`.

## Performance

- Production 3D models are compressed at build time (Meshopt geometry, lossless WebP textures) while the source
  assets, model paths and vertex precision stay unchanged; Babylon's Meshopt decoder is served by the app. A first
  visit downloads about 19.8 MB instead of 38.8 MB, with identical captures. Vehicles and the kaiju are now cached
  like buildings, so a returning visitor does not fetch them again.
  (`153b9e3`)

## Maintenance

- Activate the remaining draft Logics runbook. (`fe51d3a`)
