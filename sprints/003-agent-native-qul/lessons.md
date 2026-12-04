# Lessons - 003-agent-native-qul

> High-signal knowledge for future work in this sprint. Story-local context belongs in `spec.json` `notes`, not here.
> Only add entries that would help future work avoid a problem or rediscovery — durable, non-obvious, and not already in `notes` / code / architecture decisions / docs.

## Planning Context

Sprints 001 and 002 `lessons.md` apply unchanged: database safety rules (never `db:reset`/`db:prepare`/`maintain_test_schema!` against snapshots; CMS migrations only; commit only your own `db/schema.rb` lines), public-repo safety (no production data, credentials, private URLs or live-site weaknesses in commits, handoffs, lessons or `VALIDATION.md`), zero Sidekiq / zero SMTP locally, and Docker `linux/amd64` build rules. Facts below were checked on 2026-12-03 against `sprint/003-agent-native-qul` (`a03ffb4b`, cut from `origin/main` @ `e569c3ea`).

- **Worktree setup.** A fresh worktree needs gitignored `.env` and `.env.test.local` copied in, plus its own `yarn install`, `RAILS_ENV=test node_modules/.bin/vite build`, `node_modules/.bin/vite build --ssr`, and `app/assets/builds` before request specs pass; never commit a symlinked `node_modules`.
- **Gate base branch.** `bin/gate` originally diffed RuboCop against `origin/qul-next`; `003-01` updates it to `origin/main` because Sprint 003 is cut from `origin/main`.
- **Raw Markdown docs routing.** In `config/routes.rb`, the Inertia `/docs/:key` route sets `format: false` and `Content::DocsRequest` requires `Accept` to include `text/html` (or `X-Inertia`), whereas the old `get 'docs/:key'` route accepts formats. Place raw Markdown routes (`/docs/:key.md`, `Accept: text/markdown`) in Sprint 003's dedicated block *above* `constraints(PageGroups.constraint(:content))` so they work regardless of `QUL_PAGE_GROUPS` without altering HTML pages, Inertia visits, or XHR / `Accept: */*` help dialogs.
- **Root `/docs/` is gitignored.** Store `SKILL.md` and any tracked agent files in a tracked directory (`config/agent/SKILL.md`), never under `/docs/`.
- **Active Storage blob is the version primitive.** Every export (`QulExportedFileKeyGenerator`) and ActiveAdmin direct upload (`app/admin/downloads/downloadable_file.rb:92`) attaches a fresh `ActiveStorage::Blob` with a Rails-computed MD5 `checksum`, `byte_size` and `created_at` (already exposed as hex `md5` in `Catalog::ResourcePage.download`). Do not add custom SHA-256 columns or touch `lib/exporter/` (which also overlaps `origin/qiraat/*` and reuses SQLite `.db` files across runs). Normalize blank `blob.checksum` to `nil` (never `""`).
- **Cookie-free edge caching & ETag freshness.** Reuse `Catalog::PreviewsController`'s pattern (`allow_forgery_protection = false`, `skip_before_action :set_paper_trail_whodunnit`, `request.session_options[:skip] = true`, `s-maxage` + `stale-while-revalidate`). Compute public catalog/manifest ETags from `Catalog::Derived.fingerprint` plus published attached `active_storage_blobs` (`id`, `checksum`, `byte_size`, `created_at`) and published `change_logs` — never include `download_count` or `anonymous_download_count`, or downloads will bust edge caches. Keep `/api/catalog/manifest.json` a single full response (no `?slugs=` query-string cache fragmentation).
- **Stale edge manifest vs live download redirect.** Because `/api/catalog/manifest.json` is edge-cached while `/resources/:type/:slug/download/:file_id` is an uncached `302`, `Catalog::DownloadsController` emits `X-QUL-File-MD5`, `X-QUL-File-Byte-Size`, and `X-QUL-File-Updated-At` on the `302`. The CLI fetches the first hop with `redirect: 'manual'` so it can read those headers AND strip `Authorization` before following the cross-origin `Location` to storage.
- **`DownloadableFile` storage in test vs dev.** `DownloadableFile` declares `has_one_attached :file, service: Rails.env.development? ? :local : :qul_exports`. Existing specs (`spec/support/download_files.rb`) attach stub blobs on `qul_exports` without uploading bytes; tests that download real bytes (live CLI tests, `VALIDATION.md`) should attach local disk blobs (`service_name: 'test'` or development `:local`) with `metadata: { analyzed: true }` to avoid enqueueing `ActiveStorage::AnalyzeJob`.
- **Cache store & throttling.** Production runs Memcached on `localhost:11211` (`Dockerfile:41-43`, `config/environments/production.rb:63`), while dev and test use `Rails.cache = null_store`. Auth codes and per-user caps live in the CMS database; controller `rate_limit` on `/cli/authorize`, `/api/cli/token` and `Catalog::DownloadsController` uses `store: Rails.env.production? ? Rails.cache : ActiveSupport::Cache::MemoryStore.new` so `429` is provable in RSpec without Redis and backed by Memcached in production, paired with Cloudflare edge rules.
- **Loopback callback vs `hosts.rb`.** `config/initializers/hosts.rb` allows `localhost` (not `127.0.0.1`) for Rails itself; the CLI loopback callback listener binds `127.0.0.1:<ephemeral-port>`, so `Cli::AuthorizationsController` redirects there with `allow_other_host: true` ONLY after strict loopback URI validation (`http://127.0.0.1:<port>/callback` or `http://localhost:<port>/callback`).
- **Protected surfaces.** Keep Sprint 003's two new CMS table migrations (`cli_tokens`, `cli_authorization_codes`) isolated in Chunk B; do not alter existing tables (`downloadable_files`, `change_logs`), `lib/exporter/`, `Dockerfile`, `docker/`, `ResourcesController`, `ResourcePresenter`, old ERB views (including `profiles/edit.html.erb`), or `ApiClient` (`QulQuranRecord`).

---

## Gotchas & Patterns

_Append new entries at the END. Heading: `### <short topic> — <STORY_ID>`. Never edit or reorder existing entries._

### Gate RuboCop lints whole files — 003-01

`bin/gate` lints every changed Ruby file whole, and some legacy files carry many pre-existing offenses (`app/services/docs_page_service.rb` has ~150). Editing such a file fails the gate. Put new code in a new file, or autocorrect the legacy file in its own commit. Inside `qul-sprint-003`, `git` fails because the worktree's `.git` points at a host path. List the changed files on the host and pass them to `docker exec qul-sprint-003 bundle exec rubocop`.

### Container sees a half-written file right after an edit — 003-03

The `qul-sprint-003` bind mount can briefly show a truncated copy of a file edited on the host, so an RSpec run started straight after an edit can fail with `SyntaxError ... unexpected end-of-input` in a file that is fine. Wait until `docker exec qul-sprint-003 ruby -c <file>` passes before running the specs, rather than chasing a syntax error that is not there.

### Browser runs from a worktree container — 003-11

Rails in `qul-sprint-003` cannot reach a Vite dev server, and the one on host port 3036 may belong to another checkout. Build this worktree's assets with `RAILS_ENV=development node_modules/.bin/vite build` (into `public/vite-dev`), start Rails with `VITE_RUBY_AUTO_BUILD=false`, and start the SSR bundle in the container (`node public/vite-ssr/ssr.mjs`, port 13714) or `shell.spec.ts`'s server-rendered check fails. Then `QUL_BROWSER_BASE_URL=http://localhost:3003 yarn test:browser …`.

### Validation runs on fresh scratch clones — 003-12

A fresh `bin/snapshot-clones development` clone has no slugs and no apps rows: run the cutover's
`bin/rails catalog:backfill` and `bin/rails apps:import` on it first, or `/api/catalog/kits.json`
lists kits with no items and `apps.spec.ts` fails. When the host has no Ruby in the Gemfile range,
Playwright needs `QUL_BROWSER_RAILS_RUNNER="docker exec -e QUL_CMS_CONTENT_DB_NAME=… -e
QUL_QURAN_CONTENT_DB_NAME=… qul-sprint-003 bin/rails runner"`, or every spec with a Rails fixture
fails in `beforeAll`. A development SSR process (`node public/vite-ssr/ssr.mjs`) in the same
container holds port 13714, so RSpec's `SsrServer.with_ssr` specs fail with "Port 13714 is in use":
stop it before RSpec. Give RSpec its own clone names (`QUL_CMS_CONTENT_TEST_DB_NAME`,
`QUL_QURAN_CONTENT_TEST_DB_NAME`) when other checkouts share the Postgres server.

### No linux/amd64 image build under OrbStack Rosetta — 003-12

The image's Ubuntu 26.04 GNU tar fails every extract under OrbStack's Rosetta amd64 emulation
(`tar: …: Cannot open: Function not implemented`), so `docker build --platform linux/amd64` stops
at the Dockerfile's rvm Ruby step. Check first with
`docker run --rm --platform linux/amd64 phusion/passenger-customizable:3.2.3 bash -c 'cd /tmp && mkdir a && echo hi > a/x && tar czf a.tgz a && mkdir b && tar xzf a.tgz -C b'`.
The build needs native amd64 or QEMU (`orb config set rosetta false` restarts every container,
the snapshot Postgres included, so it is the owner's call).
