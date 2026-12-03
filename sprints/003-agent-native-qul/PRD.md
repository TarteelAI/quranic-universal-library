# Sprint PRD: 003-agent-native-qul

## Purpose / Why Now

Sprints 001 and 002 shipped the redesigned QUL catalog, resource detail pages, docs, guided setup and starter kits on `main`. Developers increasingly build Quranic apps with coding agents (Claude Code, Codex, Cursor, Antigravity), yet QUL's catalog, docs, guided setup and versioned file downloads are only reachable as HTML pages and require interactive browser sign-in when `QUL_DOWNLOAD_MODE` is `sign_in`. Rather than inviting third-party production app traffic onto live per-ayah API endpoints, this sprint makes QUL agent-native around its core model: discover compatible resources, download and verify versioned datasets to self-host, integrate them from real schemas and tutorials, and check for safe updates via a manifest and lockfile. It implements both anonymous (when `QUL_DOWNLOAD_MODE=public`) and browser-authenticated CLI download paths so QUL can toggle public downloads on or off without breaking developer workflows, while laying the auth foundation for future authenticated CLI actions (such as requesting resources or contributing data).

## Context

- `AGENTS.md`, `DECISIONS.md` and `GLOSSARY.md`: project rules, settled architecture decisions and vocabulary (page groups, computed fields, download mode, kits, guided setup).
- `sprints/001-inertia-foundation-and-catalog/` and `sprints/002-content-pages-and-guided-setup/`: prior PRDs, `lessons.md` and `VALIDATION.md`. All database-safety, public-repo, SSR, page-group and zero-Sidekiq-on-write rules carry forward unchanged.
- Existing decoupled domain services ready for machine-readable serialization: `Catalog::SearchQuery`, `Catalog::ResourcePage`, `Catalog::Derived` (script family, rendering, lifecycle status, `superseded_by`, `requires` and `pairs_with` links), `Catalog::FormatDoc` (column tables and code samples), `Catalog::Taxonomy`, `GuidedSetup`, `Kits` (`config/kits.yml`), and `Content::DocPage` (`config/docs.yml`, 46 markdown files in `app/views/docs/markdown/`).
- Existing download and versioning primitives: `Catalog::DownloadsController` and `DownloadMode` (`sign_in` vs `public`), `DownloadableFile` (`download_count`, `anonymous_download_count`, Active Storage blob checksum and byte size), `ChangeLog` (linked to `resource_content_id`), and `ExportedAssetVersioning` / `ExportAssetsManifest` (which already implement SHA-256 content-hashed monotonic versioning for internal CDN exports).
- `app/models/api_client.rb`: belongs to the Quran content database (`QulQuranRecord`) and enqueues Sidekiq jobs; separate from user-owned CMS tokens.
- Docs already behind the code: `app/views/docs/markdown/api.md` still describes a planned live REST API as the primary integration path and does not describe agent discovery, manifests or the download-first workflow; `public/robots.txt` disallows `/resources/*/*/download` without distinguishing agent discovery policy.
- Design decisions ratified before this sprint (team design exploration, not committed): download-first agent-native foundation without a live ayah-query API or query-time MCP in v1; ship an official agent skill and a minimal CLI with browser localhost-callback authentication; design for both `QUL_DOWNLOAD_MODE=sign_in` and `QUL_DOWNLOAD_MODE=public`; keep existing `/api/v1` separate and unpromoted for app backends.

## Terms

New terms introduced by this sprint (to be added to `GLOSSARY.md` at write-back):

- **Catalog index**: the public, edge-cacheable JSON summary of all published QUL resources, including slugs, types, formats, computed lifecycle status, `superseded_by`, `requires` / `pairs_with` links and licences.
- **Download manifest**: the compact, edge-cacheable JSON index of published downloadable files keyed by resource slug and format, carrying each file's content version, schema version, SHA-256 digest, byte size, download URL, status and recent changelog summaries.
- **File version**: a monotonic integer on a published downloadable file that increments only when the exported file's SHA-256 digest changes, never on an unchanged re-export.
- **Schema version**: an integer on a downloadable file (default `1`) incremented only when a resource's table columns or JSON structure changes in a breaking way.
- **Lockfile (`qul.lock`)**: a versioned JSON file committed in a developer's repository recording the QUL resource slugs, file versions, schema versions, SHA-256 digests, formats, local paths and licences currently integrated into that app.
- **CLI token**: a user-owned, revocable Bearer token stored as a hash in the CMS database, issued via a browser localhost-callback sign-in flow and used by the CLI or automated scripts to authenticate QUL requests.
- **Agent skill (`SKILL.md`)**: the hosted, installable instruction set that guides coding agents through inspecting a developer's repository, resolving compatible QUL resources, handling public or authenticated downloads, writing `qul.lock`, integrating schemas and checking for updates.

## In-Scope Outcomes

Machine-readable discovery & raw Markdown docs
- QUL serves `/llms.txt` and `/AGENTS.md` at the site root, describing the download-and-self-host model, linking all machine-readable catalog/manifest endpoints, starter kits, docs and the official agent skill, and steering app builders away from calling live `/api/v1` endpoints at runtime.
- Every published documentation page in `config/docs.yml` is readable as raw Markdown via `/docs/:key.md` and via `Accept: text/markdown` content negotiation on `/docs/:key`. Existing HTML page loads, Inertia visits and old XHR help-dialog fragments continue to behave unchanged.
- `app/views/docs/markdown/api.md` and `config/docs.yml` are updated to document the download-first agent workflow, catalog/manifest endpoints and CLI authentication alongside the existing API status notice.

Edge-cached catalog, resource, kit & guided setup JSON
- Public, read-only JSON endpoints expose the existing domain services without reading visitor sessions or setting cookies:
  - Full published catalog index (all 14 resource types, slugs, summaries, languages, script family, rendering, status, `superseded_by`, formats, `requires` / `pairs_with`, licence name, restricted flag, latest file version, updated date).
  - Per-resource detail JSON (files with versions, schema versions, byte sizes, SHA-256 digests and download URLs; `works_with` groups; licence details; parsed format schemas and sample code; guide URL; resource changelog entries).
  - Curated starter kits JSON (from `config/kits.yml`, resolved to published resources) and guided setup vocabulary/mapping JSON (goals, platforms and preferred formats, features, scripts, languages and needs).
- Responses carry `Cache-Control` headers with `s-maxage` and `ETag` (keyed on catalog/resource freshness) so Cloudflare caches them at the edge, and omit private or unpublished data. Restricted resources remain visible in metadata with `restricted: true` and no public download URL.

Per-file versioning, SHA-256 integrity & download manifest
- `DownloadableFile` records content integrity and versioning in the CMS database: SHA-256 digest, monotonic `file_version`, `schema_version` (default `1`) and content-updated timestamp.
- Re-exporting a resource through `Exporter::DownloadableResources` computes the file's SHA-256 digest and increments `file_version` only when the bytes differ from the previous export (mirroring `ExportedAssetVersioning`).
- An idempotent backfill task populates initial `sha256` and `file_version` for existing published `DownloadableFile` rows without re-exporting content or touching the Quran content database.
- `ChangeLog` supports optional structured release metadata (`to_version` and `breaking` boolean) so agents can distinguish safe content fixes from breaking schema changes.
- A compact, edge-cacheable download manifest endpoint returns the current `status`, `superseded_by`, per-format file versions/digests/URLs and recent changelog summaries for all published resources (and supports filtering to a requested list of slugs), enabling single-request update diffs against a local `qul.lock`.

Dual-mode download & CLI authentication path (works with `QUL_DOWNLOAD_MODE` on or off)
- CMS-database tables store user-owned CLI tokens (hashed digest, name/label, scopes, last-used timestamp, expiry/revocation) and short-lived single-use authorization codes (with PKCE challenge and expiry). No table is added to the Quran content database, `ApiClient` is untouched, and no background job is enqueued by any auth or token flow.
- A browser-based localhost-callback login flow allows a CLI running on a developer's machine to open QUL in the browser, authenticate through the existing Devise session, confirm CLI access on a dedicated authorization page, and receive a one-time code on `http://127.0.0.1:<port>/callback` (with `state` and PKCE `S256` verification) to exchange for a Bearer CLI token. A manual copy-code / `QUL_TOKEN` environment-variable fallback works for headless or remote environments.
- Signed-in users can view and revoke their active CLI tokens from their account settings page (`/profile/edit` when the `account` group is on, or a compatible account route).
- `Catalog::DownloadsController` handles both `QUL_DOWNLOAD_MODE=sign_in` and `QUL_DOWNLOAD_MODE=public` cleanly:
  - A valid `Authorization: Bearer <token>` authenticates the user in both modes, enforces `ResourcePage.download_allowed?` (restricted resources remain blocked for non-admins), records the download in `user_downloads` / `download_count`, and redirects to the file storage URL.
  - When `QUL_DOWNLOAD_MODE=public`, an unauthenticated request to a non-restricted published file succeeds and increments `anonymous_download_count`, setting no cookies.
  - When `QUL_DOWNLOAD_MODE=sign_in`, an unauthenticated browser navigation redirects to Devise sign-in as before, while a non-browser/CLI request (`Accept: application/json` or CLI client header) receives a structured JSON `401` response naming the auth login flow rather than an HTML redirect.
- Configurable request-throttling rules protect the token-exchange, auth and download endpoints (and an explicit Cloudflare edge rate-limit/cache recipe is documented as a human deploy step for `/api/v1/*`, `/api/catalog/*` and downloads) so `QUL_DOWNLOAD_MODE` can be flipped between `sign_in` and `public` safely at deploy time.

Official Agent Skill (`SKILL.md`), minimal `qul` CLI & site affordances
- QUL hosts an official `SKILL.md` (at a stable public URL referenced by `/llms.txt` and `/AGENTS.md`) that guides coding agents to:
  1. Inspect the developer's repository first to infer platform and preferred format (`json` for web, `sqlite` for iOS/Android/Flutter/RN, `csv`/`json` for data/ML) and check for an existing `qul.lock`.
  2. Ask only the missing `GuidedSetup` questions before recommending resources or a starter kit.
  3. Resolve transitive `requires` dependencies, avoid `superseded` resources in favour of `superseded_by`, and surface download sizes and licence/attribution requirements for user confirmation.
  4. Handle both download modes gracefully: use the minimal `qul` CLI (or `QUL_TOKEN`) when authentication is required or the CLI is present, and support direct download + SHA-256 verification when `QUL_DOWNLOAD_MODE=public`.
  5. Read each resource's structured schema JSON and raw `/docs/:key.md` tutorial before generating app ingestion code, and run safe vs. breaking update checks against `qul.lock`.
- A minimal, self-contained `qul` CLI lives in the repository (documented and testable locally) with narrow, deterministic commands: `qul auth login` (browser localhost callback + headless code fallback), `qul auth status`, `qul auth logout`, `qul search`, `qul add` (resolves `requires`, downloads, verifies SHA-256, extracts if requested, writes `qul.lock`), `qul check` (diffs `qul.lock` against the download manifest, separating safe content updates from breaking schema changes and `superseded_by` notices), and `qul update`.
- The `qul.lock` v1 schema is documented and validated by the CLI's test suite.
- On the redesigned `/start`, `/kits/:key` and `/resources/:type/:slug` pages, a compact "Use with an AI agent" affordance lets developers copy the skill/CLI setup prompt or command for that kit or resource.

## Explicit Non-Goals

- Building a live per-ayah REST API v2, `/quran/search`, verse-range query caps, or developer API keys for runtime app traffic.
- Building or hosting an MCP server (neither a query-time Quran MCP nor a discovery MCP in this sprint; a thin discovery MCP can wrap the edge JSON in a later follow-up if chat-only clients need it).
- Integrating or replying to community PR `#1091` (`kzroo/qul-mcp`).
- Merging or reusing the stale `public/llm.txt` PR (`#516`).
- Any schema change or migration to the Quran content database (`QulQuranRecord`) or changes to `ApiClient`.
- Server-side dynamic zip bundling of multiple resources.
- Authenticated CLI write commands beyond auth itself (resource requests or data contributions via CLI are future follow-ons that will reuse the CLI token/auth foundation built here).
- Enqueuing Sidekiq jobs or sending emails from any new endpoint or auth flow.
- Removing old views, changing existing `/api/v1` response shapes, or performing production deploys, DNS/Cloudflare rule changes, npm publishing or toggling `QUL_DOWNLOAD_MODE` in production (these are human steps).

## Dependencies on Earlier Sprints

- Sprints 001 and 002 are merged on `origin/main` (`e569c3ea`, including `#1033` and `#1164`). This sprint is cut as `sprint/003-agent-native-qul` from `origin/main`.
- Existing services (`Catalog::SearchQuery`, `Catalog::ResourcePage`, `Catalog::Derived`, `Catalog::FormatDoc`, `GuidedSetup`, `Kits`, `Content::DocPage`) and `DownloadMode` are live on `origin/main`.
- External / local: snapshot clones of both Postgres databases; Docker for building and running the production image locally; local disk storage for Active Storage download tests (no production storage credentials).
- Parallel work: the unmerged `origin/qiraat/*` stack touches `config/routes.rb` and `lib/exporter/`. Keep new routes grouped cleanly in one block and exporter changes localized to the file-attachment helper.
- Human-only steps at sprint end: configuring Cloudflare cache and rate-limit rules, deciding when to publish the CLI package externally (e.g. npm/GitHub Release), deciding whether and when to flip `QUL_DOWNLOAD_MODE` in production, and reviewing new CMS migrations before merge to `main`.

## Runtime Validation Plan

- **Dual-mode download matrix (real Rails on snapshot clones).** Run end-to-end checks with `QUL_DOWNLOAD_MODE=sign_in` AND again with `QUL_DOWNLOAD_MODE=public`:
  - `sign_in` mode: anonymous CLI request returns JSON `401` with auth guidance; anonymous browser request redirects to Devise sign-in; browser localhost-callback flow issues a CLI token; Bearer-authenticated CLI downloads the file, verifies SHA-256 and increments `user_downloads`; revoking the token immediately returns `401`.
  - `public` mode: anonymous download succeeds without cookies and increments `anonymous_download_count`; Bearer-authenticated CLI still succeeds and increments `user_downloads`; restricted resources return `403` for non-admin tokens and anonymous requests in both modes.
- **Full CLI + `qul.lock` lifecycle against local Rails.** Run `qul auth login`, `qul search`, `qul add` (for a starter kit with `requires` dependencies), `qul check` (0 changes), simulate a file re-export with modified bytes (version increments) and an unchanged re-export (version stays constant), re-run `qul check` (detects the update and changelog) and `qul update` (verifies SHA-256 and updates `qul.lock`).
- **Discovery & docs parity.** Verify `/llms.txt`, `/AGENTS.md`, `/skill/SKILL.md`, `/api/catalog/index.json`, `/api/catalog/kits.json`, `/api/catalog/setup.json`, `/api/catalog/manifest.json`, and `/docs/:key.md` (and `Accept: text/markdown`) for every key in `config/docs.yml`, confirming existing HTML docs pages and XHR help fragments are unchanged.
- **Data replay on fresh clones.** On scratch snapshot clones (`QUL_CMS_CONTENT_DB_NAME` / `QUL_QURAN_CONTENT_DB_NAME`): run CMS migrations, run the `DownloadableFile` versioning backfill, run it a second time, and verify 0 rows change on the second pass and rollback succeeds cleanly.
- **Production image & browser suite.** Build the production Docker image from the sprint branch, boot it on snapshot clones with Sidekiq disabled and no SMTP variables, verify the new JSON/Markdown/discovery routes and SSR pages with the "Use with an AI agent" UI affordances, and run Playwright specs at desktop and phone widths.
- **Failure scenario to prove:** The localhost callback port cannot be bound or the developer is on a headless/SSH machine where a local browser cannot reach `127.0.0.1`. Fallback: `qul auth login --manual` displays the authorization URL, accepts the one-time code pasted from the browser (or reads `QUL_TOKEN` from the environment), exchanges it with PKCE verification, and completes downloads identically.

## Integration Spikes

| Spike | Question It Answers | Pass Criteria | Fallback If Fails |
|-------|---------------------|---------------|-------------------|
| S1 Markdown docs & catalog JSON routing | Can `/docs/:key.md` and `Accept: text/markdown` serve raw markdown and `/api/catalog/*.json` serve edge-cacheable JSON without breaking `Content::DocsRequest`, old XHR help dialogs, or `PageGroups` switch-back? | Request specs pass with `content` and `catalog` page groups both on and off; old XHR `/docs/:key` returns the exact existing fragment; catalog JSON sets `s-maxage`, `ETag` and no cookies | Serve raw docs under `/api/catalog/docs/:key.md` while keeping `/docs/:key` routes untouched |
| S2 Localhost-callback CLI auth with Devise | Does browser sign-in through Devise (`user_return_to`) → consent screen → PKCE `127.0.0.1` callback → token exchange → Bearer download work cleanly alongside `config/initializers/hosts.rb` and zero Sidekiq jobs? | End-to-end test completes browser sign-in, issues a hashed token in the CMS DB, downloads a file under `QUL_DOWNLOAD_MODE=sign_in`, and rejects a revoked or replayed code | Use manual copy-paste device/auth code flow for v1 while keeping the same Bearer token model |
| S3 `DownloadableFile` SHA-256 backfill on snapshot | How does the backfill compute `sha256` and initial `file_version` when local snapshot clones lack remote S3/Wasabi blob bytes? | Backfill handles local blobs by hashing bytes and gracefully records metadata / skips unreachable remote blobs without failing, while production storage backfill is proven idempotent on local disk fixtures and documented as a human runbook step | Populate `file_version = 1` from existing blob `checksum` (MD5) and `created_at` during offline backfill, computing `sha256` on next export or online backfill run |

## Sprint Exit Criteria

- `/llms.txt`, `/AGENTS.md`, `/skill/SKILL.md` and `/docs/:key.md` (plus `Accept: text/markdown`) return `200` with clean text/markdown for every key in `config/docs.yml`, with existing HTML and XHR docs behaviour preserved. Evidence: request specs and `VALIDATION.md`.
- Edge-cached catalog, resource detail, kits, guided setup and download manifest JSON endpoints return valid, cookie-free responses with `Cache-Control` (`s-maxage`) and `ETag`, covering all 14 resource types and hiding unpublished or restricted download links. Evidence: request specs and serializer tests.
- `DownloadableFile` versioning increments `file_version` only when exported bytes change (SHA-256 diff) and leaves unchanged re-exports at the same version; the backfill replays idempotently on fresh clones. Evidence: unit specs and replay log in `VALIDATION.md`.
- CLI authentication (localhost callback + manual/env fallback, token revocation) and `Catalog::DownloadsController` work in both `QUL_DOWNLOAD_MODE=sign_in` and `QUL_DOWNLOAD_MODE=public`, with correct download counting and `403` enforcement on restricted resources. Evidence: request specs for both modes and end-to-end validation log.
- The minimal `qul` CLI passes its automated test suite (`auth`, `search`, `add`, `check`, `update`, SHA-256 verification, `qul.lock` read/write, safe vs. breaking/superseded diff reporting) against a real local Rails server. Evidence: CLI test output and `VALIDATION.md`.
- The "Use with an AI agent" UI affordance renders with SSR and passes Vitest + Playwright checks at desktop (1280px) and phone (390px) widths. Evidence: Vitest, Playwright and `VALIDATION.md`.
- Full quality gate (`bin/gate`, RuboCop, `typelizer:check`, `yarn typecheck`, ESLint/Prettier, Vitest, Vite SSR build, RSpec) and production image smoke check pass with zero errors. Evidence: gate output, CI checks on `sprint/003-agent-native-qul` and `VALIDATION.md`.
- `main` is unchanged, `GLOSSARY.md` / `DECISIONS.md` / `AGENTS.md` are updated at write-back, and the final handoff lists all human-only deploy steps (Cloudflare rules, production backfill, CLI publishing, `QUL_DOWNLOAD_MODE` decision). Evidence: `git log` and final handoff.

## Risks / Assumptions To Validate

- **Protected surfaces:** New CMS migrations (`downloadable_files` columns, CLI token and auth-code tables, `change_logs` optional version/breaking columns) and an idempotent backfill touch protected surfaces (`db/migrate/`, `db/schema.rb`, `lib/tasks/`). Every migration must be CMS-only and name its rollback.
- **Download mode & bandwidth:** `QUL_DOWNLOAD_MODE` may stay `sign_in` in production until IP/edge rate limiting and storage bandwidth budgets are confirmed. Both the CLI and `SKILL.md` must work cleanly in either mode without assuming public downloads.
- **Localhost callback vs. host restrictions:** `config/initializers/hosts.rb` accepts `localhost` (not `127.0.0.1`) for Rails itself, while RFC 8252 loopback callbacks for the CLI listener typically bind `127.0.0.1:<ephemeral-port>`. The redirect validator must explicitly permit loopback callback URIs (`http://127.0.0.1:<port>/callback` and `http://localhost:<port>/callback`) and reject all other origins to prevent open-redirect bugs.
- **Blob bytes unavailable locally:** Snapshot clones reference remote storage keys whose objects are not fetched locally. Spike S3 must ensure the backfill and download tests work cleanly on local disk blobs without needing production storage credentials.
- **CLI runtime & distribution:** Keeping the CLI dependency-light (standard Node.js built-ins matching `.node-version`) avoids bundler/toolchain overhead and makes both `npx` distribution and direct execution trivial, while keeping the repo's production Docker image free of dev-only dependencies.
- **Catalog fingerprint:** Any new column or table read by `Catalog::Derived` must be added to `Catalog::Derived.fingerprint`; catalog/manifest endpoints should keep query counts bounded.
- **Qiraat stack overlap:** Keep new routes in one dedicated block in `config/routes.rb` and keep exporter hooks isolated to `create_download_file` to minimize merge conflicts with `origin/qiraat/*`.

## Ralph Notes

- Work on branch `sprint/003-agent-native-qul`, cut from `origin/main` (`e569c3ea`). Never commit on or push to `main`.
- **Public repo safety:** Every commit, `PRD.md`, `spec.json`, `lessons.md` and `VALIDATION.md` is public. Never include production data, credentials, private URLs, or descriptions of weaknesses in the running site; state only the rules the code enforces.
- **Do not reuse `ApiClient`:** `app/models/api_client.rb` inherits `QulQuranRecord` (content DB, never migrated) and enqueues Sidekiq jobs. Build CLI tokens and auth codes as `ApplicationRecord` models in the CMS database with zero ActiveJob/Sidekiq calls.
- **No cache dependency for correctness:** Development and test use `Rails.cache = null_store`. Any in-app throttling or auth-code storage must use the CMS database or be explicitly verifiable without Redis/cache, while Cloudflare edge rate limiting is documented as a human deploy step.
- **Token security hygiene:** Store only a cryptographic digest (e.g. SHA-256) of CLI tokens and auth codes in the database (show the plaintext token once at exchange); require PKCE (`S256`) + `state` + strict loopback-only `redirect_uri` validation; short TTL (e.g. 5 minutes) and single-use consumption on auth codes.
- **Dual download-mode testing:** Every request spec touching downloads or CLI auth must cover both `download_mode: 'sign_in'` and `download_mode: 'public'`, plus restricted resources (`403` for non-admins) and revoked tokens (`401`).
- **Keep old surfaces intact:** Old ERB views, `/api/v1/*`, `ResourcesController`, and XHR `/docs/:key` help dialogs stay untouched and working regardless of `QUL_PAGE_GROUPS`.
- **Worktree & Docker gate reminder (from sprint 002 lessons):** A fresh worktree needs its own `yarn install`, `RAILS_ENV=test vite build`, `vite build --ssr` and `app/assets/builds` before request specs pass; never commit a symlinked `node_modules`.
- **Human-only steps for final handoff:** Review CMS migrations; run the production `DownloadableFile` SHA-256 backfill after deploy; apply Cloudflare cache (`s-maxage`) and rate-limit rules for `/api/catalog/*`, `/api/v1/*` and downloads; publish the `qul` CLI package if distributing via npm; decide when (or whether) to flip `QUL_DOWNLOAD_MODE=public`.
