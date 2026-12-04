# API

> **Status: Coming soon.** A public REST API for QUL resources is in active design and not yet available.

QUL is currently a downloadable resource platform — the recommended way to use the data today is to [download datasets](download-resources.md) in JSON or SQLite and integrate them directly. Coding agents and scripts can do the same through the catalog JSON, the `qul` CLI and the agent skill below.

## Download-First Workflow

Apps download the files they need once, verify them, and ship or self-host them. They do not call QUL at runtime.

1. **Find resources** in the catalog JSON, a starter kit, or with `qul search`.
2. **Download them** with `qul add <slug>`. The CLI downloads what each resource requires too, checks every file's MD5 and records it in `qul.lock`.
3. **Read the schema** of each resource (its catalog JSON) and its [tutorial](tutorials.md) before writing code that reads the files.
4. **Keep them current** with `qul check`, which lists newer files and their changelogs, and `qul update`.

Commit the downloaded files with `qul.lock`, or gitignore them and run `qul install` in each checkout and CI build to restore the locked files.

## Catalog JSON

Public, read-only, cached at the edge and readable from any origin. Links inside the answers are paths on `https://qul.tarteel.ai`.

| Endpoint | Returns |
| --- | --- |
| `GET /api/catalog/index.json` | Every published resource: type, languages, formats, status, `superseded_by`, `requires`, licence, `restricted` |
| `GET /api/catalog/resources/{type}/{slug}.json` | One resource: files with `md5`, `byte_size`, `updated_at` and `download_url`, table schemas, sample code, licence, related resources, guide and changelog |
| `GET /api/catalog/manifest.json` | Every published file keyed by resource slug, with recent changelog entries, to compare with `qul.lock` in one request |
| `GET /api/catalog/kits.json` | Starter kits: curated resources for one kind of app |
| `GET /api/catalog/setup.json` | The guided setup questions and what each answer maps to |

Every docs page is also available as Markdown at `/docs/{page}.md`, for example [`/docs/tutorials.md`](/docs/tutorials.md).

## The qul CLI

The `qul` CLI is in the [`cli/` folder of the repository](https://github.com/TarteelAI/quranic-universal-library/tree/main/cli) (Node 24, no dependencies). Run `qul --help` for every command and option.

```sh
qul search tafsir --language en
qul add saheeh-international --format json
qul add --kit madani-reader --dir assets/qul
qul install
qul check
qul update
```

### Signing in

Some downloads need a QUL account. `qul auth login` opens QUL in your browser; after you approve, the CLI receives a token that can only read. On SSH or a headless machine, `qul auth login --manual` shows a code to paste instead. In CI, set `QUL_TOKEN` to a token. `qul auth status` shows who is signed in and `qul auth logout` revokes the token.

## Coding Agents

- [`/llms.txt`](https://qul.tarteel.ai/llms.txt) describes QUL for language models and links every endpoint and docs page.
- [`/skill/SKILL.md`](https://qul.tarteel.ai/skill/SKILL.md) is the official agent skill: it guides a coding agent from inspecting a project to choosing resources, downloading them, writing `qul.lock` and checking for updates.

The planned REST API below is for a later release. Do not call `/api/v1` from an app.

## What's Planned

A single, comprehensive REST API that exposes every Quranic resource managed by QUL: the Quran text in every script variant, translations, tafsirs, footnotes, transliterations, recitations and audio segments, mushaf layouts, fonts, morphology, topics, themes, similar ayahs, mutashabihat, and surah metadata.

```
https://qul.tarteel.ai/api/v1
```

## Follow Along

The full specification — including implemented and proposed endpoints — is being drafted in the repository:

- [https://github.com/TarteelAI/quranic-universal-library](https://github.com/TarteelAI/quranic-universal-library)

Want to influence the API design? Share feedback on [Discord](https://t.zip/discord?utm_source=github&utm_campaign=qul)
