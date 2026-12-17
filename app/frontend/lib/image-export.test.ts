import { describe, expect, it } from 'vitest'

import { DEFAULT_COLOR, exportUrl, fileName, type Look, RANGE_LIMIT, rangeItems } from './image-export'

const look: Look = {
  wordScript: 'code_v4',
  ayahScript: 'text_qpc_hafs',
  outlineFont: '',
  fontSize: 64,
  color: DEFAULT_COLOR,
  maxWidth: 800,
  padding: 0,
}

function query(url: string) {
  const parsed = new URL(url, 'http://localhost')
  return { path: parsed.pathname, params: Object.fromEntries(parsed.searchParams) }
}

describe('exportUrl', () => {
  it('loads the bare word page with its script and size', () => {
    expect(query(exportUrl({ kind: 'word', surah: 2, ayah: 255, word: 3 }, look))).toEqual({
      path: '/exports/word',
      params: { bare: '1', font_size: '64', word: '2:255:3', script: 'code_v4' },
    })
  })

  it('adds the colour, padding and max width of an ayah', () => {
    const url = exportUrl(
      { kind: 'ayah', surah: 1, ayah: 2 },
      { ...look, color: '#1E3A8A', padding: 12, maxWidth: 600 },
    )
    expect(query(url)).toEqual({
      path: '/exports/ayah',
      params: {
        bare: '1',
        color: '#1E3A8A',
        padding: '12',
        font_size: '64',
        ayah: '1:2',
        script: 'text_qpc_hafs',
        max_width: '600',
      },
    })
  })

  it('names the mushaf, the page and an outline font, and no size', () => {
    expect(
      query(exportUrl({ kind: 'mushaf_page', mushafId: 19, page: 3 }, { ...look, outlineFont: 'qpc-dotted' })),
    ).toEqual({
      path: '/exports/mushaf_page',
      params: { bare: '1', mushaf_id: '19', page_number: '3', font: 'qpc-dotted' },
    })
  })
})

describe('rangeItems', () => {
  it('counts the words of one ayah, either way', () => {
    expect(
      rangeItems({ kind: 'word', surah: 1, ayah: 1, word: 2 }, 4).map((item) => item.kind === 'word' && item.word),
    ).toEqual([2, 3, 4])
    expect(rangeItems({ kind: 'ayah', surah: 1, ayah: 3 }, 1).map((item) => item.kind === 'ayah' && item.ayah)).toEqual(
      [3, 2, 1],
    )
  })

  it('holds at most RANGE_LIMIT pages', () => {
    expect(rangeItems({ kind: 'mushaf_page', mushafId: 1, page: 1 }, 5000)).toHaveLength(RANGE_LIMIT)
  })
})

describe('fileName', () => {
  it('is one name for a single picture and a path inside a zip', () => {
    expect(fileName('ayah/code_v4/2/255', 'png', true)).toBe('ayah_code_v4_2_255.png')
    expect(fileName('ayah/code_v4/2/255', 'jpg', false)).toBe('ayah/code_v4/2/255.jpg')
    expect(fileName('', 'webp', true)).toBe('export.webp')
  })
})
