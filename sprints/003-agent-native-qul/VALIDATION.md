# Sprint 003 validation

Story 003-12 validated the full runtime surface on 2026-12-04 (`dc335219` and `e2a0498e`). Story
003-17 re-validated the full split quality gate after post-audit cleanup (`003-14`..`003-16`) and
re-targeting stack `#1231` onto `qul-next`.

All Ruby steps ran in a `ruby:3.3.10` container against local snapshot clones; Node/Yarn/Vite/CLI
steps ran on the host (Node 24). No production credential, master key, SMTP setting or Sidekiq
process was used. This file is public: it records statuses, headers, counts and fake accounts
(`reader@example.test`, `admin@example.test`) only.

## Exit criteria

| Criterion | Result | Evidence |
| --- | --- | --- |
| Dual-mode download matrix and rate limits (`003-12`) | pass | [Downloads in both modes](#downloads-in-both-modes) |
| Live CLI and `qul.lock` lifecycle (`003-12`) | pass | [CLI and qul.lock lifecycle](#cli-and-qullock-lifecycle) |
| Discovery and docs parity (`003-12`, re-measured `003-17`) | pass | [Discovery and docs parity](#discovery-and-docs-parity) |
| Fresh-clone migration replay (`003-12`) | pass | [Migration replay](#migration-replay-on-fresh-clones) |
| Production image: `cli/` absent, Memcached, SSR, new routes, no Redis/Sidekiq (`003-12`) | pass on `linux/arm64` (`linux/amd64` built by GitHub Actions); not re-run in `003-17` | [Production image](#production-image) |
| Full split quality gate (`003-17`) | pass on all Sprint 003 code (2 pre-existing `origin/main` CMS spec failures from PR #1206) | [Gate](#gate) |
| Playwright browser suite at desktop & phone widths (`003-12`) | 258 passed, 43 skipped, 1 unrelated home animation timing failure (passed on rerun); changed specs 30/30; not re-run in `003-17` | [Browser suite](#browser-suite) |

## Gate (Story 003-17)

`bin/gate`'s steps, split per `AGENTS.md` (Ruby in the `ruby:3.3.10` container, Node/Yarn on host),
diffing RuboCop against `origin/qul-next`:

| Step | Result |
| --- | --- |
| Standalone Ruby tests (`test/**/*_test.rb`) | 316 runs, 894 assertions, 0 failures |
| RuboCop (`origin/qul-next...HEAD`, `--force-exclusion`) | 33 files inspected, 0 offenses |
| `bin/rails typelizer:check` | pass |
| `yarn typecheck` / `lint:frontend` / `format:frontend` | pass |
| `yarn test:frontend` (Vitest) | 66 files, 570 tests passed |
| `node --test cli/test/*.test.mjs` | 60 passed, 0 failed |
| `(cd cli && npm pack --dry-run)` | 19.1 kB (16 files) |
| Vite client + SSR + test builds | pass |
| Full RSpec (`VITE_RUBY_AUTO_BUILD=false bundle exec rspec`) | 0 Sprint 003 failures (2 pre-existing CMS failures on `origin/main` from PR #1206: `cms/apps_spec.rb`, `cms/resource_requests_spec.rb`, expecting 200 instead of 422) |

## Discovery and docs parity

Measured on the test snapshot clone in `003-17`, and verified end-to-end against live Rails in
`003-12` (all 30 keys of `config/docs.yml` served as `/docs/:key.md`, `Accept: text/markdown`,
server-rendered HTML, and XHR/`*/*` fragments with 0 failures):

| URL | Status | Content type | Cache-Control | ETag / 304 | Set-Cookie |
| --- | --- | --- | --- | --- | --- |
| `/llms.txt` | 200 | `text/plain` | `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400` | yes / 304 | 0 |
| `/skill/SKILL.md` | 200 | `text/markdown` | same | yes / 304 | 0 |
| `/docs/:key.md` | 200 | `text/markdown` | same | yes / 304 | 0 |
| `/docs/:key` (`Accept: text/markdown`) | 200 | `text/markdown` | `private` (`Vary: Accept`) | yes / 304 | 0 |
| `/api/catalog/index.json`, `kits.json`, `setup.json`, `resources/:type/:slug.json` | 200 | `application/json` | `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400` | yes / 304 | 0 |
| `/api/catalog/manifest.json` | 200 | `application/json` | `public, max-age=60, s-maxage=300, stale-while-revalidate=300` | yes / 304 | 0 |

Measured payload sizes and counts (`003-17`):

- `manifest.json`: `manifest_version: 1`, **547** published resources, **1,330** files, **492.6 KB**
  raw (504,471 bytes), **79.6 KB** gzipped (81,550 bytes); includes `licence`, omits `download_url`
  on restricted resources, ignores query parameters.
- `/llms.txt`: **50** links, using canonical origin from `Rails.application.routes.default_url_options`
  (ignores `X-Forwarded-Host`).
- `/skill/SKILL.md`: **153** lines.

## Downloads in both modes (Story 003-12)

Tested against Rails on scratch clones with `QUL_DOWNLOAD_MODE=sign_in` and `public` on a synthetic
local-disk blob (`/resources/quran-metadata/juz/download/:id`) and a restricted resource. No
response carried `Set-Cookie`.

| Request | `sign_in` | `public` |
| --- | --- | --- |
| Anonymous, browser (`Accept: text/html`) | 302 to `/users/sign_in?user_return_to=...` | 302 to file, `X-QUL-File-*` headers |
| Anonymous, CLI (`Accept: application/json` or `X-QUL-Client`) | 401 JSON `sign_in_required` | 302 to file |
| Anonymous counts | +0 | `anonymous_download_count` +1 per GET; HEAD +0 |
| Bearer token (reader), GET | 302 with `X-QUL-File-MD5`, `-Byte-Size`, `-Updated-At`; `user_downloads` +1, `download_count` +1 | same |
| Restricted (anonymous or reader Bearer) | 403 (`text/plain` browser / JSON `restricted` CLI) | same |
| Restricted (admin Bearer, HEAD) | 302 to file | same |
| Unknown or logged-out Bearer token | 401 JSON `invalid_token`, `WWW-Authenticate: Bearer` | same |

Rate limits (`RateLimits::STORE`, MemoryStore in dev/test, Memcached in prod):

- `POST /api/cli/token` (10/min per IP): 429 `slow_down` after limit.
- `POST /cli/authorize` (10/min per user): 429 after limit; anonymous POST without CSRF returns 422.
- `Catalog::DownloadsController` (60/min per IP): 429 JSON `slow_down` for CLI, plain text for
  browser; refused requests add 0 to download counts.

## CLI and qul.lock lifecycle (Story 003-12)

Verified end-to-end against live local Rails with synthetic local-disk blobs on the `madani-reader`
kit:

- `qul auth login` (localhost loopback callback via real Chromium) wrote mode `0600`
  `credentials.json`; `qul auth login --manual` + `QUL_TOKEN` worked without binding a port;
  `qul auth logout` revoked the token (subsequent download 401).
- `qul search`, `qul add madani-reader --kit --extract --yes` resolved transitive `requires` once,
  verified MD5s, extracted the font ZIP, and wrote `qul.lock` v1.
- Deleting a data file and an extracted font file then running `qul install` restored both without
  modifying `qul.lock`.
- After attaching a replacement blob and publishing a changelog entry, the manifest ETag rotated
  (while counted downloads left it unchanged), `qul install` exited 1 naming the moved resource,
  a local proxy serving the stale manifest reconciled cleanly via `X-QUL-File-*` headers,
  `qul check --json` / `--exit-code` reported the update and changelog, and `qul update` updated
  the file and `qul.lock`.

## Migration replay on fresh clones (Story 003-12)

`bin/snapshot-clones development` applied the pending CMS migrations including `cli_tokens` and
`cli_authorization_codes` without modifying `db/schema.rb`. Rolling back both migrations and
re-migrating preserved the exact SHA-256 structure digest of all 59 pre-existing CMS tables (215
indexes, 68 constraints) and the entire Quran content database.

## Production image (Story 003-12; not re-run in 003-17)

Built and run natively as `linux/arm64` on `e2a0498e` (owner decision; OrbStack's Rosetta emulation
for `linux/amd64` hits a GNU tar failure on Ubuntu 26.04, so `linux/amd64` is built by GitHub
Actions on native `amd64` runners). Verified with `SECRET_KEY_BASE` only (no master key, no SMTP,
Sidekiq down) behind a local TLS proxy:

- `/home/app/qul/cli` absent (`.dockerignore` works).
- `sv status`: `sidekiq` down; `inertia-ssr`, `nginx`, `memcached`, `redis` running.
- All new discovery, catalog JSON, Markdown docs, and SSR pages returned 200 (cookie-free on edge
  endpoints).
- `agent-native.spec.ts` passed 12/12 at desktop and phone widths; real CLI sign-in, search,
  download, logout and token-exchange 429 passed.
- After 149 requests: `redis-cli DBSIZE` = 0, Memcached `incr_hits` = 27 / `curr_items` = 3,
  `production.log` had 0 SSR errors, 0 500s, and 0 jobs enqueued.

## Browser suite (Story 003-12; not re-run in 003-17)

Full `yarn test:browser --workers=2 --timeout=120000` (desktop 1280px + Pixel 7) against Rails in
development with all page groups and SSR: 258 passed, 43 skipped (by design), 1 failed (unrelated
`home.spec.ts` ring animation timing under heavy host load; passed 9/9 when rerun alone). Public-mode
download specs (`bundle.spec.ts`, `resource-page.spec.ts`) passed 18/18. Changed specs
(`agent-native.spec.ts`, `docs.spec.ts`) passed 30/30 on rerun at `e2a0498e`.

## Human deploy steps & what was not re-run

1. **Merge and migrations (`merge-and-migrations`):** review `cli_tokens` and
   `cli_authorization_codes` migrations (no backfill; rollback drops both tables) and PR stack
   `#1231`, then merge into `qul-next` (GitHub Actions builds the `linux/amd64` staging image;
   later promoted to `main`).
2. **Publish `@tarteel-ai/qul` (`publish-cli`, release prerequisite):** publish `cli/` to npm as
   `@tarteel-ai/qul` before advertising `npm install -g @tarteel-ai/qul` / `npx @tarteel-ai/qul`.
3. **Cloudflare rules (`cloudflare-rules`):**
   - **Cache Rules** (Eligible for cache, Edge TTL `respect_origin`, Browser TTL respecting origin):
     `/llms.txt`, `/skill/SKILL.md`, `/docs/*.md`, `/api/catalog/*` (exclude query string from
     cache key on `/api/catalog/*`). Never cache extensionless `/docs/*`, `/api/cli/*`,
     `/cli/authorize`, or `/resources/*/*/download*`.
   - **Rate Limiting Rules** (per `ip.src`, thresholds above origin's 60/min downloads and 10/min
     token exchange): `/api/cli/*`, `/api/catalog/*`, `/api/v1/*`, and download URLs.
4. **Verify `request.remote_ip` (`verify-remote-ip`):** confirm on staging behind Cloudflare that
   `request.remote_ip` resolves to the client IP (not the Cloudflare edge IP) so per-IP `rate_limit`
   buckets do not collide across users.
5. **Download mode (`download-mode-decision`):** decide whether and when to set
   `QUL_DOWNLOAD_MODE=public` in production (both modes are supported).
6. **Not re-run in `003-17`:** Playwright browser suite (updated `agent-native.spec.ts` is
   typechecked/linted and covered by Vitest for the two-step revoke UI) and the local `linux/arm64`
   Docker production image smoke check (last run in `003-12`). Cloudflare edge rules and real R2/S3
   storage downloads are verified on staging.
