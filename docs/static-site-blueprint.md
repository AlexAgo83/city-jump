# Static site release blueprint

This project can ship as a static site. The game keeps state in browser localStorage and
loads bundled JavaScript plus static GLB assets, so it does not need a server runtime.

## Version

- Release version: `0.5.11`
- Tag: `v0.5.11`
- Production (Cloudflare Pages): <https://city-jump.pages.dev/>
- Render: <https://city-jump.onrender.com/>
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
8. Publish the GitHub release. It triggers deployments to Cloudflare Pages and Render for
   the tagged commit.
9. Verify both sites serve the new version, then record `github_release` and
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

[`render.yaml`](../render.yaml) is the Render Static Site Blueprint. Vite copies
[`public/_headers`](../public/_headers) to `dist/_headers`, where Cloudflare Pages reads
it as [response header configuration](https://developers.cloudflare.com/pages/configuration/headers/).
On Render, `_headers` is an ordinary static file containing only public header values.
Render applies its header rules from the Blueprint.

Keep the CSP value double-quoted in YAML because the policy contains colon-space sequences.
After a header change in `render.yaml`, regenerate the Pages file with
`node scripts/pages-headers.mjs > public/_headers`. If the inline script changes, run
`npm run csp:sync` first to update the digest in `render.yaml`. The architecture tests
check the digest and header parity. After deployment, check the actual response headers
on both hosts. Pages redirects `/index.html` to `/`, so follow the redirect to inspect
the served document's CSP.

## Render CSP stylesheet deployment note

The CSP is declared in `render.yaml` as a Render Static Site response header, not in
application code or middleware. On 2026-10-31, Chromium reproduced the production
failure: the response allowed style hash `sha256-dXfMueqj2NrmKNtGO2iXqKbkSUjpBYNVJliTPSKhJgk=`
but the inline stylesheet required `sha256-455pl8DJMdw5wUt8YDhx3h0mmXmNtDg379xkITGOJHI=`.
The received CSP matched the Blueprint. Response headers included `server: cloudflare`,
`cf-cache-status: HIT` and `rndr-id`; these show the delivery path, but do not establish
whether an operator has configured additional Cloudflare or Render dashboard overrides.
No such account settings were available for this investigation.

HUD CSS now lives in `src/ui/hud.css`. Vite emits a fingerprinted `/assets/*.css` file
and links it from the built HTML, removing the changing style hash from the policy.
Keep `style-src 'self'`; the remaining inline script still uses `npm run csp:sync`.

For deployment, the operator must:

1. Review and merge the change, then follow the normal release procedure above.
   `autoDeploy: false` means merging alone does not deploy it.
2. Deploy the new HTML and fingerprinted assets first: the existing policy already
   permits same-origin CSS. Then synchronize the Render Blueprint header configuration
   to remove the obsolete style hash, allowing for cached old HTML before tightening it.
   A release deploy hook does not prove the Blueprint headers were synchronized.
3. Check the actual response CSP on both `/` and `/index.html`: it must include
   `style-src 'self'`, with no stale style hash or second conflicting CSP. If it differs,
   inspect Render custom headers and any Cloudflare header transform rules.
4. Confirm the HTML links the new `/assets/*.css`, that the stylesheet returns HTTP 200
   with a CSS content type, and that a fresh Chromium session reports no CSP violations.
   Check the canvas and HUD at mobile and desktop widths. Repeat after the CDN cache
   expires or is purged: `/` was served with `s-maxage=300` during reproduction.
5. Keep the HTML, fingerprinted assets, and header configuration together when rolling
   back. Old HTML containing inline CSS cannot use the new `style-src 'self'` policy.

Local preview does not apply Render headers automatically. Browser validation of this
fix must serve the built `dist/` with the exact CSP from `render.yaml`.

## Deployment workflows

- [Cloudflare Pages](../.github/workflows/cloudflare-pages-deploy.yml) checks the package
  version against the tag and successful CI on the tagged commit, builds the tagged commit with `npm ci && npm run build`, and
  uploads `dist/` to the `city-jump` Pages project on its production branch `main`.
  The action uses the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.
  For tags such as `v0.5.11` that predate `public/_headers`, the workflow generates
  `dist/_headers` from the tagged `render.yaml`.
- [Render](../.github/workflows/render-release-deploy.yml) checks the package version and
  successful CI on the tagged commit, then triggers the Render build using the
  `RENDER_DEPLOY_HOOK_URL` repository secret.

To redeploy a tag, open GitHub **Actions**, select **Deploy Cloudflare Pages on release**
or **Deploy Render on release**, and choose **Run workflow** from `main`. Enter the
existing tag (for example, `v0.5.11`) in `release_tag` and start the run. Dispatch each
workflow to redeploy both hosts.

## Manual smoke check

```bash
npm run preview
```

Open the preview URL and check that the scene loads, building assets appear, the favicon
shows, and a named save can be created and reloaded.
