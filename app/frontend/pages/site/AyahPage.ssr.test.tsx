// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'
import type { FontFiles, SiteAyahsShow } from '@/types/serializers'

import AyahPage from './AyahPage'

const font: FontFiles = {
  family: 'v4-tajweed-p1',
  perPage: true,
  sources: [{ url: 'https://cdn.example.test/fonts/p1.woff2', format: 'woff2' }],
}

describe('site/AyahPage on the server', () => {
  it('renders the ayah and a glyph script without browser globals', async () => {
    const props: SiteAyahsShow = {
      tab: 'ayah',
      tabs: ['ayah', 'translations'],
      ayah: {
        key: '1:1',
        number: 1,
        surah: 1,
        surahName: 'Al-Fatihah',
        surahTranslatedName: null,
        versesCount: 7,
        text: 'بِسۡمِ ٱللَّهِ ١',
        previousKey: null,
        nextKey: '1:2',
      },
      font: { family: 'qpc-hafs', perPage: false, sources: [] },
      surahs: [{ number: 1, name: 'Al-Fatihah', versesCount: 7 }],
      script: 'code_v4',
      scripts: [{ value: 'code_v4', label: 'QPC V4 Tajweed (page fonts)' }],
      text: {
        script: 'code_v4',
        rendering: 'glyph',
        colourPalette: true,
        text: null,
        imageUrl: null,
        glyphs: [{ text: 'ﭑ', font: 'v4-tajweed-p1' }],
        fonts: [font],
      },
      translations: null,
      tafsirs: null,
      words: null,
      theme: null,
      transliteration: null,
      topics: null,
      recitation: null,
    }
    const { body } = await renderPageOnServer(AyahPage, { props, url: '/ayah/1:1?script=code_v4' })

    expect(body).toContain('Ayah 1:1')
    expect(body).toContain("font-family:'v4-tajweed-p1'")
    expect(body).toContain('@font-palette-values')
  })
})
