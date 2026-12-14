# Sprint 003 validation

Story 003-12, run on 2026-12-04 from `sprint/003-agent-native-qul` at `dc335219` (layers 1 to 7,
every story up to 003-11 and its review fixes). Everything ran on one development machine: Rails
in development, the runner scripts and RSpec in the `ruby:3.3.10` container, the `qul` CLI, Vite,
Vitest and Playwright on the host (Node 24.19.0). The load average was 250 to 330 throughout, so
the times below are upper bounds.

The production image, the gate and the two browser specs that changed after that run were
checked again at `e2a0498e` (the layer 7 review fixes merged): see
[Production image](#production-image), [Gate](#gate) and [Full browser suite](#full-browser-suite).

Every database was a clone of the local snapshot: fresh test clones for RSpec, and two fresh
scratch clones (`bin/snapshot-clones development` under other database names) for the
development server, the CLI and the runner scripts, all dropped afterwards. No production
credential, master key, SMTP setting or Sidekiq process was used. Downloads read real bytes from
synthetic files attached as local-disk blobs (`service_name: 'local'`, `metadata: { analyzed:
true }`) to the five files of the `madani-reader` kit on the scratch clone.

This file is public. It holds statuses, headers, counts and changes of counts, and the fake
accounts `reader@example.test` and `admin@example.test`: nothing from user, download, draft or
admin tables, no token and no connection detail. Storage URLs are shortened to their kind.

## Exit criteria

| Criterion (story 003-12) | Result | Evidence |
| --- | --- | --- |
| Dual-mode download matrix and rate limits | pass | [Downloads in both modes](#downloads-in-both-modes) |
| Live CLI and `qul.lock` lifecycle (`auth login`, `search`, `add` a kit, `install`, `check`, moved upstream, stale manifest, `update`) | pass | [CLI lifecycle](#cli-and-qullock-lifecycle) |
| Discovery and docs parity (`/llms.txt`, `/skill/SKILL.md`, `/api/catalog/*`, every `config/docs.yml` key) | pass | [Discovery and docs parity](#discovery-and-docs-parity) |
| Fresh-clone migration replay (migrate, roll back, migrate again, existing tables unchanged) | pass | [Migration replay](#migration-replay-on-fresh-clones) |
| Production image: `cli/` absent, Memcached, SSR, new routes, no Redis or Sidekiq keys | pass on `linux/arm64`; `linux/amd64` is built by GitHub Actions | [Production image](#production-image) |
| Full gate, and Playwright at both widths | partial: gate passed; full browser run 258 passed, 1 failed, 43 skipped (the failure, an unrelated home animation timing test, passed when `home.spec.ts` was rerun alone; the changed specs passed 30/30 on their rerun). The full suite was not rerun. | [Gate](#gate), [Browser suite](#full-browser-suite) |

## Downloads in both modes

`curl` and the CLI against Rails on the scratch clones, once with `QUL_DOWNLOAD_MODE=sign_in` and
once with `public` (the same script both times; scratch scripts, not committed). The file is the `juz` JSON
(`/resources/quran-metadata/juz/download/:id`, a 29-byte local blob); the restricted one is a
translation whose resource is restricted. Counts are changes from the start of each run, read
from the scratch clone. No response in either run carried a `Set-Cookie` header.

| Request | `sign_in` | `public` |
| --- | --- | --- |
| Anonymous, browser (`Accept: text/html`) | 302 to `/users/sign_in?user_return_to=/resources/quran-metadata/juz?download=<id>` | 302 to the file, `X-QUL-File-*` headers |
| Anonymous, CLI (`Accept: application/json`) | 401 JSON `sign_in_required`, `download_mode`, `authorize_url` | 302 to the file |
| Anonymous, `X-QUL-Client` header, `Accept: */*` | 401 JSON `sign_in_required` | 302 to the file |
| Anonymous requests counted | none (+0) | `anonymous_download_count` +4 for 4 GETs; a HEAD counted nothing |
| Bearer token (reader), GET twice | 302 with `X-QUL-File-MD5`, `-Byte-Size`, `-Updated-At` | same |
| Bearer downloads counted | reader's `user_downloads` +2, `download_count` +2 | same |
| Restricted, anonymous browser | 403 `text/plain` | 403 `text/plain` |
| Restricted, anonymous CLI | 403 JSON `restricted` | 403 JSON `restricted` |
| Restricted, reader's token | 403 JSON `restricted` | 403 JSON `restricted` |
| Restricted, admin's token (HEAD) | 302 to the file | 302 to the file |
| Unknown token | 401 JSON `invalid_token`, `WWW-Authenticate: Bearer realm="QUL", error="invalid_token"` | same |
| Token after `qul auth logout` | 401 JSON `invalid_token` | same |

The Bearer response, in both modes:

```
HTTP/1.1 302 Found
x-qul-file-md5: 6a6d53d594242d8ff87de38d775b71b5
x-qul-file-byte-size: 29
x-qul-file-updated-at: 2026-12-04T20:07:02Z
location: http://localhost:3003/rails/active_storage/disk/<signed key>
cache-control: no-cache
following the redirect without the token: md5 6a6d53d594242d8ff87de38d775b71b5
```

Sign-in, in each mode:

- **Browser, localhost callback.** `qul auth login` (with `QUL_NO_OPEN=1`) printed the
  `/cli/authorize` URL with `code_challenge`, `code_challenge_method`, `client_name`,
  `redirect_uri` and `state`. A real Chromium opened it, was sent to sign-in, signed in as the
  reader, came back to the consent page and clicked Authorize; the browser landed on the CLI's
  `127.0.0.1:<port>/callback` ("qul received the sign-in…") and the CLI exited 0 with a token
  expiring in a year. `qul auth status`: `Signed in … as Fake <reader@example.test>`,
  `Download mode: sign_in` (then `public`). `credentials.json` was mode `600`.
- **Headless (`--manual`) and `QUL_TOKEN`.** `qul auth login --manual` printed a URL with
  `mode=manual` and no `redirect_uri`, opened no port, and read the 43-character code the
  consent page showed (signed in as the admin) from standard input: exit 0. With that token in
  `QUL_TOKEN` and no credentials file, `qul auth status` named the admin and `qul add juz`
  downloaded the file and wrote `qul.lock`, its MD5 equal to the bytes'. In `public` mode
  `qul add juz` with no token at all did the same.
- **Revocation.** `qul auth logout` revoked the stored token; the next download with it was the
  401 above and `QUL_TOKEN=<it> qul auth status` said the token was rejected.

Rate limits, the last step of each run (per IP for the token exchange and downloads, per user for
the consent POST; the memory store in development, Memcached in production):

```
POST /api/cli/token x12 (10 a minute):          400 400 400 400 400 400 400 400 429 429 429 429
POST /cli/authorize decision=deny x12, signed in as the reader (10 a minute per user):
                                                302 302 302 302 302 302 302 302 302 429 429 429
POST /cli/authorize, anonymous, no CSRF token:  422
download GET x65, anonymous CLI (60 a minute):  sign_in: 48 401, 17 429   public: 45 302, 20 429
the next download:  429 {"error":"slow_down","error_description":"Too many downloads. Try again in a minute."}
```

The earlier requests of the same minute count toward each limit, which is why the 429s start
before the 11th or 61st request. In `public` mode the 45 downloads that went through added 45 to
`anonymous_download_count`; refused ones added nothing.

## CLI and qul.lock lifecycle

Download mode `sign_in`, one project directory, the CLI from `cli/bin/qul.mjs`. Output as printed
(the `qul.lock` excerpts reformatted).

```
== qul auth login            browser localhost callback, exit 0
$ qul search juz             5 resources (juz, juz-name-font, tafsir-ibn-juzay, …), exit 0
$ qul search saheeh international --type translation --format json
  saheeh-international  translation  json,sqlite  en  Saheeh International      exit 0
$ qul add madani-reader --kit --extract --yes
  kfgqpc-v2-layout-1421h-print: downloaded sqlite (0.00 MB) to qul/kfgqpc-v2-layout-1421h-print/kfgqpc-v2-layout.db
  qpc-v2-font: downloaded font (0.00 MB) to qul/qpc-v2-font/qpc-v2-font.zip
    extracted 3 files into qul/qpc-v2-font
  qpc-v2-glyph-word-by-word: downloaded json (0.00 MB) to qul/qpc-v2-glyph-word-by-word/qpc-v2-glyph-wbw.json
  saheeh-international: downloaded json (0.00 MB) to qul/saheeh-international/saheeh-international.json
  juz: downloaded json (0.00 MB) to qul/juz/juz.json
  Wrote qul.lock (5 resources).                                                   exit 0
```

The kit's layout and glyph text both require `qpc-v2-font`, itself a kit item: it was added once.
The four files that are not ZIPs printed a warning that nothing was extracted. `qul.lock`:
`version: 1`, five resources with format, MD5, byte size and local path, `extracted: true` on the
font. Each MD5 is the blob's and the downloaded bytes'.

```
== delete qul/juz/juz.json and the extracted qul/qpc-v2-font/p2.woff2
$ qul install
  juz: restored qul/juz/juz.json
    extracted 1 file into qul/qpc-v2-font
  1 restored, 4 already present.                                                  exit 0
  qul.lock unchanged (same sha256); juz.json md5 6a6d53d594242d8ff87de38d775b71b5
$ qul check                  5 × up to date, "Everything is up to date."         exit 0
$ qul check --exit-code      same                                                exit 0

== an editor refreshes saheeh-international: a new local blob, then a published changelog entry
  manifest ETag W/"0d41de86…"; after a counted download W/"0d41de86…" (same)
  new blob md5 4e4b958f399466937e1ff4f86a19a267, 53 bytes
  manifest ETag after the refresh W/"90e39d0f…" (changed)

== the locked saheeh-international file deleted, upstream has moved
$ qul install
  0 restored, 4 already present.
  qul: QUL has moved past qul.lock for: saheeh-international. Run `qul check` to see what changed, then `qul update`.
                                                                                  exit 1
  the file was not written; qul.lock unchanged

== stale edge manifest: a proxy serves the manifest saved before the refresh, everything else from Rails
  proxy manifest md5 c88337fd…; live 4e4b958f…
$ qul add saheeh-international --format json --yes      (fresh project, QUL_TOKEN, through the proxy)
  note: the catalog manifest is behind the live file for saheeh-international; recorded the live file.
  saheeh-international: downloaded json (0.00 MB) to qul/saheeh-international/saheeh-international.json
  recorded md5 4e4b958f…, bytes md5 4e4b958f…

$ qul check
  saheeh-international          update available (2026-12-04 → 2026-12-04)
      2026-12-04  Validation refresh: Synthetic refresh for VALIDATION.md
  1 update available. Run `qul update` to download.                              exit 0
$ qul check --json           "updates": 1, saheeh-international "status": "updated", locked and current
                             md5/byte_size/updated_at, the changelog entry       exit 0
$ qul check --exit-code      same as qul check                                   exit 1
$ qul update
  saheeh-international: updated qul/saheeh-international/saheeh-international.json (c88337fd… → 4e4b958f…)
  Updated 1 resource in qul.lock.                                                 exit 0
  qul.lock md5 4e4b958f…, file md5 4e4b958f…
$ qul check --exit-code      5 × up to date                                      exit 0
$ qul install                0 restored, 5 already present.                      exit 0
$ qul auth logout            Signed out of http://localhost:3003. The token is revoked.  exit 0
```

The stale-manifest step stands in for Cloudflare serving a cached manifest after a refresh:
`/api/catalog/manifest.json` is cached at the edge while the download redirect is not, and the
CLI took the live `X-QUL-File-*` headers of the 302 over the cached MD5 instead of failing the
checksum. The CLI's own suite (`node --test cli/test/*.test.mjs`, in the [gate](#gate)) covers the
same paths against a fake catalog, plus ZIP safety, lock validation and the error cases.

## Discovery and docs parity

All page groups on. `If-None-Match` with the response's ETag:

| URL | Status | Content type | Cache-Control | ETag | Set-Cookie | Revalidation |
| --- | --- | --- | --- | --- | --- | --- |
| `/llms.txt` | 200 | `text/plain` | `max-age=3600, public, stale-while-revalidate=86400, s-maxage=86400` | yes | 0 | 304 |
| `/skill/SKILL.md` | 200 | `text/markdown` | same | yes | 0 | 304 |
| `/api/catalog/index.json` | 200 | `application/json` | same | yes | 0 | 304 |
| `/api/catalog/kits.json` | 200 | `application/json` | same | yes | 0 | 304 |
| `/api/catalog/setup.json` | 200 | `application/json` | same | yes | 0 | 304 |
| `/api/catalog/manifest.json` | 200 | `application/json` | same | yes | 0 | 304 |
| `/api/catalog/resources/translation/saheeh-international.json` | 200 | `application/json` | same | yes | 0 | 304 |
| `/api/catalog/resources/:type/:slug.json`, a restricted resource | 200 | `application/json` | same | yes | 0 | 304 |

```
index.json:     547 resources, 14 types, 3 restricted
manifest.json:  manifest_version 1, 547 resources, 1330 files, restricted files with a download URL: 0
restricted resource JSON: restricted true, 2 files, 0 download URLs
kits.json:      4 kits, 21 items;  setup.json: features, formats, goals, languages, needs,
                platforms, required_steps, scripts, steps
llms.txt:       36 links;  SKILL.md: 176 lines
manifest.json?slugs=juz: the same body as manifest.json (one cache key)
/docs/no-such-page.md: 404
```

The manifest ETag stayed the same across a counted download and changed with a blob replacement
(see [CLI lifecycle](#cli-and-qullock-lifecycle)).

Every key of `config/docs.yml` (30, `DocsManifest.pages_in_order`):

```
/docs/:key.md                    200 text/markdown: 30
/docs/:key, Accept: text/markdown 200 text/markdown: 30; the same body both ways: 30;
                                 starts as the source file in app/views/docs/markdown: 30
/docs/:key, Accept: text/html    the new page, server-rendered (data-page="app", data-server-rendered): 30
/docs/:key, XHR, Accept: */*     the old layout-free fragment (no <html>, not the new page): 30
/docs/:key, fetch, Accept: */*   not the new page (the old answer): 30
failures: none
```

The "Use with an AI agent" card is in the server-rendered HTML of
`/resources/translation/saheeh-international` (with `qul add saheeh-international`),
`/kits/madani-reader` (with `qul add --kit madani-reader`) and `/start?goal=reader&platform=web`,
and not on a restricted resource's page.

## Migration replay on fresh clones

`bin/snapshot-clones development` into the two scratch databases applied the 14 CMS migrations
the snapshot lacks, this sprint's two (`20261203120000 CreateCliTokens`,
`20261203120100 CreateCliAuthorizationCodes`, since renumbered 20261214120000 and 20261214120100) last, without dumping `db/schema.rb`. Then a runner
script rolled both back and migrated again, comparing a SHA-256 of every table's columns, indexes
and constraints:

```
after bin/snapshot-clones  existing CMS tables 4825fdcc6ae666f5 (59 tables, 215 indexes, 68 constraints) | sprint tables: cli_tokens, cli_authorization_codes | full CMS c86c6a05dad728c0
after rollback             existing CMS tables 4825fdcc6ae666f5 (59, 215, 68)                          | sprint tables: none                                | full CMS 4825fdcc6ae666f5
after re-migrate           existing CMS tables 4825fdcc6ae666f5 (59, 215, 68)                          | sprint tables: cli_tokens, cli_authorization_codes | full CMS c86c6a05dad728c0
after a second migrate     the same; 0 pending
Quran content database (all schemas): the same digest at every step
existing tables unchanged through rollback and re-migrate: true
full CMS structure identical after re-migrate: true
```

`db/schema.rb` and the working tree were unchanged afterwards (`git status` clean). Then, as the
cutover does, `bin/rails catalog:backfill` gave the clone its slugs (`blank_slugs: 1, slugs: 538,
total: 539 rows changed`), which the kits and the catalog JSON read.

## Production image

Built and run natively as `linux/arm64` on `e2a0498e`, on the owner's call: Docker here is
OrbStack, which runs `linux/amd64` through Rosetta, and GNU tar 1.35 of the image's Ubuntu 26.04
cannot extract any archive under it, so an `amd64` build stops at the Dockerfile's Ruby step
before any line this sprint changed:

```
$ docker run --rm --platform linux/amd64 phusion/passenger-customizable:3.2.3 \
    bash -c 'cd /tmp && mkdir a && echo hi > a/x && tar czf a.tgz a && mkdir b && tar xzf a.tgz -C b'
tar: a/x: Cannot open: Function not implemented
```

`linux/amd64` is left to GitHub Actions, whose staging (`qul-next`) and deploy (`main`) builds
run on `amd64` runners. This sprint changes neither the `Dockerfile` nor `docker/`; it adds `cli`
to `.dockerignore`.

The build context was the tree at `e2a0498e` (`git archive`) with one change outside the repo:
`bundle lock --add-platform aarch64-linux`, which adds only the `aarch64-linux` variants of
`ffi`, `nokogiri`, `prism`, `sqlite3` and `tailwindcss-rails` (no version changes). Without it
`assets:precompile` finds no `tailwindcss` binary (`docker/README.md`). The committed
`Gemfile.lock` is unchanged.

```
$ docker build --platform linux/arm64 -t qul:sprint-003-val .     # every step, both precompiles: exit 0
$ docker run -d --platform linux/arm64 -p 3010:3000 --env-file <outside the checkout> \
    -v <empty file>:/etc/service/sidekiq/down:ro qul:sprint-003-val
```

The env file held `SECRET_KEY_BASE` (random), the connection settings of two fresh scratch
clones (`bin/snapshot-clones development` under other names, then `bin/rails
dev:fake_accounts` and `bin/rails catalog:backfill`), `CDN_HOST` and every page group. No master
key, no SMTP variable. Production assumes TLS (`assume_ssl`, `force_ssl`), so the browser and the
CLI reached the container through a local TLS proxy on `https://localhost:3443` with a
self-signed certificate.

```
$ uname -m; ruby -v; node -v                     aarch64; ruby 3.3.13 [aarch64-linux]; v24.22.3
$ ls -d /home/app/qul/cli                        No such file or directory
$ sv status sidekiq inertia-ssr nginx memcached redis
down: sidekiq   run: inertia-ssr   run: nginx   run: memcached   run: redis
```

| URL | Status | Content type | Set-Cookie |
| --- | --- | --- | --- |
| `/llms.txt` | 200 | `text/plain` | 0 |
| `/skill/SKILL.md` | 200 | `text/markdown` | 0 |
| `/api/catalog/index.json`, `manifest.json`, `kits.json`, `setup.json` | 200 | `application/json` | 0 |
| `/api/catalog/resources/translation/saheeh-international.json` | 200 | `application/json` | 0 |
| `/docs/api.md` | 200 | `text/markdown` | 0 |
| `/docs/api`, `Accept: text/html` | 200, server-rendered | `text/html` | session |
| `/resources/translation/saheeh-international` | 200, server-rendered, agent card with `qul add saheeh-international` | `text/html` | session |
| `/kits/madani-reader` | 200, server-rendered, agent card with `qul add --kit madani-reader` | `text/html` | session |
| `/start?goal=reader&platform=web` | 200, server-rendered, agent card | `text/html` | session |
| `/cli/authorize`, signed out | 302 to sign-in | | 0 |

`agent-native.spec.ts` against the image (the repo's Playwright config with the proxy's base URL
and `ignoreHTTPSErrors`): **12 passed** at both widths: the browser sign-in with a real loopback
listener, Cancel sending `access_denied`, the manual-mode code listed on `/profile/edit` and
revoked with one click, and the agent card on resource, kit and setup pages.

The real CLI against the image, signed in as the fake reader:

```
$ qul auth login --manual       a browser signed in, the consent page was server-rendered
                                (data-server-rendered true), Authorize showed a 43-character code
  Signed in to https://localhost:3443. The token expires on 2027-12-04.          exit 0
$ qul auth status               Signed in … as Fake <reader@example.test>, Download mode: sign_in
$ qul search juz                juz, juz-name-font, tafsir-ibn-juzay, juz-name-header-font, …
download, anonymous CLI         401 JSON sign_in_required
download, anonymous browser     302 to /users/sign_in?user_return_to=/resources/quran-metadata/juz?download=<id>
download, Bearer, twice         302 to the public storage host, x-qul-file-md5, -byte-size, -updated-at,
                                cache-control: no-cache, no Set-Cookie
download, unknown token         401, WWW-Authenticate: Bearer realm="QUL", error="invalid_token"
$ qul auth logout               Signed out of https://localhost:3443. The token is revoked.
download with that token        401
POST /api/cli/token x12         400 x10, 429 x2
```

After all of it (149 requests, among them the browser sign-ins, five CLI token exchanges and the
downloads):

```
redis-cli DBSIZE                    0     (no key, no Sidekiq queue)
sv status sidekiq                   down
memcached                           incr_hits 27, curr_items 3   (the rate limits' counters)
production.log                      0 "SSR render failed", 0 responses 500, 0 jobs enqueued
```

The container and both scratch databases were removed afterwards.

## Gate

`bin/gate`'s steps, split as `AGENTS.md` says: the Ruby steps in the `ruby:3.3.10` container, the
Node steps on the host, on `e2a0498e` plus the RuboCop fix below.

```
$ node --test cli/test/*.test.mjs                        # host
tests 61, pass 61, fail 0, skipped 0
$ RUBYOPT=-rbundler/setup ruby -Itest -e 'Dir["test/**/*_test.rb"].sort.each { |f| require File.expand_path(f) }'
316 runs, 894 assertions, 0 failures, 0 errors, 0 skips
$ git diff -z --name-only --diff-filter=d $(git merge-base origin/main HEAD) -- '*.rb' '*.rake' | xargs -0 bundle exec rubocop --force-exclusion
32 files inspected, no offenses detected                 # 35 changed, 3 excluded by .rubocop.yml
$ bin/rails typelizer:check
Generated TypeScript types and route helpers are up to date.
$ yarn -s typecheck && yarn -s lint:frontend && yarn -s format:frontend
exit 0, exit 0, "All matched files use Prettier code style!"
$ node_modules/.bin/vite build --ssr                     # and RAILS_ENV=test vite build
exit 0
$ VITE_RUBY_AUTO_BUILD=false bundle exec rspec           # fresh test clones
Finished in 4 minutes 6.1 seconds
700 examples, 0 failures
$ yarn -s test:frontend
Test Files  64 passed (64)
Tests  545 passed (545)
```

The layer 7 review fixes brought `spec/requests/content/docs_spec.rb` into the changed files, and
RuboCop lints a changed file whole: its 10 older offenses (`Rails/ResponseParsedBody`,
`Rails/Pluck`) were corrected, and the spec passed alone (21 examples) and in the full run.
RSpec runs with the development server's SSR process stopped: `SsrServer.with_ssr` refuses to
start while another SSR server holds port 13714 in the same container (the first run at
`dc335219` had 24 failures for that reason alone).

## Full browser suite

`yarn test:browser --workers=2 --timeout=120000`, desktop (1280 px) and phone (Pixel 7), against
Rails in development in the Ruby container on the scratch clones (`QUL_BROWSER_BASE_URL`, every
page group on including `account`, download mode `sign_in`, SSR on), with
`QUL_BROWSER_RAILS_RUNNER` running `bin/rails runner` in the container on the same clones. The
scratch clone had had the cutover's `bin/rails catalog:backfill` and `bin/rails apps:import`.

```
Running 302 tests using 2 workers
  1 failed
    [phone] › spec/browser/home.spec.ts:96:7 › home page › animates the ring, and draws one still frame under reduced motion
  43 skipped
  258 passed (12.9m)
```

The one failure was the home ring's animation check: two canvas frames a second apart were still
the same after 15 seconds, at load average 300+. This sprint changed no home page file or spec.
`home.spec.ts` rerun alone at both widths: 9 passed, 1 skipped (by design). Every provenance line
says `real backend` or `mixed`. Per spec, in the full run:

| Spec | Desktop passed | Phone passed | Skipped | Failed |
| --- | --- | --- | --- | --- |
| `account.spec.ts` | 3 | 2 | 1 | 0 |
| `agent-native.spec.ts` | 6 | 6 | 0 | 0 |
| `apps.spec.ts` | 6 | 6 | 0 | 0 |
| `bundle.spec.ts` | 2 | 2 | 2 | 0 |
| `card-previews.spec.ts` | 2 | 4 | 2 | 0 |
| `catalog-search.spec.ts` | 13 | 12 | 3 | 0 |
| `catalog-views.spec.ts` | 3 | 3 | 0 | 0 |
| `catalog.spec.ts` | 4 | 4 | 0 | 0 |
| `changelog.spec.ts` | 2 | 2 | 0 | 0 |
| `content-pages.spec.ts` | 3 | 3 | 0 | 0 |
| `docs.spec.ts` | 8 | 10 | 2 | 0 |
| `home-library.spec.ts` | 6 | 6 | 0 | 0 |
| `home-no-webgl.spec.ts` | 1 | 1 | 0 | 0 |
| `home.spec.ts` | 5 | 3 | 1 | 1 (passed on rerun) |
| `kit-zip.spec.ts` | 2 | 2 | 0 | 0 |
| `kits.spec.ts` | 4 | 4 | 0 | 0 |
| `look.spec.ts` | 0 | 0 | 2 | 0 |
| `navigation-timing.spec.ts` | 0 | 0 | 14 | 0 |
| `prefetch.spec.ts` | 3 | 0 | 3 | 0 |
| `previews.spec.ts` | 10 | 7 | 3 | 0 |
| `requests.spec.ts` | 7 | 7 | 0 | 0 |
| `resource-cards.spec.ts` | 16 | 16 | 0 | 0 |
| `resource-page.spec.ts` | 7 | 6 | 3 | 0 |
| `shell.spec.ts` | 8 | 5 | 5 | 0 |
| `start.spec.ts` | 8 | 8 | 0 | 0 |
| `type-pages.spec.ts` | 5 | 5 | 2 | 0 |

`agent-native.spec.ts` is this sprint's: the browser sign-in with a real loopback listener, Cancel
sending `access_denied`, a manual-mode code whose token is listed on `/profile/edit` and revoked
with one click, and the "Use with an AI agent" card on resource, kit and setup pages. The skips
are by design: width-specific tests, the desktop-only sweeps, `look.spec.ts` without `LOOK_PATH`,
`navigation-timing.spec.ts` without `QUL_NAV_TIMING=1`, and the public-mode download tests. Those
ran with the server in `QUL_DOWNLOAD_MODE=public` (`bundle.spec.ts`, `resource-page.spec.ts`):
18 passed, 4 skipped (the sign-in-mode tests), including "in public mode a tray download sends
the file" and "public mode › Download sends the file without sign-in" at both widths.

After the layer 7 review fixes changed `docs.spec.ts` and `agent-native.spec.ts`, both ran again at
`e2a0498e` against Rails in development on the development clones, at both widths: 30 passed,
2 skipped (by design, as above), 0 failed. `agent-native.spec.ts` also passed against the
production image ([Production image](#production-image)).

## Human steps and what this run did not cover

- **Production image on `linux/amd64`:** checked here on `linux/arm64` only; the GitHub Actions
  build on `amd64` runners is the `amd64` check ([Production image](#production-image)).
- **Merge and migrations:** review the two CMS tables (`cli_tokens`, `cli_authorization_codes`),
  then merge; the migrations need no backfill and roll back by dropping the tables.
- **Cloudflare:** the Cache Rules and Rate Limiting Rules for `/api/catalog/*`, `/llms.txt`,
  `/skill/SKILL.md`, `/docs/*.md`, `/api/v1/*`, `/api/cli/*` and the download URLs (AGENTS.md).
- **Download mode:** whether and when to set `QUL_DOWNLOAD_MODE=public` in production; both
  modes pass above.
- **CLI distribution:** whether and when to publish `cli/` (npm or GitHub Releases).
- The CLI ran against local Rails, not through Cloudflare: the stale manifest was a local proxy.
  Downloads were small synthetic files on local disk, not the production storage.
