# Sprint PRD: 004-catalog-cards-search-and-timing

## Purpose / Why Now

The Inertia catalog (`/resources`, `/resources/:type`, `/resources/:type/:slug`) has its foundation: SSR, query state in the URL, partial reloads, edge-cached card previews, the mobile filter drawer, the bundle tray and the spotlight. This sprint builds on that foundation and replaces none of it. It adds grouped cards that show a resource's versions in one place, search that matches more spellings and names, and recitation players that follow the audio word by word.

## Context

- `AGENTS.md`, `DECISIONS.md`, `GLOSSARY.md`: project rules, settled decisions and vocabulary (computed fields, card previews, two databases).
- **Design reference** (team drop, sign-in needed): `https://drop.tarteel.app/qul-catalog-card-explorations/v6/opus-neon.html` (backup reference: `…/v6/opus-synthesis.html`). Build what it shows at desktop and phone width, in light and dark: the cards of each type, grouping and version pills, the `/resources` overview, toolbar, list view, category tabs, filter drawer, word highlight timing and copy. It uses the `app/frontend/styles/inertia.css` tokens under their own names. This PRD does not repeat what it shows. Where the two disagree, the PRD wins.
- The prototype is one static page. These parts are stand-ins and are not built:
  - The detail side panel (Decision 1). Its player shows what the detail page's player gains.
  - Search, grouping and labels worked out in the browser from an embedded catalog (Decisions 2 and 3).
  - The preview passage switcher, the Debug control, the `/` shortcut, and the prototype's header, Downloads panel and hash URLs. QUL keeps its header, bundle tray, spotlight and query-string URLs.

## In-Scope Outcomes

Cards and grouping (catalog and type pages)
- Each type's card matches the reference, including what leaves the card: facts repeated on every card of a type, and file formats (they stay on the detail page).
- Where the reference shows one card with version pills, the catalog does too: recitations by reciter, translations and transliterations by language, tafsirs by work, Quran text by script, Quran data by kind. A pill changes the card's preview and the title link in place, and the title link always opens the version shown.
- A resource with no group key shows as the single card it is today.
- Fonts sit under a heading per use, one compact card each. Mushaf layouts show one card per layout with a page of ordinary text as its picture, its lines per page, and the Madani / IndoPak control.
- `/resources` with no query, filter, sort or page shows the overview: a few picks per category, each with a link to the full list.

Recitation timing and playback
- Every recitation has a timing level (word, ayah or none) worked out from its segment data, not from a tag. Cards and rows show it, and it is a filter.
- Card previews and the detail player light the word (or the ayah, at ayah level) being recited, from the recording's own timings.
- One player sounds at a time across the page, nothing loads before play, playback stops on an Inertia visit, a seek made before the audio has loaded takes effect once it has, and a recording that fails to load says so.
- The detail player has per-ayah progress and a view of the timing data, as the reference's panel shows.
- The recitation format doc explains the gaps between word timings and what the player does with them.

Search and filters
- Search matches common spellings of transliterated names (articles, doubled letters, `oo`/`u`, `ee`/`i`), Arabic names, and granularity, format and lines-per-page words. Tag matching stays. The spotlight gains the same recall.
- A high-signal phrase ("word timing", "gapless") becomes a removable filter chip. When its filter would give no results, the phrase is searched as plain text.
- Checkbox facets take several values. URLs with one value keep working.
- A long facet has a find field and show all / show fewer, and its options meet the phone tap-target minimum in the drawer.
- Type pages open sorted by most downloaded.

Catalog data
- An idempotent backfill, keyed on stable fields, produces a manifest editors can review for missing reciter, style and riwayah links and for tafsir work keys. Values come from verified sources only, and a blank is never filled in as Hafs.

## Decisions (fixed for this sprint)

1. **No detail panel.** A resource opens by an Inertia link to `/resources/:type/:slug`, so the URL names the resource, a reload shows the detail page, and a new tab works.
2. **The server searches and groups.** Page props never carry the whole catalog. Grouping, search, filters and pages go through the existing catalog query and serializers, and pages are counted in groups while facet counts stay per resource. `bin/bench-catalog` query counts stay flat.
3. **Group keys come from data.** They are computed fields (`Catalog::Derived`, with `meta_data` overrides): no name patterns, no guesses from audio length, no new column for a fact the data implies. Two packagings of one recording share a pill only where the data links them.
4. **`Derived.fingerprint` stays cheap.** A newly read table joins it, except `audio_segments`, which never does. The timing level comes from one grouped query over a sample ayah.
5. **Card previews stay the same for every visitor.** `/resources/*/*/preview?v=` sets no cookie and reads no session. One fixed passage (Al-Fatihah), wells of fixed height, and a bounded word-timing payload. A pill loads the chosen version's own cached preview.
6. **One highlight rule, shared by every player.** It is a pure function of the timings and the playback time. A word stays lit across the short gap to the next word, and lets go in a real pause (about 3 s of silence) or when the audio ends. Where word windows overlap, the latest wins.
7. **SSR and phone parity.** The server picks the version a card first shows. Nothing reads `window` or `Audio` during render. Tap targets meet QUL's 44 px minimum, the first result of a type page is on the first screen at 390×844, and phone filters stay in the existing drawer.
8. **One vocabulary.** Labels come from `Catalog::Taxonomy`, styles from the `inertia.css` tokens and radius scale. Font previews render with `letter-spacing: 0`.
9. **Riwayah accuracy.** No Hafs text beside a non-Hafs recording until the matching riwayah text is wired in. Then the text is the recording's own.

## Sequencing

The outcomes above are independent unless listed here. `ralph-plan` decides stories, order and PR boundaries.

- The highlight rule and the one-player rule come before word highlighting in card previews and the detail player.
- The timing level comes before its label, its filter and the search chips that name it. A chip ships only once its filter exists.
- Grouped pages on the server and the grouped card come before any grouped listing and before the overview, which shows the same cards.
- Groups whose key exists today (language, script, kind) do not wait for the backfill. Reciter and tafsir-work groups follow the reviewed backfill, and nothing else waits on it.

## Explicit Non-Goals

- A side panel or modal in place of the detail page.
- The whole catalog in page props, or grouping and search in the browser.
- A passage switcher on list pages.
- The prototype's Debug control in the product.
- Any migration of the Quran content database.
- Applying backfilled values to production data (a human step).

## Dependencies on Earlier Sprints

- Branch from `origin/qul-next`, which holds the catalog of sprints 001 and 002 and the agent surface of 003. Their rules carry over.
- Local: snapshot clones of both databases. No new service or credential.
- Human steps: editors review the backfill manifest; merge to `qul-next` and the staging check after it.

## Runtime Validation Plan

- Real Rails on the snapshot clones with Vite and SSR: Playwright at 1280 px and 390×844, light and dark, over the overview, each type page, a pill switch, list view, the drawer and the detail player.
- Play a word-timed, an ayah-timed and an untimed recitation from a card and from the detail page; start a second player; leave by an Inertia link mid-play.
- The preview endpoint with word timings: `public` with `s-maxage`, no `Set-Cookie`, payload within the budget the plan sets.
- `bin/bench-catalog` before and after. The backfill replayed on fresh clones: a second run changes 0 rows.
- Failure to prove: audio that does not load, and a recording with no timings. The card says so, lights nothing, and the page still works.

## Sprint Exit Criteria

- The outcomes render as the reference shows at both widths and in both themes. Evidence: Playwright specs and screenshots in `VALIDATION.md`.
- Grouping, overview, search recall, chips, timing level and multi-select facets have request and service specs; the highlight rule has unit tests (gaps, pauses, repeated words, overlapping windows).
- The existing catalog, type, detail, bundle, spotlight and SSR specs pass unchanged: URL history, Back, the drawer, status badges, comparison tables, 301 redirects. Evidence: `bin/gate` and `yarn test:browser`.
- `bin/bench-catalog` query counts are flat and the preview endpoint keeps its cache headers. Evidence: output in `VALIDATION.md`.
- The final handoff lists the human steps.

## Risks / Assumptions To Validate

- **Grouped pages with flat query counts** are unproven on the catalog query. Prove them early, before the cards depend on them.
- **Word timings in the cached preview** must fit the payload budget for every recitation.
- **Reciter links.** Where few recitations carry one today, reciter cards wait on editor review; those resources ship as single cards meanwhile.
- **Size.** If planning finds more than one loop run, move the backfill with reciter and tafsir-work grouping to a follow-up sprint.

## Ralph Notes

- Public repo: no rows or counts from the snapshot, and nothing copied out of the drop, in commits, specs or handoffs. The backfill is a protected surface (constitution).
- Extend the existing catalog components, serializers and query objects. No second card, player or search path beside them.
- `Catalog::TextKey` also keys the samples: search-only normalisation must not change its output.
- `Ayahs::RecitationAudio` already reads both segment tuple shapes and repeated words; card previews reuse it. The ayah and home page players take the same highlight rule.
- The `script` filter already takes several values; the other checkbox facets follow it.
- Preview edge cases to test: match passages using riwayah-aware numbering (e.g., Warsh differs from Hafs), load the matching mushaf page font for per-page glyph fonts (QPC V1/V2/V4), and treat blank/empty sample text as missing with a clear fallback rather than hardcoding available ayahs.
