# Static site release blueprint

This project can ship as a static site. The game keeps state in browser localStorage and
loads bundled JavaScript plus static GLB assets, so it does not need a server runtime.

## Version

- Release version: `0.5.12`
- Tag: `v0.5.12`
- Production: <https://city-jump.pages.dev/>
- Legacy address (permanent redirect to production): <https://city-jump.onrender.com/>
- Artifact directory: `dist/`

## Release procedure

The order matters, and not for ceremony. Gate evidence in `logics/release/evidence.jsonl` is
anchored to the release commit, and the release commit resolves to the tag once one exists. Record
evidence before tagging and it anchors to a moving `HEAD`, so the commit that records the evidence
invalidates the evidence it records -- which is how 0.5.1 ended up re-recording three gates.

1. Bump `package.json` and `package-lock.json`, stamp the README badge, `SECURITY.md` and the
   version and tag above, then `npm run check:versions`.
2. Write `changelogs/CHANGELOGS_x_y_z.md` and link it from `changelogs/README.md`.
3. Run `npm run ci` and `npm run test:e2e`. GitHub Actions runs the first and not the second, so
   the browser suite only ever passes here.
4. Commit. **This commit is the release commit.**
5. Push it, and wait for the CI run on that exact commit.
6. Tag it `vx.y.z` once CI is green.
7. Record `version_metadata`, `changelog`, `local_validation`, `git_push` and `ci` in one pass,
   every entry carrying the tagged commit. Commit and push that evidence.
8. Publish the GitHub release. It deploys the tagged commit to Cloudflare Pages.
9. Verify the Cloudflare Pages site serves the new version, then record `github_release` and
   `production_deployment`. Sample the site more than once: it sits behind a cache and can serve
   the previous `index.html` for a while after the deploy reports success.

`logics-manager release validate <version>` is the check at every step, and
`logics-manager release status` is the only thing that may be quoted as "the release is ready".

## Build

```bash
npm ci
npm run release:static
```

`release:static` runs the normal local project gate through `npm run ci`, and `ci` runs
the Vite production build. The deployable output is `dist/`.

## Static host contract

- Serve `dist/index.html` for `/`.
- Cache `/assets/*`, `/buildings/*`, `/vehicles/*` and `/kaiju.glb` as immutable for one year.
- Set `Cache-Control: no-cache` on `/index.html` and `/site.webmanifest`.
- Keep client-side storage enabled; named saves and autosave live in localStorage.
- No server API, database, secret, or environment variable is required.

## Host configuration

Cloudflare Pages is the sole production host. [`render.yaml`](../render.yaml) defines the
legacy static service with automatic deploys disabled and one permanent redirect to Pages.
The build publishes only `dist/moved.txt` because Render serves existing files before
applying [redirect rules](https://render.com/docs/redirects-rewrites). Browsers retain
the `#city=` fragment when following the redirect.

Edit response headers directly in [`public/_headers`](../public/_headers). Vite copies it
to `dist/_headers`, which Cloudflare Pages reads as
[response header configuration](https://developers.cloudflare.com/pages/configuration/headers/).
After editing the inline script in `index.html`, run `npm run csp:sync` and include
the updated `public/_headers` in the same change. The architecture tests check the CSP
digest and asset cache rules. Keep `style-src 'self'` for the emitted HUD stylesheet.
Babylon uses blob URLs for embedded GLB textures, and the local meshopt decoder needs
WebAssembly and a blob worker.

After deployment, inspect the Pages response headers. Pages redirects `/index.html` to
`/`, so follow the redirect to inspect the served document's CSP. Confirm the HTML
links a fingerprinted `/assets/*.css` stylesheet, the stylesheet returns HTTP 200
with a CSS content type, and a fresh browser session reports no CSP violations.
Keep the HTML, fingerprinted assets, and headers together in a rollback. Use the CSP
from `public/_headers` when testing the built site locally with production headers.

## Historical Render CSP stylesheet incident

The Render Blueprint defined the CSP when Render hosted the game. On 2026-10-31,
Chromium reproduced a production failure. The response allowed style hash
`sha256-dXfMueqj2NrmKNtGO2iXqKbkSUjpBYNVJliTPSKhJgk=`
but the inline stylesheet required `sha256-455pl8DJMdw5wUt8YDhx3h0mmXmNtDg379xkITGOJHI=`.
The received CSP matched the Blueprint. Response headers included `server: cloudflare`,
`cf-cache-status: HIT` and `rndr-id`; these show the delivery path, but do not establish
whether an operator has configured additional Cloudflare or Render dashboard overrides.
No such account settings were available for this investigation.

The fix moved HUD CSS to `src/ui/hud.css`. Vite emitted a fingerprinted
`/assets/*.css` file, which let the policy drop the style hash. The Render rollout
called for deploying the new HTML and CSS before removing the old hash from the
Blueprint. During reproduction, `/` was served with `s-maxage=300`, so checks needed
to account for cached HTML.

## Deployment workflow

The [Cloudflare Pages workflow](../.github/workflows/cloudflare-pages-deploy.yml)
checks that the package version matches the tag and that CI passed on the tagged
commit. It runs `npm ci && npm run build` on that commit and checks that
`dist/_headers` matches `public/_headers`. It uploads `dist/` to the `city-jump` Pages
project on its production branch `main` using the `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` repository secrets.

To redeploy a tag that contains `public/_headers`, open GitHub **Actions**, select
**Deploy Cloudflare Pages on release**, and choose **Run workflow** from `main`.
Enter the existing tag in `release_tag` and start the run.

## Manual smoke check

```bash
npm run preview
```

Open the preview URL and check that the scene loads, building assets appear, the favicon
shows, and a named save can be created and reloaded.
