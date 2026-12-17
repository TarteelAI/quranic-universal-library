import { describe, expect, it } from 'vitest'

import {
  anomaliesJson,
  DEFAULT_CHECKS,
  findAnomalies,
  lineRatio,
  type LineStats,
  ratiosJson,
  shortLines,
} from './mushaf-checks'

const line = (number: number, wordCount: number, avgSpacing = 5, lineWidth = 500): LineStats => ({
  line: number,
  wordCount,
  avgSpacing,
  lineWidth,
})

describe('findAnomalies', () => {
  it('flags a line whose word count differs from a neighbour by at least the threshold', () => {
    const pages = [{ page: 3, lines: [line(1, 10), line(2, 5), line(3, 9)] }]
    expect(findAnomalies(pages, { ...DEFAULT_CHECKS, wordSpacing: null, lineWidth: null })).toEqual([
      {
        page: 3,
        lines: [
          { line: 1, issues: ['wordCount'] },
          { line: 2, issues: ['wordCount'] },
        ],
      },
    ])
  })

  it('needs more than the threshold for spacing and width', () => {
    // 10 and 20 apart is not enough; 10.5 and 20.5 is.
    const pages = [{ page: 1, lines: [line(1, 8, 5, 500), line(2, 8, 15, 520), line(3, 8, 25.5, 540.5)] }]
    expect(findAnomalies(pages, DEFAULT_CHECKS)).toEqual([
      {
        page: 1,
        lines: [
          { line: 2, issues: ['wordSpacing', 'lineWidth'] },
          { line: 3, issues: ['wordSpacing', 'lineWidth'] },
        ],
      },
    ])
  })

  it('skips checks that are off and pages with nothing found', () => {
    const pages = [{ page: 1, lines: [line(1, 1), line(2, 20)] }]
    expect(findAnomalies(pages, { wordCount: null, wordSpacing: null, lineWidth: null })).toEqual([])
    expect(findAnomalies([{ page: 4, lines: [line(1, 3)] }], DEFAULT_CHECKS)).toEqual([])
  })

  it('copies the old JSON shape', () => {
    expect(JSON.parse(anomaliesJson([{ page: 2, lines: [{ line: 4, issues: ['wordCount'] }] }]))).toEqual([
      { page: 2, lines: [4] },
    ])
  })
})

describe('line ratios', () => {
  it('compares pages 1 and 2 with 90% of their width', () => {
    expect(lineRatio(450, 500, 1)).toBe(1)
    expect(lineRatio(450, 500, 3)).toBe(0.9)
    expect(lineRatio(10, 0, 3)).toBe(0)
  })

  it('keeps only the lines under 1, as the old JSON', () => {
    const pages = [
      {
        page: 3,
        lines: [
          { line: 1, ratio: 1 },
          { line: 2, ratio: 0.8 },
        ],
      },
      { page: 4, lines: [{ line: 1, ratio: 1 }] },
    ]
    const short = shortLines(pages)
    expect(short).toEqual([{ page: 3, lines: [{ line: 2, ratio: 0.8 }] }])
    expect(JSON.parse(ratiosJson(short))).toEqual({ '3': { '2': 0.8 } })
  })
})
