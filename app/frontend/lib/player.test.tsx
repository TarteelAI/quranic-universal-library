import { router } from '@inertiajs/react'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type Player, usePlayer } from './player'

const players: Record<string, Player> = {}
function Sample({ name, tracks = [`${name}-1.mp3`, `${name}-2.mp3`] }: { name: string; tracks?: string[] }) {
  const player = usePlayer(tracks)
  // eslint-disable-next-line react-hooks/immutability -- the test reads the hook's value
  players[name] = player
  const { audio, events } = player
  return <audio ref={audio} data-name={name} {...events} />
}
const element = (name: string) => document.querySelector<HTMLAudioElement>(`[data-name="${name}"]`)!
const event = (name: string, type: string) => act(() => void element(name).dispatchEvent(new Event(type)))

describe('usePlayer', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('play'))
      return Promise.resolve()
    })
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('pause'))
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('lets one player of the page sound at a time', () => {
    render(
      <>
        <Sample name="a" />
        <Sample name="b" />
      </>,
    )
    act(() => players.a.play())
    expect(players.a.playing).toBe(true)
    act(() => players.b.play())
    expect([players.a.playing, players.b.playing]).toEqual([false, true])
  })

  it('stops when a visit starts, but not for a prefetch or a visit in the background', () => {
    const listeners: ((event: unknown) => void)[] = []
    vi.spyOn(router, 'on').mockImplementation(((type: string, listener: (event: unknown) => void) => {
      if (type === 'start') listeners.push(listener)
      return () => {}
    }) as never)
    render(<Sample name="a" />)
    act(() => players.a.play())
    const visit = (fields: object) =>
      act(() => listeners.forEach((listener) => listener({ detail: { visit: fields } })))

    visit({ prefetch: true, async: true })
    visit({ prefetch: false, async: true })
    expect(players.a.playing).toBe(true)
    visit({ prefetch: false, async: false })
    expect(players.a.playing).toBe(false)
  })

  it('plays the files in order, then starts over', () => {
    render(<Sample name="a" />)
    act(() => players.a.play())
    event('a', 'ended')
    expect(element('a').getAttribute('src')).toBe('a-2.mp3')
    expect(players.a.track).toBe(1)
    event('a', 'ended')
    expect(players.a).toMatchObject({ track: 0, ms: 0, started: false, playing: false })
  })

  it('takes up a position asked for before the file has loaded once it has', () => {
    render(<Sample name="a" />)
    act(() => players.a.seek(1, 4000))
    expect(element('a').getAttribute('src')).toBeNull()
    expect(players.a).toMatchObject({ track: 1, ms: 4000, started: true, playing: false })

    act(() => players.a.play())
    expect(element('a').getAttribute('src')).toBe('a-2.mp3')
    element('a').currentTime = 0
    event('a', 'loadedmetadata')
    expect(element('a').currentTime).toBe(4)
  })

  it('reports a file that does not load, until the next try', () => {
    render(<Sample name="a" />)
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    act(() => players.a.play())
    event('a', 'error')
    expect(players.a).toMatchObject({ failed: true, playing: false })
    act(() => players.a.play())
    expect(players.a).toMatchObject({ failed: false, playing: true })
  })
})
