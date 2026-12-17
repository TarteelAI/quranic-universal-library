// Props of the export pages (/exports/*) for their tests.
import type {
  AyahsText,
  ExportsMushafPages,
  ExportsPagesAyah,
  ExportsPagesImages,
  ExportsPagesIndex,
  ExportsPagesMushaf,
  ExportsPagesMushafPage,
  ExportsPagesWord,
  FontFiles,
} from '@/types/serializers'

export const pageFont: FontFiles = {
  family: 'v1-p2',
  perPage: true,
  sources: [{ url: 'https://cdn.example.test/fonts/p2.woff2', format: 'woff2' }],
}

const decoration = (family: string): FontFiles => ({
  family,
  perPage: false,
  sources: [{ url: `https://cdn.example.test/fonts/${family}.woff2`, format: 'woff2' }],
})

export const glyphText: AyahsText = {
  script: 'code_v1',
  rendering: 'glyph',
  colourPalette: false,
  text: null,
  imageUrl: null,
  glyphs: [{ text: 'ﭑ', font: 'v1-p1' }],
  fonts: [{ ...pageFont, family: 'v1-p1' }],
}

const scripts = [
  { value: 'code_v1', label: 'QPC V1 (page fonts)' },
  { value: 'text_qpc_hafs', label: 'QPC Hafs' },
]

export const wordProps: ExportsPagesWord = {
  key: '1:1:2',
  location: '1:1:2',
  previousKey: '1:1:1',
  nextKey: '1:1:3',
  fileName: 'word/code_v1/1/1/2',
  fontSize: 36,
  color: null,
  maxWidth: 800,
  padding: 0,
  cssClass: '',
  script: 'code_v1',
  scripts,
  text: glyphText,
}

export const ayahProps: ExportsPagesAyah = {
  key: '1:1',
  verseKey: '1:1',
  previousKey: null,
  nextKey: '1:2',
  fileName: 'ayah/text_qpc_hafs/1/1',
  fontSize: 48,
  color: '#1e3a8a',
  maxWidth: 600,
  padding: 12,
  cssClass: '',
  script: 'text_qpc_hafs',
  scripts,
  text: {
    script: 'text_qpc_hafs',
    rendering: 'text',
    colourPalette: false,
    text: 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ ١',
    imageUrl: null,
    glyphs: [],
    fonts: [decoration('qpc-hafs')],
  },
}

const word = (id: number, location: string, position: number, charTypeName = 'word') => ({
  id,
  wordId: id + 1000,
  location,
  verseKey: location.split(':').slice(0, 2).join(':'),
  position,
  positionInPage: id,
  charTypeName,
  cssClass: null,
  text: `w${id}`,
  imageUrl: null,
})

export const mushafPages: ExportsMushafPages = {
  mushaf: { id: 2, name: 'QPC V1', fontCode: 'v1', pagesCount: 604, linesPerPage: 15 },
  rendering: 'font',
  colourPalette: false,
  fonts: [pageFont],
  surahHeaderFont: decoration('quran-common'),
  surahNameFont: decoration('surah-name-v4'),
  bismillahFont: decoration('bismillah'),
  mushafs: [
    { id: 2, name: 'QPC V1' },
    { id: 19, name: 'QPC V4 Tajweed' },
  ],
  pages: [
    {
      number: 2,
      font: 'v1-p2',
      lines: [
        { number: 1, centered: true, surahNumber: 2, bismillah: false, ayahs: [] },
        { number: 2, centered: true, surahNumber: null, bismillah: true, ayahs: [] },
        {
          number: 3,
          centered: false,
          surahNumber: null,
          bismillah: false,
          ayahs: [
            { verseId: 8, words: [word(1, '2:1:1', 1), word(2, '2:1:2', 2, 'end')] },
            { verseId: 9, words: [word(3, '2:2:1', 1)] },
          ],
        },
      ],
    },
  ],
}

export const mushafPageProps: ExportsPagesMushafPage = {
  fileName: 'mushaf/2/2',
  cssClass: 'tracing-mushaf',
  pageNumber: 2,
  outlineFont: null,
  color: null,
  padding: 0,
  pages: mushafPages,
}

export const mushafProps: ExportsPagesMushaf = {
  fileName: 'mushaf/2/1',
  cssClass: '',
  page: 1,
  perPage: 100,
  pageCount: 7,
  outlineFont: null,
  pages: mushafPages,
}

export const indexProps: ExportsPagesIndex = {
  wordScripts: [
    { value: 'code_v1', label: 'QPC V1' },
    { value: 'text_qpc_hafs', label: 'QPC Hafs' },
  ],
  ayahScripts: [
    { value: 'code_v1', label: 'QPC V1' },
    { value: 'text_qpc_hafs', label: 'QPC Hafs' },
    { value: 'image', label: 'Image' },
  ],
  mushafs: [
    { id: 1, name: 'KFGQPC V2', pagesCount: 604 },
    { id: 6, name: 'Indopak 16 lines', pagesCount: 548 },
  ],
  outlineFonts: ['qpc-dotted', 'qpc-outline'],
}

export const imagesProps: ExportsPagesImages = {
  kind: 'ayah',
  wordScripts: indexProps.wordScripts,
  ayahScripts: indexProps.ayahScripts,
  mushafs: indexProps.mushafs,
  outlineFonts: indexProps.outlineFonts,
  surahs: [
    { id: 1, name: 'Al-Fatihah', words: [4, 4, 2, 3, 4, 3, 9] },
    { id: 2, name: 'Al-Baqarah', words: [1, 7, 6] },
  ],
}
