# Glossary

Terms used in the code, the specs and `AGENTS.md` for the new (Inertia) pages.

- **Page group**: a set of URLs that the new Inertia pages serve together and that can be switched
  on and off. The groups are `apps`, `start` (the guided setup and kits) and `requests` (resource
  requests) (`PageGroups` in `app/services/page_groups.rb`); they are new and have no old page.
  Home (`/`), the catalog (`/resources` and below), the content pages (docs, FAQ, credits, the
  tools overview, the changelog) and the account pages (profile and settings) were page groups too; they are now
  always the new pages and their old views are gone (DECISIONS.md).
- **Page group setting**: one deploy-time setting, `QUL_PAGE_GROUPS`, that lists the page groups
  served by the new pages. When a group is not listed, its URLs are served by the old views, which
  stay in the code, or are 404s for a group with no old page.
- **Computed field**: a catalog field that no column holds: the display name, script family,
  rendering, status, replacement, the requires-link and the summary of a resource without one.
  It is computed from the catalog when a page is read (`Catalog::Derived`).
- **Override**: a key in a resource's `meta_data` that an editor sets to replace a computed field
  (`Catalog::Overrides`: `display-name`, `script-family`, `rendering`, `status`, `superseded-by`,
  `group`, `version-label`, `reciter`, `style`, `riwayah`).
- **Card**: what the catalog pages list: a resource, or the versions of one thing (`Catalog::Cards`).
- **Group**: what the versions on a card share: a reciter, a language, a tafsir, a Quran text or a
  kind of data (`Catalog::Grouping`).
- **Version**: a resource on a card with others, chosen with a **pill**.
- **Overview**: `/resources` with nothing searched: a few cards of each tab (`Catalog::Overview`).
- **Timing level**: how fine a recitation's timings are: `letter` (letter and word), `word`, `ayah` or `none`
  (`Catalog::Recitations`).
- **Gapless**: a recitation in one file for each surah. **Clips**: the same recording in one file for each
  ayah, which the catalog lists with the gapless one (`catalog_clips_of`).
- **Licence hold**: letter timings that are not shown, counted or exported until the terms of their source
  are confirmed (`Audio::LetterTimings::LICENCE_HOLD`).
- **Phrase**: words of a search that name a filter, such as "word timing" (`Catalog::SearchPhrases`).
- **Backfill manifest**: a generated CSV of the reciters, styles, riwayat and tafsir works no row
  records, which editors review and approve (`Catalog::BackfillManifest`). It is not committed.
- **Review report**: a generated file that lists the known data errors, for the data team. It is
  generated on demand (`bin/rails catalog:review_report`) and is not committed.
- **Download mode**: one setting, `QUL_DOWNLOAD_MODE`, with two values. `sign_in`: Rails asks
  for sign-in, then sends the file. `public`: no account is needed.
- **Display name**: a name that is unique inside a resource type, computed from existing fields.
  The editor's `name` is never overwritten.
- **Script family**: `madani`, `indopak` or `other`. Named `script_family` because the unmerged
  qiraat work uses "script" for one riwayah in one encoding.
- **Content page**: a new page of the `content` group that shows content the old pages already
  had: a docs page, the docs index, FAQ, credits, the tools overview or the changelog.
- **Guided setup**: the `start` group's `/start`, a few questions (goal, platform, features,
  script, languages) kept in the query string, that end on a list of catalog results per need
  (`GuidedSetup`).
- **Kit**: a curated set of published resources for one use, listed in `config/kits.yml` and read
  through `Kits` (`/kits`, `/kits/:key`).
- **Bundle**: the visitor's list of resources to download, kept in the browser
  (`localStorage` key `qul-bundle`) and downloaded file by file. The server never stores it.
- **Request**: a signed-in user's request for a resource QUL does not have yet
  (`ResourceRequest`), listed on `/requests` and voted on, one vote per user. Editors set its
  status and can hide it.
- **Source details**: what a request says about where its resource comes from, asked by type
  (`ResourceRequest::DETAILS`): the author, book name, publisher and year of a written work, the
  licence, source files and a source link. For editors only.
- **Position**: an app's place among the featured apps of the directory. An app with a position is
  featured; one without is not. `bin/rails apps:import` copies the positions in `config/apps.yml`.
  An app created in the CMS or sent from `/apps` has none until a super admin sets one in the CMS.
- **App submission**: an `App` row a signed-in user sends from the form on `/apps`. It stays
  unpublished until an editor publishes it.
- **Gated form**: a form only a signed-in user can send (`GatedForm`). A visitor who is not
  signed in sees the whole form disabled, with a sign-in link that returns to the open form.
- **Catalog index**: the public, edge-cached JSON list of every published resource at
  `/api/catalog/index.json` (shape defined in `Catalog::PublicApi`).
- **Download manifest**: the public, edge-cached JSON of every published resource and its files at
  `/api/catalog/manifest.json`, keyed by resource slug (`Catalog::PublicApi`).
- **Lockfile (`qul.lock`)**: the deterministic JSON file the `qul` CLI writes in a developer's
  project (schema validated in `cli/src/lock.mjs`). `qul install` restores the listed files,
  `qul check` compares the lock with QUL and `qul update` moves it forward.
- **CLI token**: a user's expiring, revocable Bearer token for the `qul` CLI or a script
  (`CliToken`, CMS database, stored as a SHA-256 digest), issued by `/cli/authorize` (localhost
  callback or `--manual`) and revoked by `qul auth logout` or on `/profile/edit`.
- **Agent skill (`SKILL.md`)**: the instructions QUL publishes for coding agents at
  `/skill/SKILL.md` (source `config/agent/SKILL.md`): look at the project, choose resources from
  the catalog JSON, download them with the `qul` CLI (signed in or not, by download mode), keep
  `qul.lock` and check for updates.
