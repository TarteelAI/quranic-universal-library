# API

> **Status: Catalog JSON and `qul` CLI are live today; `/api/v1` REST API is coming soon.**

QUL is download-first: apps [download datasets](download-resources.md) once, verify their MD5, and ship or self-host them rather than calling QUL at runtime. Use the live Catalog JSON and `@tarteel-ai/qul` CLI below for scripts, CI and coding agents.

## Catalog JSON

Public, read-only, cached at the edge and readable from any origin. Paths in the answers are relative to `https://qul.tarteel.ai`.

| Endpoint | Returns |
| --- | --- |
| `GET /api/catalog/index.json` | Every published resource: type, languages, formats, status, `superseded_by`, `requires`, licence, `restricted` |
| `GET /api/catalog/resources/{type}/{slug}.json` | One resource: files with `md5`, `byte_size`, `updated_at` and `download_url`, table schemas, sample code, licence, related resources, guide and changelog |
| `GET /api/catalog/manifest.json` | Every published file keyed by resource slug, with licence and recent changelog entries (cached 5m), to compare with `qul.lock` in one request |
| `GET /api/catalog/kits.json` | Starter kits: curated resources for one kind of app |
| `GET /api/catalog/setup.json` | Guided setup questions and how each answer maps to formats and resource types |

Every docs page is also served as raw Markdown at `/docs/{page}.md`, for example [`/docs/tutorials.md`](/docs/tutorials.md).

## The QUL CLI

Install `@tarteel-ai/qul` globally or run it with `npx` (Node 24, zero dependencies; source in [`cli/`](https://github.com/TarteelAI/quranic-universal-library/tree/main/cli)):

```sh
npm install -g @tarteel-ai/qul
# or run without installing:
npx @tarteel-ai/qul --help
```

Common commands:

```sh
qul search tafsir --language en
qul add saheeh-international --format json
qul add --kit madani-reader --dir assets/qul
qul install
qul check
qul update
```

Commit the downloaded files with `qul.lock`, or gitignore the data folder and run `qul install` in each checkout and CI build.

### Signing in

Some downloads need a QUL account. Run `qul auth login` (browser) or `qul auth login --manual` (SSH/headless) to store a read-only token, or set `QUL_TOKEN` in CI. Use `qul auth status` to check who is signed in and `qul auth logout` to revoke the token.

## Coding Agents

- [`/llms.txt`](https://qul.tarteel.ai/llms.txt) describes QUL for language models and links every endpoint and docs page.
- [`/skill/SKILL.md`](https://qul.tarteel.ai/skill/SKILL.md) is the official agent skill: step-by-step instructions from inspecting a repository to downloading files, writing `qul.lock` and checking for updates.

## Planned REST API (`/api/v1`)

A public REST API at `https://qul.tarteel.ai/api/v1` is in active design and not yet available — do not call `/api/v1` from an app. It is planned to expose Quran text across script variants, translations, tafsirs, footnotes, transliterations, recitations and audio segments, mushaf layouts, fonts, morphology, topics, themes, similar ayahs, mutashabihat, and surah metadata.

Follow the specification in [the repository](https://github.com/TarteelAI/quranic-universal-library) or share feedback on [Discord](https://t.zip/discord?utm_source=github&utm_campaign=qul).
