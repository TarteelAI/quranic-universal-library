import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ayahRecitationPreview,
  ayahTimedRecitationPreview,
  letterRecitationPreview,
  recitationPreview,
  unsegmentedRecitationPreview,
  warshRecitationPreview,
} from '@/test/previews'

import { lettersOf } from '@/lib/letters'
import { setTimingLayer } from '@/lib/timing-layer'

import type { PreviewNavigation } from './navigation'
import { Preview } from './preview'

// jsdom shapes no text: a word is a shape for each of its letters, once `shapes.ready`.
const shapes = vi.hoisted(() => ({ ready: true }))
vi.mock('@/lib/letter-shapes', () => {
  const draw = (word: string) => ({
    width: 10,
    unit: 10,
    shapes: lettersOf(word).map((_, index) => ({ letters: [index], sign: false, path: 'M0,0Z' })),
  })
  return { useLetterShapes: (_: unknown, wanted: boolean) => (wanted && shapes.ready ? draw : null) }
})

function navigation(): PreviewNavigation {
  return { navigate: vi.fn(), showView: vi.fn(), loading: false }
}

// jsdom plays nothing. The element's position is a clock the test sets (`at`), and the player
// reads it on each animation frame, which the fake timers run one at a time.
let position = 0

function fakeAudio() {
  position = 0
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'))
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    configurable: true,
    get: () => position / 1000,
    set: (seconds: number) => {
      position = seconds * 1000
    },
  })
}

function audio() {
  return screen.getByTestId('player').querySelector('audio')!
}

function highlighted() {
  return screen.getByTestId('recitation-preview').dataset.activeAyah
}

const lit = () => Array.from(document.querySelectorAll<HTMLElement>('[data-lit]'), (element) => element.textContent)

function at(ms: number) {
  position = ms
  act(() => vi.advanceTimersToNextFrame())
}

describe('RecitationPlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
    Element.prototype.scrollIntoView = vi.fn()
    fakeAudio()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('loads no audio until play is pressed', () => {
    render(<Preview preview={recitationPreview} navigation={navigation()} />)

    expect(audio().getAttribute('src')).toBeNull()
    expect(audio().getAttribute('preload')).toBe('none')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(audio().getAttribute('src')).toBe(recitationPreview.tracks[0])
  })

  it('lights each word at its time while it plays, and keeps it lit across the gap to the next ayah', () => {
    render(<Preview preview={recitationPreview} navigation={navigation()} />)
    expect(highlighted()).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    at(1000)
    expect(highlighted()).toBe('1:1')
    expect(lit()).toEqual(['بِسْمِ'])
    at(1118)
    expect(lit()).toEqual(['ٱللَّهِ'])
    // Between two ayahs the last word stays lit until the next one starts.
    at(4600)
    expect(lit()).toEqual(['ٱلرَّحِيمِ'])
    at(4670)
    expect(highlighted()).toBe('1:2')
    expect(document.querySelector('[data-ayah="1:2"]')?.getAttribute('aria-current')).toBe('true')
    // 3.1 s of silence after 1:2: the word lets go, the ayah stays.
    at(13_000)
    expect(lit()).toEqual(['ٱلْعَـٰلَمِينَ'])
    at(14_100)
    expect(lit()).toEqual([])
    expect(highlighted()).toBe('1:2')
    at(15670)
    expect(highlighted()).toBe('1:3')
    expect(screen.getByTestId('position').textContent).toBe('0:15 / 1:16')
  })

  it('lights the whole ayah where the recording has no word times, and says so', () => {
    render(<Preview preview={ayahTimedRecitationPreview} navigation={navigation()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    at(5000)
    expect(document.querySelector('[data-lit]')?.getAttribute('data-words')).toBe('1:2')
    expect(screen.getByText(/Ayah start and end times only/)).toBeDefined()
  })

  it('plays from a word, and lets go of everything when the audio ends', () => {
    render(<Preview preview={recitationPreview} navigation={navigation()} />)

    fireEvent.click(screen.getByRole('button', { name: 'ٱللَّهِ' }))
    act(() => vi.advanceTimersToNextFrame())
    expect(audio().currentTime).toBe(1.118)
    expect(lit()).toEqual(['ٱللَّهِ'])

    fireEvent(audio(), new Event('ended'))
    expect(lit()).toEqual([])
    expect(highlighted()).toBe('')
    expect(screen.getByRole('button', { name: 'Play' })).toBeDefined()
  })

  it('marks each ayah on the position bar, and a move before the first play loads nothing until then', () => {
    render(<Preview preview={recitationPreview} navigation={navigation()} />)
    expect(document.querySelectorAll('[data-tick]')).toHaveLength(6)

    fireEvent.change(screen.getByRole('slider'), { target: { value: '33045' } })
    expect(audio().getAttribute('src')).toBeNull()
    expect(screen.getByTestId('position').textContent).toBe('0:33 / 1:16')
    expect(highlighted()).toBe('1:5')

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    // The browser drops a position set before the file has loaded; it is set again once it has.
    position = 0
    fireEvent(audio(), new Event('loadedmetadata'))
    expect(audio().currentTime).toBe(33.045)
  })

  it('shows the timing data of the ayah being recited, with its current word marked', () => {
    render(<Preview preview={recitationPreview} navigation={navigation()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show timing JSON' }))
    const json = () => screen.getByTestId('timing-json')
    expect(JSON.parse(json().textContent!)).toEqual({
      '1:1': { timestamp_from: 0, timestamp_to: 4470, segments: recitationPreview.ayahs[0].times },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    at(4700)
    expect(Object.keys(JSON.parse(json().textContent!))).toEqual(['1:2'])
    expect(json().querySelector('mark')?.textContent).toBe('[1, 4670, 6638]')
  })

  it('says a recording could not be loaded, and tries again on the next press', () => {
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    render(<Preview preview={recitationPreview} navigation={navigation()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    fireEvent(audio(), new Event('error'))

    expect(screen.getByText(/could not be loaded/)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/could not be loaded/)).toBeNull()
  })

  it('shows no Hafs text beside a recording in another riwayah', () => {
    render(<Preview preview={warshRecitationPreview} navigation={navigation()} />)

    expect(screen.getByText('Recited in Warsh. The sample text is Hafs, so it is not shown.')).toBeDefined()
    expect(screen.getByTestId('recitation-ayahs').textContent).toBe('1:11:21:31:41:51:61:7')
    fireEvent.click(screen.getByRole('button', { name: 'Play from ayah 1:2' }))
    act(() => vi.advanceTimersToNextFrame())
    expect(highlighted()).toBe('1:2')
  })

  it('plays from an ayah: seeks to its start', () => {
    render(<Preview preview={recitationPreview} navigation={navigation()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Play from ayah 1:5' }))
    act(() => vi.advanceTimersToNextFrame())
    expect(highlighted()).toBe('1:5')
    expect(audio().currentTime).toBe(33.045)
  })

  it('plays a recitation without segments with no highlight, and says why', () => {
    render(<Preview preview={unsegmentedRecitationPreview} navigation={navigation()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    at(5000)
    expect(highlighted()).toBe('')
    expect(screen.queryByRole('button', { name: /Play from ayah/ })).toBeNull()
    expect(screen.getByText(/has no segment data for this surah/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined()
  })

  it('plays an ayah-by-ayah recitation file after file, highlighting the playing ayah', () => {
    render(<Preview preview={ayahRecitationPreview} navigation={navigation()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    at(1000)
    expect(highlighted()).toBe('1:1')
    fireEvent(audio(), new Event('ended'))
    expect(audio().getAttribute('src')).toBe(ayahRecitationPreview.tracks[1])
    at(1500)
    expect(highlighted()).toBe('1:2')
  })

  describe('with letter timings', () => {
    // The word each lit letter is in, and its place there.
    const litLetters = () =>
      Array.from(document.querySelectorAll<SVGPathElement>('path[data-lit]'), (path) => {
        const word = path.closest<HTMLElement>('[data-word]')!
        return `${word.dataset.word}.${path.dataset.letter}`
      })
    const toggle = (name: string) => screen.getByRole('button', { name })
    beforeEach(() => {
      shapes.ready = true
      act(() => setTimingLayer('letters'))
    })

    it('offers Letters then Words, and lights the letters first', () => {
      render(<Preview preview={letterRecitationPreview} navigation={navigation()} />)
      const group = screen.getByRole('group', { name: 'Highlight' })
      expect(Array.from(group.children, (button) => button.textContent)).toEqual(['Letters', 'Words'])
      expect(toggle('Letters').getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(screen.getByRole('button', { name: 'Play' }))
      // 1:1 is بِسْمِ ...: its first two letters sound together, and the word is not lit as a whole.
      at(100)
      expect(litLetters()).toEqual(['1.0', '1.1'])
      expect(document.querySelector('[data-word][data-lit]')).toBeNull()
      at(600)
      expect(litLetters()).toEqual(['1.2'])
      // The ayah being recited alone is drawn letter by letter.
      expect(document.querySelectorAll('[data-words="1:2"] path')).toHaveLength(0)
      expect(document.querySelector('[data-words="1:1"]')!.textContent).toContain('بِسْمِ')
    })

    it('lights the words alone once Words is chosen, and changes back in place', () => {
      render(<Preview preview={letterRecitationPreview} navigation={navigation()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))
      at(600)
      fireEvent.click(toggle('Words'))
      expect(document.querySelectorAll('path[data-letter]')).toHaveLength(0)
      expect(lit()).toEqual(['بِسْمِ'])

      fireEvent.click(toggle('Letters'))
      expect(litLetters()).toEqual(['1.2'])
      expect(document.querySelector('[data-word][data-lit]')).toBeNull()
    })

    it('lights the words of an ayah without letter timings, and says so', () => {
      render(<Preview preview={letterRecitationPreview} navigation={navigation()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Play from ayah 1:3' }))
      act(() => vi.advanceTimersToNextFrame())
      expect(litLetters()).toEqual([])
      expect(document.querySelector('[data-word][data-lit]')?.textContent).toContain('ٱلرَّحْمَـٰنِ')
      // It stays text: the letter drawing gains it nothing, and can look different from the font's own.
      expect(document.querySelectorAll('[data-words="1:3"] path')).toHaveLength(0)
      expect(screen.getByText(/Ayah 1:3 has no letter timings/)).toBeDefined()
    })

    it('lights the words while the letters cannot be drawn', () => {
      shapes.ready = false
      render(<Preview preview={letterRecitationPreview} navigation={navigation()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))
      at(600)
      expect(lit()).toEqual(['بِسْمِ'])
    })

    it('shows the JSON of both layers side by side, each following the playback whichever is lit', () => {
      render(<Preview preview={letterRecitationPreview} navigation={navigation()} />)
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show timing JSON' }))
      const words = () => screen.getByTestId('timing-json')
      const letters = () => screen.getByTestId('letter-timing-json')
      const marks = (box: HTMLElement) => Array.from(box.querySelectorAll('mark'), (mark) => mark.textContent)
      expect(screen.getByText('Word timings').nextElementSibling).toBe(words())
      expect(screen.getByText('Letter timings').nextElementSibling).toBe(letters())
      expect(JSON.parse(letters().textContent!)['1:1']).toMatchObject({ surah_number: 1, ayah_number: 1 })
      expect(JSON.parse(letters().textContent!)['1:1'].segments[0]).toEqual([1, 'بِ', 0, 559])
      expect(marks(letters())).toEqual([])

      fireEvent.click(screen.getByRole('button', { name: 'Play' }))
      for (const layer of ['Letters', 'Words']) {
        fireEvent.click(toggle(layer))
        at(100)
        expect(marks(words())).toEqual(['[1, 0, 1118]'])
        expect(marks(letters())).toHaveLength(2)
        at(4700)
        expect(Object.keys(JSON.parse(words().textContent!))).toEqual(['1:2'])
        expect(Object.keys(JSON.parse(letters().textContent!))).toEqual(['1:2'])
      }
    })

    it('has no choice, and one JSON, for a recording with word timings alone', () => {
      render(<Preview preview={recitationPreview} navigation={navigation()} />)
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show timing JSON' }))
      expect(screen.queryByRole('group', { name: 'Highlight' })).toBeNull()
      expect(screen.queryByTestId('letter-timing-json')).toBeNull()
    })
  })

  it('changes the surah through the navigation', () => {
    const nav = navigation()
    render(<Preview preview={recitationPreview} navigation={nav} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Surah' }), { target: { value: '114' } })
    expect(nav.navigate).toHaveBeenCalledWith({ surah: 114 })
  })
})
