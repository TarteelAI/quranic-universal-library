# Project Setup

Get the QUL application running locally so you can develop and test code changes.

> This page is a starting point. If you hit a gap, please improve it via a pull request — see [Contribution Workflow](contributing.md).

## Requirements

- Ruby (the version in `.ruby-version`)
- PostgreSQL
- Redis (used by Sidekiq for background jobs)
- Node.js (the version in `.node-version`) and Yarn (for asset compilation)

## Clone and Install

```bash
git clone https://github.com/TarteelAI/quranic-universal-library.git
cd quranic-universal-library
bin/setup
```

`bin/setup` installs gem and JavaScript dependencies and prepares the database.

QUL uses two Postgres databases in development (see `config/database.yml`): a CMS database (users, drafts, versions) and a separate Quran content database, `qul_quran_content_dev` (verses, words, translations, and most of the app's data). `bin/setup` creates both, but `qul_quran_content_dev` starts out empty — it isn't seeded by migrations. To populate it, download and load the published data dump:

```bash
curl -L -o mini_quran_dev.sql.zip https://static-cdn.tarteel.ai/qul/mini-dumps/mini_quran_dev.sql.zip
unzip mini_quran_dev.sql.zip
psql -d qul_quran_content_dev -f mini_quran_dev.sql
```

Until this is loaded, pages that touch Quran content (verses, words, translations, etc.) will raise errors.

## Run the App

```bash
bin/dev
```

This boots the Rails server together with the asset watchers and the Vite dev server. The app is then available at [http://localhost:3000](http://localhost:3000), and the admin interface is built with Active Admin.

The home page, the resource catalog and the docs are always the new website pages. The apps directory, the guided setup, resource requests and the new profile pages show only when their group is listed in `QUL_PAGE_GROUPS` (for example `QUL_PAGE_GROUPS=apps,start,requests,account` in `.env`); see `.env.sample`.

## Next Steps

- Read the [Contribution Workflow](contributing.md) before opening a pull request.
- Review the [Best Practices](best-practices.md) for keeping changes focused.
