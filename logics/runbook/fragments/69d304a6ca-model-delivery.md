# Model delivery measurements for 69d304a6ca

`npm run build` replaces copied GLBs in `dist` with Meshopt-compressed models
and converts embedded textures to lossless WebP. The GLBs in `public` are the art
sources. The build preserves vertex precision, names, and scene hierarchy.

| Output models | Files | Baseline bytes | Optimized bytes |
| --- | ---: | ---: | ---: |
| Buildings | 239 | 29,542,556 | 13,812,996 |
| Vehicles | 12 | 3,316,672 | 1,291,296 |
| Kaiju | 1 | 4,897,616 | 3,660,272 |
| Total | 252 | 37,756,844 | 18,764,564 |

The browser smoke check runs after building with
`node --test tests/browser/optimized-models.mjs`. It serves the production output
with the Render content security policy, observes the decoder and GLB responses,
and waits for the real building, vehicle, and kaiju renderers in Chromium and WebKit.

The decoded GLBs matched source vertex attributes, node transforms, triangle
winding, material names, and texture pixels in the local comparison.

## Cold navigation

Playwright opened each build in a fresh browser context on Vite Preview and
recorded browser Resource Timing transfer sizes (including headers) after the
model catalog became ready and the network was idle. This is a local HTTP
measurement. Render edge transport and cache behavior should be checked after
deployment.

| Browser | Viewport widths | Baseline transfer bytes | Optimized transfer bytes |
| --- | --- | ---: | ---: |
| Chromium, default render loop | 375, 1366 | 38,785,758 | 19,800,311 |
| Chromium, capture fixture | 375, 1366 | 38,747,183 | 19,761,736 |
| WebKit, capture fixture | 375, 1366 | 38,749,572 | 19,764,143 |

Chromium requested 248 GLBs per visit, whose response bodies fell from
37,749,980 to 18,756,240 bytes. All 252 GLBs still ship in the production build.

The capture fixture manually renders at the same ocean and shore animation
phase and uses slightly fewer startup shader requests. This worker exposes no
hardware GPU. Hardware WebGL image comparisons at both widths and confirmation
of returning-visitor cache hits on Render are follow-ups.

## Local image comparisons

The table shows the percentage of pixels with any RGB channel differing by more
than one 8-bit level. The threshold is less than 0.1% for each pair.

| Browser | Width | Start | District | Street | Kaiju |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium | 375 | 0% | 0% | 0% | 0% |
| Chromium | 1366 | 0% | 0% | 0% | 0% |
| WebKit | 375 | 0% | 0% | 0% | 0.000328% |
| WebKit | 1366 | 0% | 0% | 0% | 0% |

Fourteen pairs matched exactly. WebKit's kaiju differed at 13 of 304,500 pixels
at 375 px (one pixel exceeded one channel level) and at 10 of 1,229,400 pixels
at 1366 px (none exceeded one channel level).

Mission artifacts include `models-<browser>-<width>-<before|after>-<scene>.png`
and `model-evidence.mjs`. For a hardware replay, place the baseline build in
`.tmp/model-baseline-dist` and the optimized build in `dist`, then use
`jarvis-gpu -- node .jarvis-artifacts/model-evidence.mjs --gpu` and check
the reported WebGL renderer before accepting the comparisons.
