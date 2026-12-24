# city-jump 0.5.12

Release date: 2026-12-24.

Prepared from main at `40e13ec437bf5fb776df3b99a29d8332860e42c8`.

## Deployment

- Added Cloudflare Pages as a second deployment target, with cache and security
  headers supplied by the app. (#19)
- Made Cloudflare Pages the sole production host. The legacy Render address now
  permanently redirects to Pages. (#20)

## Maintenance

- Moved CSP digest updates to `public/_headers` and made the Pages release build
  verify that the deployed header file matches the source. (#20)
