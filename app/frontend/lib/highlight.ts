// The one rule for what a player lights while a recitation plays: the word being recited, or the
// ayah where a recording has no word timings. It depends on the timings and the playback time alone.
//
// Word timings leave small gaps, so a word stays lit until the next one starts. It lets go only in a
// real pause. Word windows can overlap, also across two ayahs: the latest word whose window holds the
// moment wins, and a word recited again is lit again.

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
