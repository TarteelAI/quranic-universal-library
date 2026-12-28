import { useState } from 'react'

import { CopyButton } from '@/components/qul/copy-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { measureLines, measureRatios } from '@/lib/measure-mushaf'
import {
  anomaliesJson,
  CHECK_LABELS,
  type Check,
  type CheckOptions,
  countLines,
  DEFAULT_CHECKS,
  findAnomalies,
  type PageAnomalies,
  type PageRatios,
  ratiosJson,
  shortLines,
} from '@/lib/mushaf-checks'

type Results = { kind: 'anomalies'; pages: PageAnomalies[] } | { kind: 'ratios'; pages: PageRatios[] }

const CHECKS: Check[] = ['wordCount', 'wordSpacing', 'lineWidth']

// The lines to mark on each page for the results shown.
// The lines to outline on the pages: every anomaly, and the lines narrower than their page.
export function flaggedLines(results: Results | null): Record<number, number[]> {
  if (!results) return {}
  const pages = results.kind === 'ratios' ? shortLines(results.pages) : results.pages
  return Object.fromEntries(pages.map((page) => [page.page, page.lines.map((line) => line.line)]))
}

function scrollToPage(page: number) {
  document.getElementById(`page-${page}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// The line checks of /exports/mushaf: lines whose word count, word spacing or width differs from
// their neighbours', and each line's width against its page. Both measure the pages as drawn,
// once every font has loaded.
export function LineChecks({
  justified,
  onJustifiedChange,
  results,
  onResults,
}: {
  justified: boolean
  onJustifiedChange: (justified: boolean) => void
  results: Results | null
  onResults: (results: Results | null) => void
}) {
  const [options, setOptions] = useState<Record<Check, { on: boolean; value: string }>>(() => ({
    wordCount: { on: true, value: String(DEFAULT_CHECKS.wordCount) },
    wordSpacing: { on: true, value: String(DEFAULT_CHECKS.wordSpacing) },
    lineWidth: { on: true, value: String(DEFAULT_CHECKS.lineWidth) },
  }))
  const [onlyShort, setOnlyShort] = useState(false)
  const [busy, setBusy] = useState(false)

  const checkOptions = (): CheckOptions =>
    Object.fromEntries(
      CHECKS.map((check) => {
        const value = Number.parseFloat(options[check].value)
        return [check, options[check].on ? (Number.isFinite(value) ? value : DEFAULT_CHECKS[check]) : null]
      }),
    ) as CheckOptions

  const measure = async (run: (content: HTMLElement) => Results) => {
    const content = document.getElementById('content')
    if (!content) return
    setBusy(true)
    await document.fonts?.ready
    onResults(run(content))
    setBusy(false)
  }

  const shown: Results | null =
    results?.kind === 'ratios' && onlyShort ? { kind: 'ratios', pages: shortLines(results.pages) } : results

  return (
    <aside className="export-toolbar fixed right-4 bottom-4 z-20 flex max-h-[70vh] w-80 flex-col gap-3 overflow-y-auto rounded-xl border bg-background p-4 font-sans text-sm shadow-lg">
      <h2 className="font-semibold">Line checks</h2>
      <div className="flex flex-col gap-2">
        {CHECKS.map((check) => (
          <div key={check} className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={options[check].on}
                onChange={(event) =>
                  setOptions({ ...options, [check]: { ...options[check], on: event.target.checked } })
                }
              />
              {CHECK_LABELS[check]}
            </label>
            <Input
              aria-label={`${CHECK_LABELS[check]} threshold`}
              className="h-8 w-20"
              inputMode="decimal"
              value={options[check].value}
              disabled={!options[check].on}
              onChange={(event) =>
                setOptions({ ...options, [check]: { ...options[check], value: event.target.value } })
              }
            />
          </div>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!justified} onChange={(event) => onJustifiedChange(!event.target.checked)} />
          Turn off justification
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={() =>
            measure((content) => ({ kind: 'anomalies', pages: findAnomalies(measureLines(content), checkOptions()) }))
          }
        >
          Find anomalies
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => measure((content) => ({ kind: 'ratios', pages: measureRatios(content) }))}
        >
          Line width ratios
        </Button>
      </div>
      {shown && (
        <section className="flex flex-col gap-2 border-t pt-3" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <span>
              {shown.kind === 'anomalies' ? 'Anomalies' : 'Ratios'}: {countLines(shown.pages)} lines on{' '}
              {shown.pages.length} pages
            </span>
            <CopyButton
              label="Copy JSON"
              text={() => (shown.kind === 'anomalies' ? anomaliesJson(shown.pages) : ratiosJson(shown.pages))}
            />
          </div>
          {results?.kind === 'ratios' && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={onlyShort} onChange={(event) => setOnlyShort(event.target.checked)} />
              Only lines with a ratio under 1
            </label>
          )}
          {shown.pages.length === 0 ? (
            <p className="text-muted-foreground">Nothing found on these pages.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {shown.pages.map((page) => (
                <li key={page.page}>
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-1 text-left hover:bg-muted"
                    onClick={() => scrollToPage(page.page)}
                  >
                    <span className="font-medium">Page {page.page}</span>{' '}
                    <span className="text-muted-foreground">
                      {shown.kind === 'anomalies'
                        ? (page as PageAnomalies).lines
                            .map(
                              (line) => `L${line.line} (${line.issues.map((issue) => CHECK_LABELS[issue]).join(', ')})`,
                            )
                            .join('; ')
                        : (page as PageRatios).lines.map((line) => `L${line.line}: ${line.ratio}`).join(', ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="ghost" onClick={() => onResults(null)}>
            Clear
          </Button>
        </section>
      )}
    </aside>
  )
}

export type { Results }
