import { Link, router } from '@inertiajs/react'
import { ChevronLeftIcon, ChevronRightIcon, CircleHelpIcon, SearchIcon } from 'lucide-react'
import * as React from 'react'

import { Container, SiteShell } from '@/components/layout'
import { FontFaces } from '@/components/previews/fonts'
import { PageHeader } from '@/components/qul/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, Label, Select } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/misc'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/overlays'
import { ayah, search } from '@/routes'
import type { SiteSearchIndex } from '@/types/serializers'

type Options = { q: string; exact: boolean; across: boolean; script: string }

// The query string of a search: options at their default are left out, so a plain search has
// a plain URL.
function searchUrl({ q, exact, across, script }: Options, defaultScript: string, page = 1): string {
  const query: Record<string, string | number> = { q }
  if (exact) query.exact = '1'
  if (across) query.across = '1'
  if (script !== defaultScript) query.script = script
  if (page > 1) query.page = page
  return search({ query }).url
}

const EXAMPLES = [
  { q: 'الله', label: 'A word, any diacritics' },
  { q: 'مِن * ٱللَّهِ', label: 'Anything in between' },
  { q: '^قُلۡ', label: 'Ayahs that begin with' },
  { q: '2:255', label: 'An ayah by number' },
]

// /search: the Quran text search. Every option is in the URL; changing one once there is a query
// searches again, keeping the page where it is.
export default function SearchPage({
  query,
  exact,
  across,
  script,
  scripts,
  minQueryLength,
  font,
  results,
}: SiteSearchIndex) {
  const defaultScript = scripts[0]?.value ?? script
  const [options, setOptions] = React.useState<Options>({ q: query, exact, across, script })

  // A visit (back, an example, a page link) brings new props: the form follows them, during render
  // so it never shows the old values for a frame.
  const propsKey = JSON.stringify([query, exact, across, script])
  const [syncedKey, setSyncedKey] = React.useState(propsKey)
  if (syncedKey !== propsKey) {
    setSyncedKey(propsKey)
    setOptions({ q: query, exact, across, script })
  }

  const visit = (next: Options) => {
    router.get(searchUrl(next, defaultScript), {}, { preserveState: true, preserveScroll: next.q === query })
  }

  const change = (patch: Partial<Options>) => {
    const next = { ...options, ...patch }
    setOptions(next)
    if (next.q.trim().length >= minQueryLength) visit(next)
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    visit({ ...options, q: options.q.trim() })
  }

  const fontFamily = font ? `'${font.family}', var(--font-arabic)` : 'var(--font-arabic)'

  return (
    <SiteShell>
      {font && <FontFaces fonts={[font]} />}
      <Container className="max-w-4xl pt-12 pb-16">
        <PageHeader
          title="Search the Quran"
          description="Find ayahs in any script, with or without diacritics, by phrase, pattern, pasted passage or ayah number."
        />

        <form onSubmit={submit} role="search" className="mt-8 flex flex-col gap-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                name="q"
                aria-label="Search the Quran text"
                placeholder="Search the Quran text…"
                dir="auto"
                autoFocus={query === ''}
                value={options.q}
                onChange={(event) => setOptions({ ...options, q: event.target.value })}
                className="h-12 ps-11 text-lg"
                style={{ fontFamily: `var(--font-sans), ${fontFamily}` }}
              />
            </div>
            <Button type="submit" size="lg" className="h-12">
              Search
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <Label className="font-normal">
              <Checkbox checked={options.exact} onCheckedChange={(checked) => change({ exact: checked === true })} />
              Exact match (keep diacritics)
            </Label>
            <Label className="font-normal">
              <Checkbox checked={options.across} onCheckedChange={(checked) => change({ across: checked === true })} />
              Match across ayahs
            </Label>
            <Label className="font-normal">
              Show in
              <Select
                aria-label="Script"
                value={options.script}
                onChange={(event) => change({ script: event.target.value })}
              >
                {scripts.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Label>
            <SearchHelp />
          </div>
        </form>

        {results ? (
          <Results
            results={results}
            query={query}
            fontFamily={fontFamily}
            pageUrl={(page) => searchUrl({ q: query, exact, across, script }, defaultScript, page)}
          />
        ) : (
          <div className="mt-10 flex flex-col gap-4">
            <p className="text-muted-foreground">
              {query
                ? `Type at least ${minQueryLength} characters to search.`
                : 'Type a word, a phrase or an ayah number, or try one of these:'}
            </p>
            <ul className="flex flex-wrap gap-2">
              {EXAMPLES.map((example) => (
                <li key={example.q}>
                  <Link
                    href={searchUrl({ q: example.q, exact: false, across: false, script }, defaultScript)}
                    className="flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm transition-colors hover:bg-accent"
                  >
                    <span dir="auto" className="font-medium" style={{ fontFamily }}>
                      {example.q}
                    </span>
                    <span className="text-muted-foreground">{example.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Container>
    </SiteShell>
  )
}

function Results({
  results,
  query,
  fontFamily,
  pageUrl,
}: {
  results: NonNullable<SiteSearchIndex['results']>
  query: string
  fontFamily: string
  pageUrl: (page: number) => string
}) {
  const { ayahs, count, page, pages } = results

  if (count === 0) {
    return (
      <p className="mt-10 rounded-xl border p-6 text-muted-foreground">
        No ayahs found for “<span dir="auto">{query}</span>”. Untick <em>Exact match</em> or shorten the phrase to widen
        the search.
      </p>
    )
  }

  return (
    <section aria-label="Results" className="mt-10">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {count === 1 ? '1 ayah' : `${count.toLocaleString('en')} ayahs`}
        {pages > 1 && ` · page ${page} of ${pages}`}
      </p>
      <ol className="mt-4 flex flex-col gap-3">
        {ayahs.map((result) => (
          <li key={result.key} className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a href={ayah.show({ key: result.key }).url} className="text-sm font-semibold hover:underline">
                {result.key}
              </a>
              {result.matchedIn.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Matched in</span>
                  {result.matchedIn.map((label) => (
                    <Badge key={label} variant="secondary">
                      {label}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <p lang="ar" className="quran-text mt-3 text-3xl" style={{ fontFamily }}>
              {result.segments.map((segment, index) =>
                segment.match ? (
                  <mark key={index} className="rounded-sm bg-warning-subtle text-foreground">
                    {segment.text}
                  </mark>
                ) : (
                  <React.Fragment key={index}>{segment.text}</React.Fragment>
                ),
              )}
            </p>
          </li>
        ))}
      </ol>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3 text-sm">
          {page > 1 ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={pageUrl(page - 1)} rel="prev">
                <ChevronLeftIcon /> Previous
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground tabular-nums">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={pageUrl(page + 1)} rel="next">
                Next <ChevronRightIcon />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  )
}

const SYNTAX = [
  { input: 'دُونِ ٱللَّهِ', rtl: true, does: 'A phrase: ayahs with those words together.' },
  { input: 'مِن * ٱللَّهِ', rtl: true, does: '* matches any text in between.' },
  {
    input: 'مِن {2} ٱللَّهِ',
    rtl: true,
    does: '{2} needs exactly 2 words between. Also {>2}, {<2} and a range {2,4}.',
  },
  { input: '^قُلۡ', rtl: true, does: '^ at the start: ayahs that begin with the text.' },
  { input: 'صَٰدِقِينَ$', rtl: true, does: '$ at the end: ayahs that end with the text.' },
  { input: '1:2 · 1 2 · 1,2 · 1-2', rtl: false, does: 'Go to an ayah by surah and ayah number.' },
]

function SearchHelp() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="ms-auto">
          <CircleHelpIcon /> How search works
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>How search works</DialogTitle>
          <DialogDescription>
            Search ignores diacritics and small letter differences, so الله also finds ٱللَّه. Tick Exact match to find
            only the characters you typed, and Match across ayahs to paste a passage longer than one ayah.
          </DialogDescription>
        </DialogHeader>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1 pe-4 font-normal">You type</th>
              <th className="py-1 font-normal">What it does</th>
            </tr>
          </thead>
          <tbody className="align-top">
            {SYNTAX.map((row) => (
              <tr key={row.input} className="border-t">
                <td className="py-2 pe-4 whitespace-nowrap" dir={row.rtl ? 'rtl' : undefined}>
                  <code>{row.input}</code>
                </td>
                <td className="py-2">{row.does}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  )
}
