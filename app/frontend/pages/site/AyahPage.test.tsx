import { router } from '@inertiajs/react'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'
import type { FontFiles, SiteAyahsShow } from '@/types/serializers'

import AyahPage from './AyahPage'

const font: FontFiles = {
  family: 'qpc-hafs',
  perPage: false,
  sources: [{ url: 'https://cdn.example.test/fonts/hafs.woff2', format: 'woff2' }],
}

const choices = [
  { id: 131, name: 'Clear Quran', language: 'English' },
  { id: 97, name: 'Tafheem', language: 'Urdu' },
]

const base: SiteAyahsShow = {
  tab: 'ayah',
  tabs: ['ayah', 'translations', 'tafsirs', 'words', 'theme', 'transliteration', 'topics', 'recitation'],
  ayah: {
    key: '1:2',
    number: 2,
    surah: 1,
    surahName: 'Al-Fatihah',
    surahTranslatedName: 'The Opener',
    versesCount: 7,
    text: 'ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ ٢',
    previousKey: '1:1',
    nextKey: '1:3',
  },
  font,
  surahs: [
    { number: 1, name: 'Al-Fatihah', versesCount: 7 },
    { number: 2, name: 'Al-Baqarah', versesCount: 286 },
  ],
  script: 'text_qpc_hafs',
  scripts: [
    { value: 'text_qpc_hafs', label: 'QPC Hafs' },
    { value: 'code_v4', label: 'QPC V4 Tajweed (page fonts)' },
  ],
  text: {
    script: 'text_qpc_hafs',
    rendering: 'text',
    colourPalette: false,
    text: 'ٱلۡحَمۡدُ',
    imageUrl: null,
    glyphs: [],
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

afterEach(() => vi.restoreAllMocks())

describe('site/AyahPage', () => {
  it('shows the ayah, its neighbours and the Ayah tab', () => {
    renderPage(AyahPage, { props: base, url: '/ayah/1:2' })

    expect(screen.getByRole('heading', { level: 1, name: 'Ayah 1:2' })).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: 'Ayahs' })
    expect(
      within(nav)
        .getByRole('link', { name: /Previous · 1:1/ })
        .getAttribute('href'),
    ).toBe('/ayah/1:1')
    expect(
      within(nav)
        .getByRole('link', { name: /Next · 1:3/ })
        .getAttribute('href'),
    ).toBe('/ayah/1:3')
    expect(screen.getByRole('tab', { name: 'Ayah' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByLabelText('Script')).toBeTruthy()
  })

  it('reloads only the prop of the tab it opens, keeping the choices in the URL', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(AyahPage, { props: base, url: '/ayah/1:2?translations=97' })

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tafsirs' }))

    expect(get).toHaveBeenCalledWith(
      '/ayah/1:2?translations=97&tab=tafsirs',
      {},
      expect.objectContaining({ only: ['tafsirs', 'tab', 'script'], preserveState: true }),
    )
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
  })

  it('changes the script with a reload of the text', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(AyahPage, { props: base, url: '/ayah/1:2' })

    fireEvent.change(screen.getByLabelText('Script'), { target: { value: 'code_v4' } })

    expect(get).toHaveBeenCalledWith(
      '/ayah/1:2?script=code_v4',
      {},
      expect.objectContaining({ only: ['text', 'tab', 'script'] }),
    )
  })

  it('lists the chosen translations with footnotes and adds another', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    const props: SiteAyahsShow = {
      ...base,
      tab: 'translations',
      translations: {
        selected: [131],
        choices,
        entries: [
          {
            id: 131,
            name: 'Clear Quran',
            locale: { code: 'en', direction: 'ltr' },
            html: 'All praise is for Allah<sup>1</sup>',
            footnotes: [{ id: 5, text: 'A note.' }],
          },
        ],
      },
    }
    renderPage(AyahPage, { props, url: '/ayah/1:2?tab=translations' })

    expect(screen.getByText('All praise is for Allah')).toBeTruthy()
    expect(screen.getByText('A note.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Add a translation'), { target: { value: '97' } })
    expect(get).toHaveBeenCalledWith(
      '/ayah/1:2?tab=translations&translations=131%2C97',
      {},
      expect.objectContaining({ only: ['translations', 'tab', 'script'] }),
    )
  })

  it('shows each word with its translation, and says when no theme covers the ayah', () => {
    const words: SiteAyahsShow = {
      ...base,
      tab: 'words',
      words: {
        selected: [131],
        choices,
        rows: [{ position: 1, location: '1:2:1', arabic: 'ٱلۡحَمۡدُ', translation: 'All praise' }],
      },
    }
    const { unmount } = renderPage(AyahPage, { props: words, url: '/ayah/1:2?tab=words' })
    expect(screen.getByText('All praise')).toBeTruthy()
    expect(screen.getByText('1:2:1')).toBeTruthy()
    unmount()

    renderPage(AyahPage, { props: { ...base, tab: 'theme', theme: { theme: null } }, url: '/ayah/1:2?tab=theme' })
    expect(screen.getByText('No theme covers this ayah yet.')).toBeTruthy()
  })

  it('plays the recitation and makes each timed word a button', () => {
    const props: SiteAyahsShow = {
      ...base,
      tab: 'recitation',
      recitation: {
        selected: [7],
        choices: [{ id: 7, name: 'Mishari', language: null }],
        audio: {
          granularity: 'surah',
          url: 'https://audio.example.test/001.mp3',
          from: 6000,
          to: 12000,
          hafs: true,
          riwayah: null,
          words: [{ position: 1, from: 6000, to: 7000 }],
          ayahWords: [
            { position: 1, text: 'ٱلۡحَمۡدُ' },
            { position: 2, text: 'لِلَّهِ' },
          ],
        },
      },
    }
    renderPage(AyahPage, { props, url: '/ayah/1:2?tab=recitation' })

    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'ٱلۡحَمۡدُ' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'لِلَّهِ' })).toBeNull()
    expect(screen.getByText('لِلَّهِ')).toBeTruthy()
    expect(screen.getByText('From the surah file')).toBeTruthy()
  })

  it('plays a recording in another riwayah without the words, and says why', () => {
    const props: SiteAyahsShow = {
      ...base,
      tab: 'recitation',
      recitation: {
        selected: [7],
        choices: [{ id: 7, name: 'A reciter', language: null }],
        audio: {
          granularity: 'surah',
          url: 'https://audio.example.test/001.mp3',
          from: 6000,
          to: 12000,
          hafs: false,
          riwayah: 'Warsh',
          words: [],
          ayahWords: [],
        },
      },
    }
    renderPage(AyahPage, { props, url: '/ayah/1:2?tab=recitation' })

    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy()
    expect(screen.getByText(/Recited in Warsh/)).toBeTruthy()
    expect(screen.queryByText(/no word times/)).toBeNull()
  })

  it('pairs times with words by position, not by splitting the ayah text', () => {
    // The ayah text has a token that is no word row; the buttons follow the word rows.
    const props: SiteAyahsShow = {
      ...base,
      ayah: { ...base.ayah, text: '۞ يَسۡـَٔلُونَكَ عَنِ' },
      tab: 'recitation',
      recitation: {
        selected: [7],
        choices: [{ id: 7, name: 'Mishari', language: null }],
        audio: {
          granularity: 'ayah',
          url: 'https://audio.example.test/002189.mp3',
          from: null,
          to: null,
          hafs: true,
          riwayah: null,
          words: [{ position: 2, from: 900, to: 1500 }],
          ayahWords: [
            { position: 1, text: 'يَسۡـَٔلُونَكَ' },
            { position: 2, text: 'عَنِ' },
          ],
        },
      },
    }
    renderPage(AyahPage, { props, url: '/ayah/2:189?tab=recitation' })

    expect(screen.getByRole('button', { name: 'عَنِ' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'يَسۡـَٔلُونَكَ' })).toBeNull()
    expect(screen.queryByText('۞')).toBeNull()
  })

  it('sets the start again once the audio has its metadata', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const props: SiteAyahsShow = {
      ...base,
      tab: 'recitation',
      recitation: {
        selected: [7],
        choices: [{ id: 7, name: 'Mishari', language: null }],
        audio: {
          granularity: 'surah',
          url: 'https://audio.example.test/001.mp3',
          from: 6000,
          to: 12000,
          hafs: true,
          riwayah: null,
          words: [],
          ayahWords: [{ position: 1, text: 'ٱلۡحَمۡدُ' }],
        },
      },
    }
    const { container } = renderPage(AyahPage, { props, url: '/ayah/1:2?tab=recitation' })
    const media = container.querySelector('audio')!

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    media.currentTime = 0
    fireEvent(media, new Event('loadedmetadata'))
    expect(media.currentTime).toBe(6)
  })

  it('shows Copy again when the script changes after a copy', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    })
    renderPage(AyahPage, { props: base, url: '/ayah/1:2' })

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy()

    await act(async () => {
      router.replace({
        preserveState: true,
        props: (props) => ({
          ...props,
          script: 'text_uthmani',
          text: { ...props.text!, script: 'text_uthmani', text: 'ٱلْحَمْدُ' },
        }),
      })
    })
    expect(await screen.findByText('ٱلْحَمْدُ')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy()
  })
})
