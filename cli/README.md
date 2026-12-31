# @tarteel-ai/qul

Command-line client for the [Quranic Universal Library (QUL)](https://qul.tarteel.ai): search the catalog, download datasets with integrity checks, and track versions in `qul.lock`. Requires Node.js 24+ and has zero runtime dependencies.

## Install

```bash
npm install -g @tarteel-ai/qul
# or run directly
npx @tarteel-ai/qul --help
```

## Commands

```bash
qul auth login [--manual]     # Sign in via browser (--manual for SSH/headless)
qul auth status               # Show signed-in account and download mode
qul auth logout               # Revoke and delete the stored token
qul search [query] [flags]    # Search the catalog (--type, --language, --format, --script, --json)
qul add <slug|kit>... [flags] # Download datasets (--kit, --format, --dir, --extract, --yes)
qul install [--force]         # Restore files recorded in qul.lock
qul check [--json] [--exit-code] # Check qul.lock against current QUL files and changelogs
qul update [slug...]          # Download newer versions for qul.lock
```

## Choosing a file

`--format` takes a format (such as `json`, `sqlite` or `font`) or a file type. Some resources have several files of one format: a translation with footnotes has `simple.json` (no footnotes), `translation-with-footnote-tags.json`, `translation-with-inline-footnote.json` and `translation-text-chunk.json`, and a font can have `ttf` and `woff2` files. `qul add` names the other file types when it picks one of several:

```bash
qul add saheeh-international --format translation-with-footnote-tags.json
```

## Lockfile (`qul.lock`)

`qul add` writes a deterministic `qul.lock` recording each dataset's file ID, MD5 checksum, byte size, update timestamp, local path, and licence. Commit `qul.lock` and run `qul install` in CI or on other machines to restore the exact same files.

## Extracting archives

Most QUL exports are `.zip` archives; pass `--extract` to `qul add` to unpack them beside the archive (recorded in `qul.lock` so `qul install` and `qul update` keep them extracted). Legacy `.bz2` exports are not unpacked automatically—decompress them with `bunzip2`.

## Documentation

Full API and CLI documentation: <https://qul.tarteel.ai/docs/api>
