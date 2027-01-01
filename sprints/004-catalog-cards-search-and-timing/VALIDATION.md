# Sprint 004 validation

Run on 2027-01-01 against fresh clones of both databases: Rails in a `ruby:3.3.10` container, Vite
and the yarn steps on the host. This file is public: it records statuses, headers, timings and test
counts, and no rows or counts of the snapshot. The screenshots are therefore not committed; the
commands that take them are below.

## Exit criteria

| Criterion | Result |
| --- | --- |
| The outcomes at both widths, in both themes | pass: Playwright at 1280 px and phone width; screenshots at 1280×900 and 390×844, light and dark, looked at ([Screens](#screens)) |
| Specs for grouping, overview, recall, chips, timing level, multi-select facets; unit tests of the highlight rule | pass ([Gate](#gate)) |
| The existing catalog, type, detail, bundle, spotlight and SSR specs pass **unchanged** | **not met as written**: they pass, but some were edited, because this sprint changes what they describe ([Edited specs](#edited-specs)) |
| Flat query counts in `bin/bench-catalog` | pass for every page and search; a recitation's card preview takes 3 more ([Queries](#queries)) |
| The preview endpoint keeps its cache headers | pass ([Previews](#previews)) |
| The backfill replayed: a second run changes 0 rows | pass ([Backfill](#backfill)) |
| The handoff lists the human steps | [Human steps](#human-steps) |

## Gate

| Step | Result |
| --- | --- |
| Standalone tests (`test/`) | 325 runs, 0 failures |
| qul CLI tests | 61 passed |
| RuboCop on the changed files | 56 files, 0 offenses |
| `bin/rails typelizer:check` | up to date |
| `yarn typecheck`, `lint:frontend`, `format:frontend` | pass |
| Vitest | 97 files, 752 tests passed |
| `vite build`, `vite build --ssr` | pass |
| RSpec (whole suite, 4 containers on one pair of test clones) | 1,029 examples, 4 failures, none from this sprint (below); 197 pending, among them the qiraat specs that `bin/qiraat-spec` runs |

The four RSpec failures:

- `cms/apps_spec.rb:55`, `cms/resource_requests_spec.rb:92` (known since sprint 003) and
  `cms/draft_translation_transfer_spec.rb:65` (the clone has no licence row) also fail on the
  commit this sprint starts from.
- `start/setup_spec.rb:105` was a database deadlock: the four containers share the test clones and
  this spec updates many rows. It passes alone.

## Browser suite

Every spec ran at both widths, in batches, on development Rails with Vite and SSR. All pass but one: `shell.spec.ts`, every header and
footer link, at desktop width. A contributor tool answers 404 because the content clone has no ayah
numbering rows; this sprint does not touch that page.

Two tests (the home hero's height and a spotlight visit) timed out while the machine was under heavy
load and passed when run again.

## Edited specs

Behaviour this sprint changes on purpose:

- Type pages open most downloaded first, and page in cards instead of rows.
- A filter's `value` is now `values`, a list.
- Cards no longer carry the summary and the formats; a card of several versions is named after its
  group, and its bundle button after the version shown.
- On a phone the type page's header has no icon, so the first card is on the first screen.
- The query bound of a type page went from 20 to 25 for the request that computes the catalog
  fields anew. A warm request is unchanged.
- An ayah or a word stays lit across the gap to the next one.

Corrections of the harness: the sign-in steps used ids that the Inertia sign-in page no longer has,
so every spec that signs in timed out (`spec/browser/support/sign-in.ts` now fills the form), and a
stub in `shell.spec.ts` matched the first `"version"` of the page instead of Inertia's.

## Queries

`bin/bench-catalog -n 8 -w 3`, before and after. The machine was under load, so read the times as
rough.

| Request | Queries | p50 ms |
| --- | --- | --- |
| `/` | 16 → 16 | 185 → 183 |
| `/resources` | 7 → 7 | 149 → 171 |
| `/resources`, a search | 7 → 7 | 95 → 80 |
| `/resources/mushaf-layout` | 13 → 13 | 123 → 131 |
| `/resources/translation` | 12 → 12 | 147 → 164 |
| `/resources/translation`, a search | 12 → 12 | 107 → 110 |
| Detail page | 16 → 16 | 75 → 83 |
| Detail page, its preview | 12 → 12 | 74 → 74 |
| Card preview (a recitation) | 12 → 15 | 71 → 79 |
| Home page, the recitation sample | 12 → 14 | 45 → 58 |
| Bundle | 8 → 8 | 35 → 41 |
| Spotlight | 7 → 6 | 83 → 75 |

The card preview's extra queries read the words and their times; the edge caches the answer.

## Previews

Asked with `?v=`, for the recitations of the first page (every version) and a few of each other type:

- `Cache-Control: max-age=3600, public, stale-while-revalidate=86400, s-maxage=86400`, no `Set-Cookie`.
- A recitation's answer with its words and times was 2.6 KB at most; the budget is 4 KB, which
  `card_previews_spec.rb` checks.

## Playback

`catalog-cards.spec.ts` plays real recordings: the word lit matches the recording's timings, nothing
loads before play, a second player stops the first, a visit stops the sound, a position chosen before
the file has loaded is where it starts, and a file that does not load says so, lights nothing and
leaves the page working. `highlight.test.ts` covers gaps, pauses, repeated words and overlapping
windows.

## Backfill

Before the review, on a second pair of fresh clones: `catalog:backfill_manifest`, every proposal marked approved,
`catalog:apply_manifest` twice. The first run stored every proposal; the second changed 0 rows, and a
new manifest had no proposals left. The content database was not written.

The review then made `catalog:apply_manifest` a dry run by default, with a log of the values before, and
made it refuse linked values and ambiguous names. `backfill_manifest_spec.rb` covers each of these and the
second run.

## Screens

Compared with the design reference: the overview, the recitations as cards and as a list, the
mushaf layouts and a recitation's detail page, in both themes at both widths; the other type pages
in light only.

```bash
LOOK_PATH=/resources yarn test:browser look.spec.ts   # any path, both widths
```

## Human steps

1. Run `catalog:backfill_manifest` on production data and have editors review the CSV: mark the
   right rows `yes` and fill in what has no proposal. Never fill a blank riwayah in as Hafs.
2. Dry-run the reviewed file with `catalog:apply_manifest`, read the changes it lists, then store them
   with `catalog:apply_manifest[,apply]` and keep the printed JSON lines: they hold the values before.
3. Merge to `qul-next` and check staging: playback from the CDN, and the preview's cache headers
   behind Cloudflare.

Until step 2, a recitation without a reciter and a tafsir without a work key keep a card of their own.
