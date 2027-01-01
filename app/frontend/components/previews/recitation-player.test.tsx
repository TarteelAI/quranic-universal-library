import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ayahRecitationPreview,
  ayahTimedRecitationPreview,
  recitationPreview,
  unsegmentedRecitationPreview,
  warshRecitationPreview,
} from '@/test/previews'

import type { PreviewNavigation } from './navigation'
import { Preview } from './preview'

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

  it('changes the surah through the navigation', () => {
    const nav = navigation()
    render(<Preview preview={recitationPreview} navigation={nav} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Surah' }), { target: { value: '114' } })
    expect(nav.navigate).toHaveBeenCalledWith({ surah: 114 })
  })
})
