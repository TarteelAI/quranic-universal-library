# Lessons - 003-agent-native-qul

> High-signal knowledge for future work in this sprint. Story-local context belongs in `spec.json` `notes`, not here.
> Only add entries that would help future work avoid a problem or rediscovery — durable, non-obvious, and not already in `notes` / code / architecture decisions / docs.

## Planning Context

Sprints 001 and 002 `lessons.md` apply unchanged: database safety rules (never `db:reset`/`db:prepare`/`maintain_test_schema!` against snapshots; CMS migrations only; commit only your own `db/schema.rb` lines), public-repo safety (no production data, credentials, private URLs or live-site weaknesses in commits, handoffs, lessons or `VALIDATION.md`), zero Sidekiq / zero SMTP locally, and Docker `linux/amd64` build rules. Facts below were checked on 2026-12-03 against `sprint/003-agent-native-qul` (`a03ffb4b`, cut from `origin/main` @ `e569c3ea`).

- **Worktree setup.** A fresh worktree needs gitignored `.env` and `.env.test.local` copied in, plus its own `yarn install`, `RAILS_ENV=test vite build`, `vite build --ssr`, and `app/assets/builds` before request specs pass; never commit a symlinked `node_modules`.
- **Gate base branch.** `bin/gate` originally diffed RuboCop against `origin/qul-next`; `003-01` updates it to `origin/main` because Sprint 003 is cut from `origin/main`.
- **Raw Markdown docs routing.** In `config/routes.rb`, the Inertia `/docs/:key` route sets `format: false` and `Content::DocsRequest` requires `Accept` to include `text/html` (or `X-Inertia`), whereas the old `get 'docs/:key'` route accepts formats. Place raw Markdown routes (`/docs/:key.md`, `Accept: text/markdown`) in Sprint 003's dedicated block *above* `constraints(PageGroups.constraint(:content))` so they work regardless of `QUL_PAGE_GROUPS` without altering HTML pages, Inertia visits, or XHR / `Accept: */*` help dialogs.
- **Root `/docs/` is gitignored.** Store `SKILL.md` and any tracked agent files in a tracked directory (e.g. `config/agent/`), never under `/docs/`.
- **Cookie-free edge caching.** Reuse `Catalog::PreviewsController`'s pattern (`allow_forgery_protection = false`, `skip_before_action :set_paper_trail_whodunnit`, `request.session_options[:skip] = true`, `s-maxage` + `stale-while-revalidate`). Compute public catalog/manifest ETags from `Catalog::Derived.fingerprint` plus file version/SHA-256 and changelog freshness — never include `download_count` or `anonymous_download_count`, or downloads will bust edge caches.
- **ZIP determinism.** `Exporter::DownloadableResources#zip` uses `rubyzip`, which embeds live mtimes by default. Normalize entry sort order and fixed DOS timestamps so identical exports produce byte-identical ZIPs and unchanged re-exports leave `file_version` constant.
- **`DownloadableFile` storage in test vs dev.** `DownloadableFile` declares `has_one_attached :file, service: Rails.env.development? ? :local : :qul_exports`. Existing specs (`spec/support/download_files.rb`) attach stub blobs on `qul_exports` without uploading bytes; tests that read real bytes (backfill, deterministic exporter, live CLI download) should use local disk blobs (`service_name: 'test'` or development `:local`) and pass `metadata: { analyzed: true }` to avoid enqueueing `ActiveStorage::AnalyzeJob`.
- **No `rack-attack` and `null_store` cache.** Dev and test use `Rails.cache = null_store`. Auth throttling uses DB-backed per-user caps plus Rails 8 `rate_limit` with an explicit store (so RSpec can prove `429` without Redis); edge throttling for downloads and `/api/*` is documented for Cloudflare.
- **Loopback callback vs `hosts.rb`.** `config/initializers/hosts.rb` allows `localhost` (not `127.0.0.1`) for Rails itself; the CLI loopback callback listener binds `127.0.0.1:<ephemeral-port>`, so `Cli::AuthorizationsController` redirects there with `allow_other_host: true` ONLY after strict loopback URI validation (`http://127.0.0.1:<port>/callback` or `http://localhost:<port>/callback`).
- **Bearer header hygiene on redirects.** `Catalog::DownloadsController` returns a `302` redirect to the storage URL (`file.file.url`). The `qul` CLI must strip the `Authorization` header when following cross-origin redirects so Bearer tokens are never sent to storage hosts.
- **Protected surfaces.** Keep all CMS migrations (`db/migrate/`, `db/schema.rb`) and the backfill task (`lib/tasks/`) inside Chunk B; do not edit `Dockerfile`, `docker/`, `ResourcesController`, `ResourcePresenter`, old ERB views (including `profiles/edit.html.erb`), or `ApiClient` (`QulQuranRecord`).

---

## Gotchas & Patterns

_Append new entries at the END. Heading: `### <short topic> — <STORY_ID>`. Never edit or reorder existing entries._
