<p align="center">
  <a href="https://qul.tarteel.ai">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://github.com/TarteelAI/quranic-universal-library/blob/main/.github/images/qul-og.png?raw=true">
      <img src="https://github.com/TarteelAI/quranic-universal-library/blob/main/.github/images/qul-og.png?raw=true">
    </picture>
    <h1 align="center">Quranic Universal Library (QUL)</h1>
  </a>
</p>

<p align="center">
  <a aria-label="Tarteel logo" href="https://tarteel.ai">
    <picture>
      <source height="24" media="(prefers-color-scheme: dark)" srcset="https://tarteel.ai/logo.svg">
      <img height="24" src="https://tarteel.ai/logo.svg">
    </picture>
  </a>
  <a aria-label="A project by Tarteel Shield" href="https://tarteel.ai"><img src='https://img.shields.io/badge/A%20PROJECT%20BY%20Tarteel-000000.svg?style=for-the-badge'></a>
  <a aria-label="Follow on X formerly Twitter" href="https://x.com/intent/follow?screen_name=tarteelai"><img alt="X (formerly Twitter) Follow" src="https://img.shields.io/twitter/follow/tarteelai?style=for-the-badge&logo=x"></a>
  <a aria-label="Join the community on Discord" href="https://t.zip/discord?utm_source=github&utm_medium=readme&utm_campaign=qul"><img alt="Discord" src="https://img.shields.io/discord/934719200222642186?style=for-the-badge&logo=discord&label=Join%20our%20discord"></a>
</a>
</p>

Welcome to QUL! This project is a comprehensive Content Management System designed to manage Quranic data, including translations, tafsirs, Audio, Audio segments, Arabic scripts, Mushaf layouts, and much more.

QUL is implemented using Ruby on Rails, and Active Admin for implementing the admin interface.

## Features
- Translations and Tafsirs Management: Easily add, proofread, fix issues, and export different formats.
- Audio Management: Easily add both ayah by ayah and gapless audio, manage audio segments, and export segments data.
- Arabic Scripts: Preview different Arabic scripts, both ayah by ayah and word by word.
- Mushaf Layouts: Manage different Mushaf layouts, preview them, and export them.
- User Management: Manage users, their roles, and permissions.
- Mutashabihat ul Quran: Manage Mutashabihat ul Quran data.
- Surah info: Manage Surah info data in multiple languages.
- Content Versioning: Keep track of all changes made to the content.
- Export Data: Export data in different formats.
- Import Data: Import data from different sources.
- Quranic grammar and morphology: Manage Quranic grammar and morphology data.

## Documentation
Start with the docs index: [https://qul.tarteel.ai/docs](https://qul.tarteel.ai/docs)

Primary path for resource users:

- [Getting Started](https://qul.tarteel.ai/docs/getting-started)
- [Downloading and Using Data](https://qul.tarteel.ai/docs/downloading-data)
- [Resource Guides Index](https://qul.tarteel.ai/docs/resource-guides-index)
- [Datasets](https://qul.tarteel.ai/docs/datasets)
- [Data Model](https://qul.tarteel.ai/docs/data-model)
- [Tutorials](https://qul.tarteel.ai/docs/tutorials)
- [FAQ](https://qul.tarteel.ai/docs/faq)

## Databases
QUL connects to two Postgres databases (see `config/database.yml`):

| Database | Holds | Development default | Test default |
|---|---|---|---|
| Quran content | verses, words, translations, tafsirs, audio, etc. | `qul_quran_content_dev` | `qul_quran_content_test` |
| CMS content | users, permissions, drafts, versions | `qul_cms_content_dev` | `qul_cms_content_test` |

See [Project Setup](app/views/docs/markdown/project-setup.md) for loading the Quran content data dump.

## Development
Setup, the snapshot clones and the quality gate are in [`AGENTS.md`](AGENTS.md). The new pages
(`app/frontend`, Inertia + React) are built by Vite, which runs beside Rails and the old asset
watchers:

```bash
bundle install && yarn install
yarn build && yarn build:css   # assets for the old pages
cp .env.sample .env            # then fill in the database variables
bin/dev                        # Rails on :3000, esbuild, Tailwind and the Vite dev server on :3036
```

Open `http://localhost:3000` (not `127.0.0.1`). Home, the catalog, the docs and the
profile are always the new pages; `QUL_PAGE_GROUPS=apps,start,requests` in `.env` turns on the rest
(see `.env.sample`). Without the Vite dev server the new
pages render in the browser only.

## Contributing
For the complete contribution flow and PR checklist, use:

- [Contribute Code](https://qul.tarteel.ai/docs/contribute-code)
- [Contribute Data](https://qul.tarteel.ai/docs/contribute-data)
