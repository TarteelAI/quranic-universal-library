# Decision log

Decisions that are hard to reverse, newest sprint last. Each entry gives the decision, why it
was made and what it costs. Terms are in [`GLOSSARY.md`](GLOSSARY.md); how the code follows
them is in [`AGENTS.md`](AGENTS.md).

## Sprint 001: Inertia foundation and catalog

### New pages are Inertia inside this Rails app

- **Decision:** the new site is Inertia + React 19 + TypeScript + Vite inside this Rails app,
  beside the existing pages. There is no separate front-end app.
- **Why:** one deployable, one auth and session, and the old pages keep working unchanged.
- **Cost:** two front-end pipelines (Sprockets, esbuild and Tailwind 3 for the old pages; Vite
  and Tailwind 4 for the new ones) live in one repo until the old pages go.

### Work lands on `qul-next`, never on `main`

- **Decision:** sprint branches are cut from `qul-next`, which is cut from `main`. Nothing is
  committed on `main`, and merging to `main` stays with a human.
- **Why:** every push to `main` deploys.
- **Cost:** `qul-next` has to be kept merged with `main` while it lives.

### Plans live in this repo, sensitive context does not

- **Decision:** sprint files, the rule doc and the code live in this public repo. Connection
  details, data-safety background and anything from private tables stay in private notes
  outside it.
- **Why:** one repo and one loop, with the plan next to the code it describes.
- **Cost:** every committed plan, handoff and lesson is public, so it describes rules and
  behaviour, not data or weaknesses.

### Server-side rendering is on, with client rendering as the fallback

- **Decision:** new pages are rendered on the server (a spike proved it); when the SSR process
  fails or is slow, the page renders in the browser.
- **Why:** search engines and first paint get real HTML, and an SSR failure never takes a page
  down.
- **Cost:** a Node process beside Passenger in production, and every page must render without
  browser globals (SSR render tests guard it).

### Shapes are defined once in Alba serializers

- **Decision:** Alba serializers define the prop shapes; Typelizer generates the TypeScript types
  and route helpers, which are committed; `bin/rails typelizer:check` fails on stale output.
  Query objects and serializers know nothing about controllers or Inertia, so the public API
  can reuse them.
- **Why:** no hand-mirrored types between Ruby and TypeScript.
- **Cost:** generated files appear in diffs, and some serializers need the database to
  regenerate.

### Fewer, deeper stories

- **Decision:** the sprint is planned as fewer stories that each deliver a working slice.
- **Why:** less handoff overhead and fewer half-built surfaces.
- **Cost:** each story is larger to review.

### The page group setting is a deploy-time variable

- **Decision:** `QUL_PAGE_GROUPS` is an environment variable read by routing constraints, not a
  database flag or a per-user preview switch.
- **Why:** no new dependency, no request-time lookup, and switching back is a config change.
- **Cost:** a switch needs a restart, and there is no staff-only preview in production.

### Home, the catalog, the content and the account pages are no longer page groups

- **Decision:** `home`, `catalog`, `content` and `account` are always served by the new pages.
  Their routes have no page group constraint, `PageGroups` no longer knows them, and the old ERB
  views, controllers and presenters they replaced are deleted. `apps`, `start` and `requests` stay
  switchable. The old pages' help dialogs still fetch `/docs/:key` from the old docs action
  (`Content::DocsRequest`), and the old `/change_logs` URLs redirect to the changelog.
- **Why:** production has run these groups since their launch, and keeping two copies of every
  page doubled the work of each change and the routes, props and specs that switched between them.
- **Cost:** going back to an old page means a git revert and a deploy, not a setting.

### Catalog search runs in Ruby over the loaded catalog

- **Decision:** catalog search is a query object that loads the published catalog once and
  normalizes, filters, counts facets and sorts in Ruby.
- **Why:** no Postgres extension is enabled, the searched text spans two databases, and facet
  counts become tallies.
- **Cost:** it loads every published resource per request, so it moves into SQL behind the same
  interface if the catalog grows into the thousands.

### There is no `recommended` flag

- **Decision:** the catalog has no `recommended` field. The computed flag (the one layout of a
  script family whose mushaf is the default, and its font), its `recommended` meta data override,
  the Recommended badge and the Recommended group of the type pages are removed.
  It replaces the sprint 001 decision "`recommended` is a flag, not a status".
- **Why:** the rule marked no resource in practice, so the flag, its override and
  its UI were code with no effect; kits already name the resources to start with, by hand.
- **Cost:** if editors want to mark picks, a flag comes back with its own rule, override and UI.

### The catalog fields are computed when read, not stored

- **Decision:** the display name, script family, rendering, lifecycle status and replacement, the
  requires-link from a layout or glyph script to its font, and the summary
  of a resource without one are computed from the catalog on each request (`Catalog::Derived`,
  rules in `Catalog::Inference` and `Catalog::DisplayNames`). No column holds them, and the new
  pages add no column to `downloadable_resources` or `downloadable_related_resources`. The stored
  values are the slug, because a URL must not change, and an editor's `short_summary`, both in
  columns that already existed.
- **Why:** the values are copies of facts the data already has (content meta keys, the mushaf,
  the resource name). A stored copy needs a migration and a backfill at cutover, and it goes stale
  for every resource added later. Computed values need neither, and a new resource is right at
  once. This replaces the stored columns, the review column and the drafting backfills.
- **Cost:** computing them loads the whole catalog (a few hundred rows, a fixed number of
  queries); each process keeps the result until a row it reads changes (below). A display name
  can change when an editor adds a resource with the same name; slugs do not. There is no record
  of who checked a computed value.

### An editor corrects a catalog field with a meta data key

- **Decision:** a key in the resource's `meta_data` (the JSON editor of the CMS form) overrides
  the computed value: `display-name`, `script-family` (`madani`, `indopak`, `other`), `rendering`
  (`unicode_font`, `glyph_page`, `image`, `svg`), `status` (`stable`, `beta`, `legacy`,
  `superseded`) and `superseded-by` (the slug or id of the replacement). Sprint 004 adds `group`,
  `version-label`, `reciter`, `style` and `riwayah`. An invalid value is
  ignored and the computed value shows.
- **Why:** editors already edit `meta_data`, so corrections need no developer, no new column and
  no CMS form change.
- **Cost:** the keys are free text: a typing error is ignored without a message. The review
  report lists the keys.

### Anonymous downloads are a plain counter

- **Decision:** an anonymous download adds 1 to a separate counter column on the file with an
  atomic update. No cookie, no visitor id, and the request's address is never used.
- **Why:** nothing about a visitor is stored, there is no table to purge, and it matches
  signed-in counting, which is not deduplicated either. The column is separate so the
  signed-in recount cannot erase it.
- **Cost:** repeated requests and scripts count every time.

### The apps directory is a file in this repo

- **Decision:** the apps directory data is `config/apps.yml` with icons, behind a serializer;
  submissions come through a GitHub issue form.
- **Why:** a small, slow-changing list with a public review trail and no schema.
- **Cost:** featuring an app needs a commit and a deploy.
- **Superseded** by the Sprint 002 decision "The apps directory moves into the CMS database".

### The branch has its own database-free CI

- **Decision:** `.github/workflows/frontend.yml` runs typecheck, lint, format, Vitest and both
  Vite builds on `qul-next`, `sprint/**` and `stack/**`. Request specs and browser tests stay
  local.
- **Why:** CI has no database and the specs need the snapshot clones.
- **Cost:** RSpec and Playwright depend on contributors running `bin/gate` and
  `yarn test:browser` before pushing.

## Sprint 002: Content pages and guided setup

### The apps directory moves into the CMS database

- **Decision:** apps are rows in the CMS database, submitted through a form on `/apps` by
  signed-in users and published by an editor. This replaces the sprint 001 decision "The apps
  directory is a file in this repo"; `config/apps.yml` becomes the one-time import source.
- **Why:** editors can approve, edit and feature apps without a commit and a deploy, and
  submitters do not need a GitHub account.
- **Cost:** a new table and CMS screen, an icon upload to storage, and no public review trail.

### Public writes need sign-in and have a daily limit counted in the database

- **Decision:** app submissions, requests and votes need a signed-in user. A user can send at
  most 5 requests and 3 app submissions a day, counted from the user's own rows. A vote is one
  row per user and request.
- **Why:** development and test use a cache that stores nothing, so a cache-based limit could
  not be proven locally; a row count is a model rule with request specs.
- **Cost:** no limit by address, and one count query per submission.

### Kits are a file in this repo, and the bundle lives in the browser

- **Decision:** kits are a curated file read through one class; the bundle is a list kept in
  the visitor's browser, and it downloads file by file through the existing download route. No
  zip is built.
- **Why:** kits are few and change with the catalog review, and a browser list needs no
  account, no table and no change to the download rules or counts.
- **Cost:** a kit change needs a commit and a deploy, a bundle does not follow the visitor to
  another device, and a bundle of many files is many downloads.

### Three more page groups

- **Decision:** `content` (docs, FAQ, credits, the tools overview, the changelog), `start` (the
  guided setup and kits) and `requests` join `home`, `catalog` and `apps`.
- **Why:** content pages can go live before the write paths are agreed.
- **Cost:** every group needs specs for both states, and links between groups must work with
  any combination.

## After sprint 002

### An app has a type, and store and source links

- **Decision:** an app is an App, Library, Tool or Data or API (`project_type`). Only an app has
  platforms (iOS, Android, Web, Desktop) and App Store and Google Play links; any type can have a
  source code link beside its main link. A submission asks for a short description. Library,
  tool and dataset are no longer platforms.
- **Why:** the directory serves people looking for an app and developers looking for code or
  data, and `platforms` mixed the two. Adapted from PR #1051, without its API, AI model and Other
  types (no app has them; Data or API covers the first two), its owner name and type (the store
  page or repo names the maker), its free-text resources field (`uses` is structured) and a
  website link separate from `url`.
- **Cost:** three more link columns and a type to keep right in the CMS; a new type needs a
  constant and its label.

### Featuring an app means giving it a position, which only super admins set

- **Decision:** one nullable integer, `position`, replaces the `featured` flag. An app with a
  position is featured: the directory and the home page's apps band (its first eight) list the
  featured apps first, lowest position first, then the others by id. Only a super admin
  (`User#super_admin?`, the existing `super_admin` role) can set or clear it in `/cms/apps`; other
  admins see it and edit the rest of an app. An app made in the CMS or submitted has none;
  `apps:import` takes the featured entries' positions from `config/apps.yml`. The migration gives the apps
  featured before it positions in their order then (by id), clears the others and drops
  `featured`.
- **Why:** the team asked to set the order without a deploy, and only super admins may. The flag
  did nothing but order the list, so two fields for one order would have to be kept in step.
- **Cost:** only super admins can feature an app now. Positions are not renumbered: two apps with
  one position fall back to id order, and the apps that are not featured cannot be ordered.

### A request says where its resource comes from

- **Decision:** beyond the title and description, a resource request asks for what its type needs
  (`ResourceRequest::DETAILS`): a translation, tafsir or surah info needs its author and may name
  the book, publisher and publishing year; Other may name an author and a book; a font needs a
  source file or a link to one; the other types (recitations, layouts, scripts, data sets) ask for
  neither. Every type may add licence details, up to 5 source files (PDF, Word, text, TTF, OTF,
  WOFF, WOFF2, each up to 10 MB, typed by their bytes; the name only tells a .doc from other OLE
  files, a .docx package from other zips, and marks UTF-8 text) and an http or https source link. The
  dialog shows the type's fields once a type is chosen, with the book details and the source
  folded. The minimums apply to new requests only, so editors can still change older ones. Source
  files are on the private default storage service, for editors in the CMS; the public list shows
  none of these fields. They are new columns on `resource_requests` (and Active Storage
  attachments), added by a new migration rather than by changing the unreleased one, because
  staging already ran it.
- **Why:** editors otherwise ask the requester again for the author, the book, the licence and
  the file. An author is how a written work is identified; for a font, the file is the resource.
  Requiring a file for other types would turn away people who only know what they need.
- **Cost:** a longer form; uploads to store and, for spam, to remove; a file a requester sends may
  not be theirs to share, which editors check against the licence before adding it.

### Card previews are cached at the edge, keyed by a version in their URL

- **Decision:** the preview URL a resource card fetches carries `v`, a short digest of the build
  (`GIT_SHA`, else the frontend digest) and of the `updated_at` of the resource and of its content
  row (`Previews::Card.version`). With `v` the answer is public: `max-age` an hour,
  `s-maxage` and `stale-while-revalidate` a day, so Cloudflare keeps it once a Cache Rule makes
  the path eligible. It writes no cookie and reads nothing of the visitor (no session, XSRF
  cookie or Warden). A URL without `v`, a restricted resource and a 404 stay private, as before.
- **Why:** previews are the most numerous catalog requests (up to 24 a page) and the same for
  every visitor. With the version in the URL, an editor's change to the resource or its content
  row, and a deploy, show on the next page load without purging anything.
- **Cost:** what the version leaves out, the other content rows a preview reads (words, ayah
  texts, audio files), and code changes on a server that sets no `GIT_SHA` and changes no
  frontend file, can show stale for up to a day at the edge plus an hour in a browser. A build
  or an edit to a resource makes every page name new preview URLs, so their first visits all
  reach Rails. A preview already at the edge stays there for its day after its resource is
  restricted or unpublished, under a URL no page names any more.

### The computed catalog fields are kept per process, keyed on a fingerprint of their rows

- **Decision:** `Catalog::Derived` reads a fingerprint of the rows it computes from on each
  request and reuses the values this process last computed when it is the same; otherwise it
  computes them again. The values stay computed and no column holds them. The fingerprint is one
  query per database: per table, the row count and the sum of `xmin` (the transaction that wrote
  each row version), and for files a digest of the published (resource, file type) pairs. Inside
  a transaction that has written, it computes fresh and keeps nothing. It is held in process
  memory, not `Rails.cache`, so it works the same with `null_store` in test and development, and
  the resource rows themselves are still loaded per request, only where search or links need them.
- **Why:** computing the fields took about 53 ms of each catalog, type, detail, home, bundle and
  spotlight request in the production image (half to nine tenths of its server time), and a
  home page view built them nine times. The fields change only when an editor changes a row.
  `xmin` changes with every insert, update or delete, including writes that skip `updated_at`
  (two of the tables have no `updated_at`); a download rewrites its file's counters, so files
  count only the columns the fields read.
- **Cost:** about 0.35 MB per app process, and each process computes once after each catalog
  change. The fingerprint costs about 2.5 ms a request locally (most of it the content
  database's scan of `resource_contents`) and grows with those tables. It is never stale while
  the tables it lists are the ones the fields read: a new fact read from another table must add
  that table to `Derived.fingerprint`. It can repeat after `xmin` wraps around (about four
  billion transactions) only if a change leaves both the count and the sum of a table as they were.

## Storage

### Object storage stays on its current provider (2026-11-19)

- **Decision:** object storage stays on the current S3-compatible provider; a move to
  Cloudflare R2 was prepared and set aside. The storage code from #1072, #1073 and #1075 stays,
  because settings drive it and it works there unchanged: the three Active Storage services
  keep their names (`qul_exports`, `database_backups`, `amazon_s3`) and read the
  `QUL_STORAGE_*` settings, public links (`qul_exports`) start at `QUL_STORAGE_PUBLIC_HOST`
  (`R2Service`), private files get signed links that last a day, and
  `bin/rails storage:verify` and `bin/rails storage:fix_sizes` check and correct blob rows.
- **Why:** the team chose on 2026-11-19 not to move storage. The kept code reads its
  provider from settings, so it works on the current one as it is.
- **Cost:** `R2Service` and `service: R2` keep a name that no longer says where files are, and
  neither does `amazon_s3`, which points at the storage endpoint, not AWS.

## Sprint 003: Agent-native QUL

### Agent-native QUL is download-first; no live ayah API v2 or MCP in v1

- **Decision:** QUL's agent-native surface is built around discovery (`/llms.txt`, raw
  `/docs/:key.md`, edge-cached `/api/catalog/*.json` and `/api/catalog/manifest.json`),
  versioned dataset downloads to self-host, an official `/skill/SKILL.md`, and a minimal `qul`
  CLI with `qul.lock`. No live per-ayah REST API v2 and no MCP server ship in this sprint;
  `/api/v1/*` remains unchanged and unpromoted for third-party app backends.
- **Why:** Third-party apps querying live per-ayah endpoints would send production app traffic to
  QUL's origin. Download-and-self-host fits QUL's existing catalog, formats, docs and storage model
  while letting coding agents discover, verify and update datasets end to end.
- **Cost:** Chat-only clients that require an MCP server wait for a thin follow-up wrapper over the
  edge JSON, and apps needing live server-side ayah search must still index downloaded datasets
  themselves.

### CLI tokens and PKCE auth codes live in the CMS database, separate from `ApiClient`

- **Decision:** CLI authentication uses new CMS-database (`ApplicationRecord`) tables
  (`cli_tokens` with non-null `expires_at` and constant `['read']` scope, plus single-use
  `cli_authorization_codes`) storing SHA-256 digests, PKCE `S256` challenges, strict loopback-only
  `redirect_uri` validation (`http://127.0.0.1:<port>/callback` and
  `http://localhost:<port>/callback`), an always-on Inertia `/cli/authorize` consent page, a
  `--manual` / `QUL_TOKEN` fallback, and Bearer authentication on `Catalog::DownloadsController`
  that works in both `QUL_DOWNLOAD_MODE=sign_in` and `QUL_DOWNLOAD_MODE=public`. Throttling uses a
  DB-backed per-user active token cap (`ACTIVE_LIMIT = 20`) plus Rails 8 `rate_limit` (Memcached
  via `Rails.cache` in production, `MemoryStore` in dev/test) paired with Cloudflare edge rules;
  zero ActiveJob/Sidekiq jobs are enqueued and `ApiClient` (`QulQuranRecord`) is untouched.
- **Why:** `ApiClient` lives in the Quran content database (never migrated) and enqueues Sidekiq
  jobs; dev and test use `Rails.cache = null_store`, so `rate_limit` with Memcached in production
  and `MemoryStore` in dev/test keeps `429` locally provable without Redis or new gems. Building
  the auth path regardless of `QUL_DOWNLOAD_MODE` lets QUL toggle public downloads at deploy time
  and lays the foundation for future authenticated CLI actions.
- **Cost:** Two token models exist until legacy `ApiClient` is retired, and token revocation in the
  browser lives on `/profile/edit` (`account` group) while `DELETE /api/cli/token` covers
  revocation regardless of page groups.

### Active Storage blobs are the file version and integrity primitive

- **Decision:** Downloadable file versioning and integrity reuse each file's attached
  `ActiveStorage::Blob` (`checksum` decoded to hex MD5, `byte_size`, and `created_at` as
  `updated_at`) with no custom SHA-256 column, integer `file_version`, backfill task, or exporter
  changes. `/api/catalog/manifest.json` serves one full edge-cacheable manifest (no `?slugs=`
  cache-key fragmentation), while `Catalog::DownloadsController` emits live `X-QUL-File-MD5`,
  `X-QUL-File-Byte-Size` and `X-QUL-File-Updated-At` headers on `302` redirects so the CLI
  reconciles a cached manifest against a freshly refreshed file without false mismatches. `qul
  check` surfaces `ChangeLog` entries newer than the lockfile's `updated_at` rather than adding
  structured version/breaking columns in v1.
- **Why:** Every exporter run (`QulExportedFileKeyGenerator`) and ActiveAdmin direct upload
  already attaches a fresh blob with a Rails-computed MD5 checksum, byte size and timestamp (and
  `Catalog::ResourcePage` already exposes `md5`). Reusing the blob covers both export and admin
  upload paths immediately with zero backfill, zero migrations to existing tables, zero
  `lib/exporter/` merge conflicts with `origin/qiraat/*`, and avoids non-deterministic SQLite
  export churn. MD5 catches truncated or corrupted transfers; SHA-256 served from the same origin
  would not add tamper-proofing.
- **Cost:** A manual admin refresh with no underlying content change still produces a new blob MD5
  (rare because refreshes are manual per resource, and `qul check` shows no newer changelog), and
  there is no integer version number or machine-readable `breaking` flag until a later sprint
  needs one.

### The `qul` CLI is a standalone zero-dependency Node 24 ESM package in `cli/`

- **Decision:** The minimal `qul` CLI lives in `cli/` as a self-contained zero-dependency Node 24
  ESM package (`@tarteel-ai/qul` in `cli/package.json`, tested with `node --test`), using a pure-JS
  `node:zlib` ZIP extractor (`cli/src/zip.mjs`) and excluded from the Rails production image via
  `.dockerignore`.
- **Why:** Keeps the CLI independent of the monolith's root `package.json` and Yarn 1 resolutions,
  keeps the Rails Docker image clean, and avoids buffering all uncompressed ZIP entries in memory
  at once while still validating every entry path and cap before writing any file.
- **Cost:** Pure-JS extraction supports standard Store/Deflate ZIP archives (with zip-slip, EOCD
  and ZIP64 checks; `.bz2` archives unpack with `bunzip2`) and lives outside `app/frontend`'s
  TypeScript toolchain.

## Sprint 004: Catalog cards, search recall and word timing

### The versions of one thing share a card, and only the data says what belongs together

- **Decision:** the catalog and the type pages show cards, not rows (`Catalog::Cards`). Recitations
  group by their reciter link, translations and transliterations by language, tafsirs by work, Quran
  text by its text type and the record types by kind (`Catalog::Grouping`). A key comes from a
  link, a content meta key or an editor's `group` override, never from a resource's name or the
  length of its audio. A resource with no key, and an older version, keeps its own
  card. Pages are counted in cards; totals and facet counts stay per resource.
- **Why:** a name pattern puts two different things on one card without anybody seeing it, and a card
  that is not grouped is only less tidy.
- **Cost:** recitations without a reciter link and tafsirs without a work stay on cards of their own
  until an editor fills them in (next entry).

### A recitation is listed gapless, and its ayah by ayah clips go with it

- **Decision:** a recording that is published both as surah files and as ayah files is one entry of the catalog,
  the gapless one (`Derived::Values#clips_of`, `SearchQuery#merge_clips`). It is found by the names of its clips,
  counts their downloads, and links them near the end of its page. The clips keep their own page, downloads,
  API entry and CLI slug. The two belong together where `gapless_recitation_id` links them, or where the
  reciter has exactly one gapless recording in that style and the riwayat do not differ
  (`Catalog::Recitations`). A recording with no published gapless version keeps its entry, with a note.
- **Why:** how the files are cut is not a choice a listener makes, and two entries of one recording read as two.
  The gapless recordings have the current timings.
- **Cost:** counts on the home and catalog pages are of recordings, so they are lower than the number of
  published resources in the public API. Ayah files of another recording by the same reciter in the same style
  would be listed with the wrong one until an editor links them.

### Missing reciters, styles, riwayat and tafsir works are filled in through a reviewed manifest

- **Decision:** `bin/rails catalog:backfill_manifest` lists every missing value in a CSV under `tmp/`,
  with a proposal only where the data holds one (the linked other packaging, a reciter of exactly
  that name, an export tag that tafsirs in several languages share). An editor marks rows as approved
  and `bin/rails catalog:apply_manifest` stores those as `meta_data` overrides on the CMS row. Rows
  are keyed on type and slug, a value that is set or that the content row links is never replaced, and
  a second run changes 0 rows. The task is a dry run until it is given `apply`, and prints each change as
  a JSON line with the value before, so a run can be undone. A name that several rows have is refused
  by the task and ignored as an override, never resolved to one of them.
- **Why:** the content database is never changed by the new pages, and a wrong riwayah is worse than
  a blank one. A recording with no riwayah is listed blank, never as Hafs.
- **Cost:** the value lives beside the content row's own empty link, not in it. An editor who later
  sets the link must also clear the override to have the link show.

### The timing level comes from one sample ayah, and segments are not in the fingerprint

- **Decision:** a recitation has letter and word, word, ayah or no timing by the segment rows of ayah 1:2
  (`Catalog::Recitations`, one grouped query). `audio_segments` is not in `Derived.fingerprint`.
- **Why:** the table holds a row per ayah of every recitation, so counting it on each request would
  cost more than the page. The sample is enough to name the level, and its index makes it cheap.
- **Cost:** new segments change the level on cards only when another catalog row changes or, at the
  latest, an hour later (`Derived::MAX_AGE`), when a process computes the fields anew; until then two
  processes can name different levels. A recitation timed only in part is named by its sample ayah. The player reads the
  surah's own rows, so what it lights is always current.

### Search folds spellings in a key of its own, and a clear phrase becomes a filter

- **Decision:** `Catalog::SearchKey` folds articles, doubled letters and the usual spellings of Arabic
  names (oo/u, ee/i) for matching only; `Catalog::TextKey`, which slugs and display names use, is
  unchanged. The searched text and its folded form are kept with the computed fields, per process.
  `Catalog::SearchPhrases` reads a few phrases about timing, units and lines as filters and shows
  each as a chip. A phrase whose filter leaves no result is searched as text.
- **Why:** visitors type names in many spellings. Only facts that every resource of a type has can be
  phrases: a style or riwayah is blank on many recitations, so a filter would hide the ones that
  name it in their title.
- **Cost:** the folded text adds to the memory of each process. Folding can match a little
  too much; results are ordered by downloads, not by how closely they match.

### One rule lights the word being recited, in every player

- **Decision:** `lib/highlight.ts` is a pure function of the timings and the playback time, and the
  card, detail, home and ayah players all use it. A word stays lit until the next one starts, lets go
  1.5 seconds into a silence of 3 seconds or more, and where words overlap the latest wins. All of
  them play through `lib/player.ts`, which lets one sound at a time and loads nothing before play.
- **Why:** word timings leave short gaps, so a highlight that follows them exactly flickers.
- **Cost:** an ayah also stays lit in the pause after it, which the detail player did not do before.

### Letters are a layer of their own, drawn as shapes

- **Decision:** a recording with letter timings lights its letters or its words, as the listener chooses, never
  both. `lib/letters.ts` matches the timed letters to the text on screen in order, and `lib/letter-shapes.ts` draws
  the word being recited as an SVG shape for each letter, with HarfBuzz (`harfbuzzjs`) in the browser. Both load on
  the first play. `Audio::LetterTimings` says which letter timings may be served: not those on licence hold, nor
  those of a surah that does not match its audio. Previews carry them packed (`LetterTimings.pack`).
- **Why:** no CSS colours part of a joined word safely in every browser: a span for each letter breaks Safari's
  word spacing, and the Custom Highlight API cuts off ink in Chrome. Shaping in the browser keeps the shapes out
  of the cached previews. The two layers are timed apart and can disagree.
- **Cost:** the first play with letters loads about 180 KB of WebAssembly and the font again as TrueType; until they are
  in, or when they fail, the words light. Shapes of a few words the font draws as one glyph differ a little in width from the text.

### No Hafs text beside another riwayah

- **Decision:** a recitation preview and the ayah page's player show the words only when the riwayah is
  Hafs, or is blank and the section is not the non-Hafs one (`Previews::RecordingRiwayah`). Otherwise
  they play without words and say why. Hafs is the riwayah with the slug `hafs` (`HafsRiwayah`).
- **Why:** the sample text is Hafs, and other riwayat read some words differently.
- **Cost:** a recording in another riwayah that nobody has marked as such still shows the text.
