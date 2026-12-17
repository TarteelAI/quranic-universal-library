// Line checks of the mushaf export (/exports/mushaf): find lines that look wrong next to their
// neighbours, and each line's width as a share of its page. The measuring (measure-mushaf.ts)
// reads the DOM; these functions only compare numbers, so they are tested without a browser.

export type LineStats = {
  line: number
  wordCount: number
  // Mean gap between consecutive words, in px.
  avgSpacing: number
  // Sum of the ayah containers' widths (else the words'), in px.
  lineWidth: number
}

export type PageStats = { page: number; lines: LineStats[] }

export type Check = 'wordCount' | 'wordSpacing' | 'lineWidth'

export const CHECK_LABELS: Record<Check, string> = {
  wordCount: 'Word count',
  wordSpacing: 'Word spacing',
  lineWidth: 'Line width',
}

// A check is on when its threshold is a number. The defaults are the old page's.
export type CheckOptions = Record<Check, number | null>

export const DEFAULT_CHECKS: CheckOptions = { wordCount: 5, wordSpacing: 10, lineWidth: 20 }

export type LineAnomaly = { line: number; issues: Check[] }

export type PageAnomalies = { page: number; lines: LineAnomaly[] }

function differs(value: number, neighbours: number[], threshold: number, inclusive: boolean): boolean {
  return neighbours.some((other) => {
    const diff = Math.abs(value - other)
    return inclusive ? diff >= threshold : diff > threshold
  })
}

// A line is flagged for a check when it differs from the line before or after it (on the same
// page, among the lines measured) by the threshold: at least the threshold for the word count,
// more than it for spacing and width, as the old page did.
export function findAnomalies(pages: PageStats[], options: CheckOptions): PageAnomalies[] {
  return pages
    .map(({ page, lines }) => ({
      page,
      lines: lines
        .map((stats, index) => {
          const neighbours = [lines[index - 1], lines[index + 1]].filter((other) => other !== undefined)
          const issues: Check[] = []
          if (
            options.wordCount !== null &&
            differs(
              stats.wordCount,
              neighbours.map((other) => other.wordCount),
              options.wordCount,
              true,
            )
          )
            issues.push('wordCount')
          if (
            options.wordSpacing !== null &&
            differs(
              stats.avgSpacing,
              neighbours.map((other) => other.avgSpacing),
              options.wordSpacing,
              false,
            )
          )
            issues.push('wordSpacing')
          if (
            options.lineWidth !== null &&
            differs(
              stats.lineWidth,
              neighbours.map((other) => other.lineWidth),
              options.lineWidth,
              false,
            )
          )
            issues.push('lineWidth')
          return { line: stats.line, issues }
        })
        .filter((line) => line.issues.length > 0)
        .sort((a, b) => a.line - b.line),
    }))
    .filter((page) => page.lines.length > 0)
}

export type PageRatios = { page: number; lines: { line: number; ratio: number }[] }

// Pages 1 and 2 of a mushaf are drawn narrower, inside their frame: their lines are compared with
// 90% of the page width.
export function pageWidthShare(page: number): number {
  return page === 1 || page === 2 ? 0.9 : 1
}

// Each line's width divided by its page's width, to two decimals.
export function lineRatio(lineWidth: number, pageWidth: number, page: number): number {
  const total = pageWidth * pageWidthShare(page)
  return total > 0 ? Math.round((lineWidth / total) * 100) / 100 : 0
}

// Only the lines narrower than the page (a ratio under 1), and the pages that have any.
export function shortLines(pages: PageRatios[]): PageRatios[] {
  return pages
    .map((page) => ({ page: page.page, lines: page.lines.filter((line) => line.ratio < 1) }))
    .filter((page) => page.lines.length > 0)
}

export function countLines(pages: { lines: unknown[] }[]): number {
  return pages.reduce((sum, page) => sum + page.lines.length, 0)
}

// What Copy JSON copies: the old page's shapes, so scripts that read them keep working.
export function anomaliesJson(pages: PageAnomalies[]): string {
  return JSON.stringify(
    pages.map((page) => ({ page: page.page, lines: page.lines.map((line) => line.line) })),
    null,
    2,
  )
}

export function ratiosJson(pages: PageRatios[]): string {
  return JSON.stringify(
    Object.fromEntries(
      pages.map((page) => [page.page, Object.fromEntries(page.lines.map((line) => [line.line, line.ratio]))]),
    ),
    null,
    2,
  )
}
