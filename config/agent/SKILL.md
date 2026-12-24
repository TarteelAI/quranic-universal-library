---
name: qul
description: Add Quranic data from the Quranic Universal Library (QUL) to a project - Quran text and scripts, translations, tafsirs, recitations with word timing, mushaf layouts, fonts, morphology, topics and metadata. Use when a developer wants Quran data in an app, asks for a QUL resource or starter kit, or has a qul.lock to install, check or update.
---

# Quranic Universal Library (QUL)

QUL (https://qul.tarteel.ai) publishes Quranic data as downloadable files. Apps download the
files once, verify them and ship or self-host them. Never make an app call QUL at runtime, and
never use `/api/v1`: it is not a public API for app backends.

Everything below works from the public catalog JSON and the `qul` CLI. Paths are relative to
https://qul.tarteel.ai, or to `QUL_BASE_URL` when it is set.

| What | Where |
| --- | --- |
| Every published resource | `GET /api/catalog/index.json` |
| One resource: files, MD5s, schemas, sample code, licence, changelog | `GET /api/catalog/resources/{type}/{slug}.json` |
| Every file and recent changelog, keyed by slug (cached 5m) | `GET /api/catalog/manifest.json` |
| Starter kits | `GET /api/catalog/kits.json` |
| Guided setup questions and answers | `GET /api/catalog/setup.json` |
| Docs and tutorials as Markdown | `GET /docs/{key}.md` (index: `/llms.txt`) |

## 1. Inspect the repository first

Before asking anything, read the project:

- **`qul.lock`** in the project root means QUL data is already integrated. Read it, skip the
  questions it answers, and prefer `qul install`, `qul check` and `qul update` over adding again.
- **Platform** from build files: web (`package.json` with a web framework) -> `json`; iOS
  (`Podfile`, `*.xcodeproj`), Android (`build.gradle`), Flutter (`pubspec.yaml`), React Native
  (`react-native`) -> `sqlite`; data/ML (`requirements.txt`, `pyproject.toml`, notebooks) -> `csv`
  or `json`. Follow the project when it already reads another format.
- **Where data lives**: an existing assets or data folder is the place for downloads (`--dir`).
- **Script and language**: existing Arabic fonts, locale files or UI strings hint at the Quran
  script (Madani, IndoPak) and the translation languages.

## 2. Ask only what is missing

`/api/catalog/setup.json` lists the guided setup questions (`steps`): `goals`, `platforms`,
`features`, `scripts` and `languages`. Each platform lists its preferred `formats`, each feature
the `needs` it brings, and each need the catalog `filters` (resource types) that answer it. Ask only
the questions the repository did not answer, in that order, offering the listed options. If a
starter kit in `/api/catalog/kits.json` matches the answers (each kit has `answers` in the same
shape), offer it first.

## 3. Choose resources

- Search with `qul search` (see Commands below), or read `/api/catalog/index.json`.
- Resolve `requires` transitively: a mushaf layout or a glyph script requires its font. `qul add`
  does this; when choosing by hand, add every required resource.
- Avoid `status: superseded`. Use `superseded_by` instead when it names a resource; if it is null,
  tell the developer and pick another resource.
- A resource with `restricted: true` cannot be downloaded through the CLI. Link its page at
  `/resources/{type}/{slug}` (or `page_url` from its resource detail JSON, not `index.json`) and do
  not offer a download.
- Before downloading, show the developer each resource with its total size (sum of the files'
  `byte_size` in the resource JSON) and its licence, and get their confirmation. Note any
  attribution the licence requires in the project (for example in its README or credits screen).

## 4. Download

Install `@tarteel-ai/qul` (`npm install -g @tarteel-ai/qul`) or run `npx @tarteel-ai/qul` (Node 24,
zero dependencies). Most QUL downloads are ZIP archives (including some named `.bz2`, which
`--extract` detects by file header); pass `--extract` with `qul add` (flags in **Commands** below)
to download each resource and its `requires` into `<dir>/<slug>/` (default `qul/`), verify every
MD5, unpack ZIPs beside the archive, and write `qul.lock`. Only true bzip2 files need `bunzip2`.
Because the archive stays beside the unpacked files so `qul install` and `qul check` can verify its
checksum, exclude the archive when bundling app assets (for example, reference unpacked files
explicitly in Flutter's `pubspec.yaml` rather than globbing a directory that contains archives).
Pass `--yes` on a terminal only after the developer confirmed in step 3.

Check account requirements with `qul auth status` (it reports the site's `download_mode` even when
signed out):

- **Sign-in required:** run `qul auth login` (browser) or `qul auth login --manual` (SSH/headless);
  set `QUL_TOKEN` in CI or sandboxes. Never print, log or commit a token. Revoke with `qul auth
  logout` or at `/profile/edit`.
- **Public:** downloads work without an account. Without the CLI, fetch `download_url` from the
  resource JSON, verify `md5` (or `byte_size` when `md5` is null), and write `qul.lock` (sorted
  slugs, fixed key order, 2-space indent, trailing newline).

### Committed or gitignored data

Ask the developer:

- **Committed:** commit downloaded files with `qul.lock`.
- **Gitignored:** gitignore the data folder and commit `qul.lock`; CI and checkouts run `qul
  install` (`--force` re-downloads all). If QUL has moved past the lock, run `qul check` then `qul
  update`.

### qul.lock v1

Written in the project root by the CLI; edit by hand only when downloading without the CLI.

```json
{
  "version": 1,
  "qul_base_url": "https://qul.tarteel.ai",
  "resources": {
    "saheeh-international": {
      "type": "translation",
      "format": "json",
      "file_type": "json",
      "file_id": 1234,
      "md5": "9e107d9d372bb6826bd81d3542a419d6",
      "byte_size": 2048000,
      "updated_at": "2026-11-02T08:15:00Z",
      "local_path": "qul/saheeh-international/saheeh-international.json",
      "extracted": false,
      "licence": "CC BY-NC-ND 4.0"
    }
  }
}
```

`qul_base_url` pins the site (for any other than https://qul.tarteel.ai, set `QUL_BASE_URL` to it); `md5` is null for a
few older files (checked by `byte_size`); `local_path` stays stable across updates.

## 5. Write the integration code

Never guess a file's structure. Before writing code that reads a resource:

1. Read its resource JSON (`/api/catalog/resources/{type}/{slug}.json`): `format_doc.schemas`
   lists each table with its columns, types and descriptions, and `format_doc.sample` is sample
   code.
2. Read its tutorial: `guide_url` is a raw Markdown docs page (`/docs/{key}.md`), and the
   tutorials index is `/docs/tutorials.md`.
3. Read the downloaded file itself (the first rows of a JSON or SQLite file) to confirm the
   schema.

Read files from `local_path` in `qul.lock`, so updates need no code change. Keep the licence
attribution with the data.

## 6. Check for updates

`qul check` compares `qul.lock` with the download manifest by MD5: each resource is `up_to_date`,
`updated`, `restricted` (still published, no longer downloadable via CLI) or `removed`, with
superseded notices and changelog entries newer than the locked file. Show the developer the
changelog before running `qul update`. `--exit-code` exits 1 when anything changed, for CI. After
an update, re-read the resource JSON if the changelog mentions a schema change.

## Commands

| Command | Does |
| --- | --- |
| `qul auth login [--manual]` | Sign in through the browser, or paste a code |
| `qul auth status` | Who the token belongs to and the download mode |
| `qul auth logout` | Revoke and delete the stored token |
| `qul search [query] [--type <type>] [--language <code\|name>] [--format <format>] [--script <madani\|indopak\|other>] [--json]` | Search the catalog |
| `qul add <slug\|kit>... [--kit] [--format <format>] [--dir <dir>] [--extract] [--yes]` | Download, verify and lock resources |
| `qul install [--force]` | Restore files from `qul.lock` |
| `qul check [--json] [--exit-code]` | Compare `qul.lock` with QUL |
| `qul update [slug...]` | Download newer files |

Environment: `QUL_BASE_URL` (default https://qul.tarteel.ai), `QUL_TOKEN`, `QUL_CONFIG_DIR`,
`QUL_NO_OPEN=1` (print the sign-in URL instead of opening a browser). Exit codes: 0 ok, 1 failure,
2 usage error.
