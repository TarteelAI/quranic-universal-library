import { lineRatio, type PageRatios, type PageStats } from './mushaf-checks'

const SKIPPED = ['line--center', 'line--surah-name', 'line--bismillah']

function pageNumber(page: Element): number {
  return Number.parseInt(page.id.replace('page-', ''), 10)
}

function lineNumber(line: Element): number {
  return Number.parseInt((line.parentElement as HTMLElement | null)?.dataset.line ?? '0', 10)
}

function widthOf(elements: Iterable<Element>): number {
  let width = 0
  for (const element of elements) width += element.getBoundingClientRect().width
  return width
}

// Either order: in a right-to-left line the next word is usually on the left.
export function gapBetween(a: Pick<DOMRect, 'left' | 'right'>, b: Pick<DOMRect, 'left' | 'right'>): number {
  return Math.max(a.left, b.left) - Math.min(a.right, b.right)
}

export function measureLines(root: ParentNode): PageStats[] {
  return [...root.querySelectorAll('.page')].map((page) => ({
    page: pageNumber(page),
    lines: [...page.querySelectorAll('.line')]
      .filter((line) => !SKIPPED.some((name) => line.classList.contains(name)))
      .flatMap((line) => {
        const rects = [...line.querySelectorAll('.char')].map((word) => word.getBoundingClientRect())
        if (rects.length === 0) return []
        const ayahs = line.querySelectorAll('.ayah-container')
        const lineWidth = ayahs.length > 0 ? widthOf(ayahs) : rects.reduce((sum, rect) => sum + rect.width, 0)
        const gaps = rects.slice(1).map((rect, index) => gapBetween(rects[index], rect))
        const avgSpacing = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0
        return [{ line: lineNumber(line), wordCount: rects.length, avgSpacing, lineWidth }]
      }),
  }))
}

export function measureRatios(root: ParentNode): PageRatios[] {
  return [...root.querySelectorAll('.page')]
    .map((page) => {
      const number = pageNumber(page)
      const width = page.getBoundingClientRect().width
      return {
        page: number,
        lines: [...page.querySelectorAll<HTMLElement>('.line-container')].flatMap((line) => {
          const ayahs = line.querySelectorAll('.ayah-container')
          if (ayahs.length === 0) return []
          return [
            { line: Number.parseInt(line.dataset.line ?? '0', 10), ratio: lineRatio(widthOf(ayahs), width, number) },
          ]
        }),
      }
    })
    .filter((page) => page.lines.length > 0)
}
