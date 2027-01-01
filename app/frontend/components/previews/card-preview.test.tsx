import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ResourceCard } from '@/components/qul/resource-card'
import {
  cardAyahRecitationPreview,
  cardRecordsPreview,
  cardWarshRecitationPreview,
  cardFontPreview,
  cardLayoutPreview,
  cardLetterRecitationPreview,
  cardRecitationPreview,
  cardScriptPreview,
  cardTextPreview,
  cardV4FontPreview,
} from '@/test/previews'

import { CardPreview, type CardPreviewKind, cardPreviewUrl } from './card-preview'

// An IntersectionObserver the test moves on screen.
let observers: { callback: IntersectionObserverCallback; elements: Element[] }[] = []
class TestObserver {
  constructor(callback: IntersectionObserverCallback) {
    observers.push({ callback, elements: this.elements })
  }
  elements: Element[] = []
  observe(element: Element) {
    this.elements.push(element)
  }
  disconnect() {}
}

function scrollOnScreen() {
  act(() => {
    for (const { callback, elements } of observers) {
      callback(
        elements.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
        {} as IntersectionObserver,
      )
    }
  })
}

function respond(body: unknown, status = 200) {
  const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

// The page's font set: `load` answers each font load (every font loads by default); returns the
// families of the faces added to it.
function fontSet(load: (font: string) => Promise<unknown[]> = () => Promise.resolve([{}])) {
  const families: string[] = []
  const add = (face: { family: string }) => families.push(face.family)
  Object.defineProperty(document, 'fonts', { value: { add, delete() {}, load }, configurable: true })
  return families
}

function css() {
  return Array.from(document.querySelectorAll('style'))
    .map((style) => style.innerHTML)
    .join('\n')
}

function card(kind: CardPreviewKind) {
  return (
    <ResourceCard
      title="Sahih International"
      href="/resources/translation/sahih-international"
      category="translation"
      preview={<CardPreview kind={kind} url="/resources/translation/sahih-international/preview" />}
    />
  )
}

describe('cardPreviewUrl', () => {
  it("names the preview's version, which lets shared caches keep it", () => {
    const card = { type: 'translation', toParam: 'sahih-international' }
    expect(cardPreviewUrl({ ...card, previewVersion: '0123456789ab' })).toBe(
      '/resources/translation/sahih-international/preview?v=0123456789ab',
    )
    expect(cardPreviewUrl({ ...card, previewVersion: null })).toBe('/resources/translation/sahih-international/preview')
  })
})

describe('CardPreview', () => {
  beforeEach(() => {
    observers = []
    vi.stubGlobal('IntersectionObserver', TestObserver)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('requests nothing and adds no font until the card is on screen', async () => {
    const families = fontSet()
    const fetch = respond(cardLayoutPreview)
    render(card('layout'))

    expect(screen.getByTestId('card-preview').dataset.state).toBe('waiting')
    expect(fetch).not.toHaveBeenCalled()
    expect(families).toEqual([])

    scrollOnScreen()
    await waitFor(() => expect(screen.getByTestId('card-preview').dataset.state).toBe('loaded'))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/resources/translation/sahih-international/preview', expect.anything())
    expect(families).toContain('v2-p2')
    expect(css()).not.toContain('@font-face')
  })

  it('shows a skeleton of the final size until the preview and every font it draws in have loaded, then all of it', async () => {
    const pending: (() => void)[] = []
    fontSet(() => new Promise((resolve) => pending.push(() => resolve([{}]))))
    respond(cardLayoutPreview)
    render(card('layout'))
    scrollOnScreen()

    const well = screen.getByTestId('card-preview')
    await waitFor(() => expect(pending.length).toBeGreaterThan(1))
    // One font in, the others still loading: still the skeleton.
    await act(async () => pending.shift()!())
    expect(well.dataset.state).toBe('loading')
    expect(well.getAttribute('aria-busy')).toBe('true')
    expect(well.className).toContain('motion-safe:animate-pulse')
    expect(well.querySelector('[data-line]')).toBeNull()
    expect(well.firstElementChild!.className).toBe('h-56')

    await act(async () => pending.forEach((resolve) => resolve()))
    await waitFor(() => expect(well.dataset.state).toBe('loaded'))
    expect(well.querySelectorAll('[data-line]')).toHaveLength(3)
    expect(well.className).not.toContain('animate-pulse')
    expect(well.firstElementChild!.className).toBe('h-56')
  })

  it('adds a font that several cards draw in to the page once', async () => {
    const families = fontSet()
    // A family no other test adds.
    const textFont = { ...cardLayoutPreview.page.textFont!, family: 'shared-p1' }
    respond({ ...cardLayoutPreview, page: { ...cardLayoutPreview.page, textFont } })
    render(
      <>
        <CardPreview kind="layout" url="/resources/mushaf-layout/a/preview" />
        <CardPreview kind="layout" url="/resources/mushaf-layout/b/preview" />
      </>,
    )
    scrollOnScreen()
    await waitFor(() =>
      expect(screen.getAllByTestId('card-preview').map((well) => well.dataset.state)).toEqual(['loaded', 'loaded']),
    )
    expect(families.filter((family) => family === 'shared-p1')).toHaveLength(1)
    expect(new Set(families).size).toBe(families.length)
  })

  it('says there is no preview, in the same place and size, when a font cannot be loaded', async () => {
    fontSet(() => Promise.reject(new Error('NetworkError')))
    respond(cardFontPreview)
    render(card('font'))
    scrollOnScreen()

    const well = screen.getByTestId('card-preview')
    await waitFor(() => expect(well.dataset.state).toBe('empty'))
    expect(well.textContent).toBe('No preview')
    expect(screen.queryByText(cardFontPreview.text)).toBeNull()
    expect(well.firstElementChild!.className).toBe('h-15')
  })

  it('takes a font that failed off the page, so the next card that needs it tries again', async () => {
    const added: string[] = []
    const removed: string[] = []
    Object.defineProperty(document, 'fonts', {
      value: {
        add: (face: { family: string }) => added.push(face.family),
        delete: (face: { family: string }) => removed.push(face.family),
        load: () => Promise.reject(new Error('NetworkError')),
      },
      configurable: true,
    })
    // Every face fails to load.
    vi.stubGlobal(
      'FontFace',
      class {
        loaded: Promise<unknown>
        constructor(public family: string) {
          this.loaded = Promise.reject(new Error('NetworkError'))
          this.loaded.catch(() => {})
        }
      },
    )
    const font = { ...cardFontPreview, font: { ...cardFontPreview.font, family: 'retried-font' } }
    respond(font)
    const { unmount } = render(card('font'))
    scrollOnScreen()
    await waitFor(() => expect(screen.getByTestId('card-preview').dataset.state).toBe('empty'))
    expect(added).toEqual(['retried-font'])
    expect(removed).toEqual(['retried-font'])
    unmount()

    respond(font)
    render(card('font'))
    scrollOnScreen()
    await waitFor(() => expect(screen.getByTestId('card-preview').dataset.state).toBe('empty'))
    expect(added).toEqual(['retried-font', 'retried-font'])
  })

  it('draws a layout thumbnail in the page font', async () => {
    respond(cardLayoutPreview)
    render(card('layout'))
    scrollOnScreen()

    const well = await screen.findByTestId('card-preview')
    await waitFor(() => expect(well.querySelectorAll('[data-line]')).toHaveLength(3))
    expect(well.querySelector<HTMLElement>('[dir="rtl"]')?.style.fontFamily).toBe('"v2-p2"')
  })

  it('plays a recitation only when asked, and loads no audio before that', async () => {
    respond(cardRecitationPreview)
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    render(card('recitation'))
    scrollOnScreen()

    const button = await screen.findByRole('button', { name: 'Play Surah Al-Fatihah' })
    const audio = document.querySelector('audio')!
    expect(audio.getAttribute('src')).toBeNull()
    expect(audio.getAttribute('preload')).toBe('none')

    fireEvent.click(button)
    expect(audio.getAttribute('src')).toBe(cardRecitationPreview.tracks[0])
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('plays an ayah-by-ayah recitation one ayah after the other', async () => {
    respond(cardAyahRecitationPreview)
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    render(card('recitation'))
    scrollOnScreen()

    fireEvent.click(await screen.findByRole('button', { name: 'Play Surah Al-Fatihah' }))
    const audio = document.querySelector('audio')!
    expect(audio.getAttribute('src')).toBe(cardAyahRecitationPreview.tracks[0])
    fireEvent.ended(audio)
    expect(audio.getAttribute('src')).toBe(cardAyahRecitationPreview.tracks[1])
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('lights the words of a recitation as it plays, and pauses it when another one starts', async () => {
    fontSet()
    respond(cardRecitationPreview)
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('play'))
      return Promise.resolve()
    })
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('pause'))
    })
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockReturnValue(5)
    render(
      <>
        {card('recitation')}
        {card('recitation')}
      </>,
    )
    scrollOnScreen()
    const buttons = await screen.findAllByRole('button', { name: 'Play Surah Al-Fatihah' })
    const wells = screen.getAllByTestId('recitation-card')

    fireEvent.click(buttons[0])
    act(() => vi.advanceTimersToNextFrame())
    expect(wells[0].querySelector('[data-lit]')?.textContent).toBe('ٱلْحَمْدُ')
    expect(wells[0].textContent).toContain('Ayah 1:2')
    expect(wells[1].querySelector('[data-lit]')).toBeNull()

    fireEvent.click(buttons[1])
    expect(pause).toHaveBeenCalledTimes(1)
    expect(wells.map((well) => well.dataset.playing)).toEqual(['false', 'true'])
    vi.useRealTimers()
  })

  it('offers Letters, the first choice, and Words on a recitation with letter timings alone', async () => {
    fontSet()
    respond(cardLetterRecitationPreview)
    const { unmount } = render(card('recitation'))
    scrollOnScreen()

    const group = await screen.findByRole('group', { name: 'Highlight' })
    const pressed = () => Array.from(group.children, (button) => [button.textContent, button.ariaPressed])
    expect(pressed()).toEqual([
      ['Letters', 'true'],
      ['Words', 'false'],
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Words' }))
    expect(pressed()).toEqual([
      ['Letters', 'false'],
      ['Words', 'true'],
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Letters' }))
    unmount()

    observers = []
    respond(cardRecitationPreview)
    render(card('recitation'))
    scrollOnScreen()
    await screen.findByRole('button', { name: 'Play Surah Al-Fatihah' })
    expect(screen.queryByRole('group', { name: 'Highlight' })).toBeNull()
  })

  it('shows no Hafs words for a recitation in another riwayah, which still plays', async () => {
    respond(cardWarshRecitationPreview)
    render(card('recitation'))
    scrollOnScreen()

    expect(await screen.findByText(/^Recited in Warsh/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Play Surah Al-Fatihah' })).toBeDefined()
    expect(document.querySelector('[data-words]')).toBeNull()
  })

  it('shows the first records of a dataset', async () => {
    fontSet()
    respond(cardRecordsPreview)
    render(card('records'))
    scrollOnScreen()

    expect((await screen.findByText('1:1:1')).closest('li')?.textContent).toBe('1:1:1بِسْمِس م و')
    expect(screen.getByText('1:1 to 2:141')).toBeDefined()
  })

  it('shows a script ayah in its fonts, and a translation in its language and direction', async () => {
    respond(cardScriptPreview)
    const { unmount } = render(card('script'))
    scrollOnScreen()
    await waitFor(() => expect(document.querySelectorAll('[style*="v2-p604"]')).toHaveLength(2))
    unmount()

    respond(cardTextPreview)
    render(card('text'))
    scrollOnScreen()
    const text = await screen.findByText('الم')
    expect(text.closest('[lang="ur"]')?.getAttribute('dir')).toBe('rtl')
  })

  it('draws a line of a font in that font', async () => {
    const load = vi.fn(() => Promise.resolve([{}]))
    fontSet(load)
    respond(cardFontPreview)
    render(card('font'))
    scrollOnScreen()

    const line = await screen.findByText(cardFontPreview.text)
    expect(line.style.fontFamily).toBe('"qpc-hafs"')
    expect(load).toHaveBeenCalledWith("40px 'qpc-hafs'", undefined)
    expect(css()).not.toContain('@font-palette-values')
  })

  it('gives each V4 Tajweed card its own palette, so the cards of one page keep their colours', async () => {
    const v4Layout = { ...cardLayoutPreview, page: { ...cardLayoutPreview.page, fontCode: 'v4-tajweed' } }
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(new Response(JSON.stringify(url.includes('layout') ? v4Layout : cardV4FontPreview))),
      ),
    )
    render(
      <>
        <CardPreview kind="layout" url="/resources/mushaf-layout/v4/preview" />
        <CardPreview kind="font" url="/resources/font/v4/preview" />
      </>,
    )
    scrollOnScreen()
    await waitFor(() =>
      expect(screen.getAllByTestId('card-preview').map((well) => well.dataset.state)).toEqual(['loaded', 'loaded']),
    )

    const palettes = Array.from(document.querySelectorAll<HTMLElement>('[style*="font-palette"]')).map(
      (element) => element.style.fontPalette,
    )
    expect(palettes).toHaveLength(2)
    expect(new Set(palettes).size).toBe(2)
    expect(css()).toContain(`@font-palette-values ${palettes[0]}{font-family:'v2-p2'`)
    expect(css()).toContain(`@font-palette-values ${palettes[1]}{font-family:'v4-p1'`)
  })

  it('says there is no preview, with the type icon and at the size of a preview, when it cannot be loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    )
    render(card('text'))
    scrollOnScreen()

    const well = screen.getByTestId('card-preview')
    await waitFor(() => expect(well.dataset.state).toBe('empty'))
    expect(well.textContent).toBe('No preview')
    expect(well.querySelector('svg')).not.toBeNull()
    expect(well.getAttribute('aria-busy')).toBe('false')
    expect(well.firstElementChild!.className).toBe('h-32')
    expect(screen.getByRole('link', { name: 'Sahih International' })).toBeDefined()
  })

  it('says there is no preview when the answer is empty or another kind', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(''))),
    )
    const { unmount } = render(card('layout'))
    scrollOnScreen()
    await waitFor(() => expect(screen.getByTestId('card-preview').dataset.state).toBe('empty'))
    unmount()

    respond({ kind: 'unavailable', reason: 'No font' })
    render(card('layout'))
    scrollOnScreen()
    const well = screen.getByTestId('card-preview')
    await waitFor(() => expect(well.dataset.state).toBe('empty'))
    expect(well.textContent).toBe('No preview')
    expect(well.firstElementChild!.className).toBe('h-56')
  })
})
