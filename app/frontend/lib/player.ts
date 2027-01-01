import * as React from 'react'

import { onVisitStart } from './prefetch'

// The element that sounds now. Every player of the page goes through usePlayer, so starting one
// pauses the other.
let sounding: HTMLAudioElement | null = null

function takeOver(element: HTMLAudioElement) {
  if (sounding !== element) sounding?.pause()
  sounding = element
}

export type Player = ReturnType<typeof usePlayer>

/**
 * Plays audio files one after the other. The <audio> element gets its source only when the listener
 * presses play, so nothing is downloaded before that. While it plays, the position is read every
 * animation frame, so a highlight moves at the word boundaries.
 *
 * One player sounds at a time across the page, and it stops when a visit leaves the page or changes
 * it. A position asked for before the file has loaded is taken up once it has. `failed` is true
 * after a file could not be loaded; pressing play tries again.
 */
export function usePlayer(tracks: string[]) {
  const audio = React.useRef<HTMLAudioElement>(null)
  const [track, setTrack] = React.useState(0)
  const [playing, setPlaying] = React.useState(false)
  // Whether there is a position to show: from the first play until the last file ends.
  const [started, setStarted] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [ms, setMs] = React.useState(0)
  // The lengths of the files loaded so far, in milliseconds by track.
  const [lengths, setLengths] = React.useState<Record<number, number>>({})
  // The position asked for before the file's metadata is in, which is when the browser can seek.
  const wanted = React.useRef<number | null>(null)

  React.useEffect(() => {
    if (!playing) return
    let frame = requestAnimationFrame(function tick() {
      if (audio.current && wanted.current === null) setMs(audio.current.currentTime * 1000)
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing])

  // The visits that load more of the page in the background (deferred and on-screen props) leave the
  // sound on.
  React.useEffect(() => onVisitStart(() => audio.current?.pause(), { background: false }), [])

  React.useEffect(() => {
    const element = audio.current
    return () => {
      element?.pause()
      if (sounding === element) sounding = null
    }
  }, [])

  function moveTo(element: HTMLAudioElement, at: number) {
    wanted.current = element.readyState < HTMLMediaElement.HAVE_METADATA ? at : null
    element.currentTime = at / 1000
    setMs(at)
  }

  function play(index = track, at?: number) {
    const element = audio.current!
    const position = at ?? (index === track ? (wanted.current ?? undefined) : 0)
    if (element.getAttribute('src') !== tracks[index]) element.src = tracks[index]
    else if (failed) element.load()
    setFailed(false)
    setTrack(index)
    // Set the position with the track, so no frame pairs the new track with the old position.
    if (position !== undefined) moveTo(element, position)
    // A play that a pause or another file interrupts is rejected; a file that does not load is
    // reported by the element's error event.
    element.play()?.catch(() => {})
  }

  /** Moves to a position without starting to play, or goes on playing from it. */
  function seek(index: number, at: number) {
    const element = audio.current!
    if (playing) return play(index, at)

    setStarted(true)
    setTrack(index)
    if (element.getAttribute('src') === tracks[index]) return moveTo(element, at)

    // Nothing is loaded before the listener presses play, so the position waits for that.
    wanted.current = at
    setMs(at)
  }

  function rewind() {
    wanted.current = null
    setPlaying(false)
    setStarted(false)
    setTrack(0)
    setMs(0)
  }

  const events = {
    onPlay: (event: React.SyntheticEvent<HTMLAudioElement>) => {
      takeOver(event.currentTarget)
      setPlaying(true)
      setStarted(true)
    },
    onPause: () => setPlaying(false),
    onTimeUpdate: (event: React.SyntheticEvent<HTMLAudioElement>) => {
      if (wanted.current === null) setMs(event.currentTarget.currentTime * 1000)
    },
    onLoadedMetadata: (event: React.SyntheticEvent<HTMLAudioElement>) => {
      const element = event.currentTarget
      if (Number.isFinite(element.duration))
        setLengths((known) => ({ ...known, [track]: Math.round(element.duration * 1000) }))
      if (wanted.current !== null) element.currentTime = wanted.current / 1000
      wanted.current = null
    },
    onError: () => {
      setPlaying(false)
      setFailed(true)
    },
    onEnded: () => {
      if (track + 1 < tracks.length) play(track + 1, 0)
      else rewind()
    },
  }

  return {
    audio,
    events,
    track,
    playing,
    started,
    failed,
    ms,
    duration: lengths[track] ?? 0,
    lengths,
    play,
    seek,
    pause: () => audio.current?.pause(),
  }
}
