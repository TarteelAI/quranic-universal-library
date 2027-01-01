// The one rule for what a player lights while a recitation plays: the word being recited, or the
// ayah where a recording has no word timings. It depends on the timings and the playback time alone.
//
// Word timings leave small gaps, so a word stays lit until the next one starts. It lets go only in a
// real pause. Word windows can overlap, also across two ayahs: the latest word whose window holds the
// moment wins, and a word recited again is lit again.
//
// Letter timings are a layer of their own, which lights instead of the words (highlightLetters).

import type { LetterTime } from './letters'

/** A recited word in the track: its number in the ayah (from 1), its start and its end in milliseconds. */
export type WordTime = [word: number, from: number, to: number]

/** An ayah of a recording: the track it is in, its times there and the times of its words. */
export interface TimedAyah {
  track: number | null
  from: number | null
  to: number | null
  times: WordTime[]
}

/** What to light: an ayah (its index) and, where its words are timed, a word of it. */
export interface Highlight {
  ayah: number | null
  word: number | null
}

/** Silence this long after a word is a pause of the reciter, not a gap in the timings (ms). */
const PAUSE = 3000
/** How long a word stays lit into a pause (ms). */
export const HOLD = 1500
/** A word window under this is cut off in the data, so what follows it is not known to be silence (ms). */
const STUB = 250

const NOTHING: Highlight = { ayah: null, word: null }

interface Word {
  ayah: number
  word: number
  from: number
  to: number
}

// Of two words that have started, whether `a` is lit over `b`.
function over(a: Word, b: Word, ms: number) {
  const inside = Number(ms < a.to) - Number(ms < b.to)
  return inside > 0 || (inside === 0 && a.from >= b.from)
}

// The word recited after `word` in its track, a repeated one included.
function following(ayahs: TimedAyah[], word: Word): number | null {
  const starts = (index: number) => ayahs[index].times.map(([, from]) => from).filter((from) => from > word.from)
  const inAyah = starts(word.ayah)
  if (inAyah.length > 0) return Math.min(...inAyah)
  const next = ayahs.findIndex((ayah, index) => index > word.ayah && ayah.track === ayahs[word.ayah].track)
  const inNext = next === -1 ? [] : starts(next)
  return inNext.length > 0 ? Math.min(...inNext) : null
}

/** What to light `ms` milliseconds into `track`. */
export function highlight(ayahs: TimedAyah[], track: number, ms: number): Highlight {
  // Stored times are whole milliseconds; the audio clock is not.
  const at = Math.round(ms)
  let ayah = -1
  ayahs.forEach((entry, index) => {
    if (entry.track === track && entry.from !== null && entry.from <= at) ayah = index
  })
  if (ayah === -1) return NOTHING
  if (ayahs[ayah].times.length === 0) return { ayah, word: null }

  let lit: Word | null = null
  ayahs.forEach((entry, index) => {
    if (entry.track !== track) return
    for (const [word, from, to] of entry.times) {
      if (from > at) continue
      const started = { ayah: index, word, from, to }
      if (!lit || over(started, lit, at)) lit = started
    }
  })
  if (!lit) return { ayah, word: null }

  const { ayah: wordAyah, word, from, to } = lit as Word
  if (at >= to + HOLD) {
    const next = following(ayahs, lit)
    const end = ayahs[wordAyah].to
    const timedInFull = to - from > STUB
    if (next !== null && next - to >= PAUSE && (timedInFull || (end !== null && next > end)))
      return { ayah, word: null }
  }
  return { ayah: wordAyah, word }
}

/** A letter on screen: its ayah (its index), its word there (from 1) and its index in the word. */
export interface LetterPlace {
  ayah: number
  word: number
  letter: number
}

/** The letters to light, and how far the recital has read: the letters after `front` are still to come. */
export interface LetterHighlight {
  lit: LetterPlace[]
  front: LetterPlace | null
}

interface TimedLetter extends LetterPlace {
  from: number
  to: number
}

/** The letter timings of a track, in order of time (lib/letters.ts gives an ayah's). */
export type LetterTimeline = TimedLetter[]

/** Letters leave gaps shorter than this (ms) unlit for a moment; the last ones stay lit across them. */
const BRIDGE = 250
// More letters than ever start before a moment and still sound at it.
const OVERLAP = 12

function readsAfter(a: LetterPlace, b: LetterPlace) {
  return a.ayah - b.ayah || a.word - b.word || a.letter - b.letter
}

export function letterTimeline(ayahs: LetterTime[][]): LetterTimeline {
  return ayahs
    .flatMap((letters, ayah) => letters.map((letter) => ({ ayah, ...letter })))
    .sort((a, b) => a.from - b.from || readsAfter(a, b))
}

/**
 * The letters to light `ms` milliseconds into the track. Every letter whose window holds the moment is lit:
 * letters can share their exact time, also across two words. Null before the first one.
 */
export function highlightLetters(
  timeline: LetterTimeline,
  ms: number,
): (LetterHighlight & { front: LetterPlace }) | null {
  const at = Math.round(ms)
  // The last letter that has started.
  let low = 0
  let high = timeline.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (timeline[middle].from <= at) low = middle + 1
    else high = middle
  }
  if (low === 0) return null

  const started = timeline.slice(Math.max(low - OVERLAP, 0), low)
  const last = started.filter(({ from }) => from === started.at(-1)!.from)
  const front = last.reduce((a, b) => (readsAfter(a, b) > 0 ? a : b))
  const lit = started.filter(({ to }) => at < to)
  const next = timeline.at(low)
  const gap = next && next.from - Math.max(...last.map(({ to }) => to)) < BRIDGE
  return { lit: lit.length === 0 && gap ? last : lit, front }
}
