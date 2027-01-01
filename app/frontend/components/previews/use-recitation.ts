import * as React from 'react'

import {
  highlight,
  type Highlight,
  highlightLetters,
  type LetterHighlight,
  letterTimeline,
  type TimedAyah,
} from '@/lib/highlight'
import { useLetterShapes } from '@/lib/letter-shapes'
import { type LetteredAyah, letterTimes } from '@/lib/letters'
import { usePlayer } from '@/lib/player'
import { useTimingLayer } from '@/lib/timing-layer'
import type { PreviewsCardRecitation } from '@/types/serializers'

const NOTHING: Highlight = { ayah: null, word: null }

/** What to light in the layer shown. `letters` is null in the words' layer. */
export interface Lit extends Highlight {
  letters: LetterHighlight | null
}

// The player of a recitation preview: its tracks as one line of time, and what to light of its
// ayahs at the position played (lib/highlight.ts). A track's length is the file's own once it has
// loaded, else the one the server knows; `total` is null while one is unknown.
//
// A recording with letter timings lights its letters, or its words when the listener chose those
// (`layer`, null where there is no choice). `draw` draws the words letter by letter; until it is in, and
// for an ayah without letter timings, the words light.
export function useRecitation(
  preview: Pick<PreviewsCardRecitation, 'tracks' | 'durations' | 'timing' | 'font'>,
  ayahs: (TimedAyah & LetteredAyah)[],
) {
  const player = usePlayer(preview.tracks)
  const { track, started, ms, seek, play } = player
  const chosen = useTimingLayer()
  const layer = preview.timing === 'letter' ? chosen : null
  const draw = useLetterShapes(preview.font, layer === 'letters' && started)
  const byLetter = layer === 'letters' && draw !== null
  const letters = React.useMemo(() => (byLetter ? ayahs.map(letterTimes) : []), [byLetter, ayahs])
  const timeline = React.useMemo(() => letterTimeline(letters), [letters])

  const lengths = preview.tracks.map((_, index) => player.lengths[index] ?? preview.durations[index] ?? null)
  const starts: number[] = []
  let sum = 0
  for (const length of lengths) {
    starts.push(sum)
    sum += length ?? 0
  }

  // The track a position falls in, and the time in that track.
  function locate(position: number): [number, number] {
    const index = Math.max(starts.filter((start) => start <= position).length - 1, 0)
    return [index, position - starts[index]]
  }

  const words = started && !player.failed ? highlight(ayahs, track, ms) : NOTHING

  function litNow(): Lit {
    if (!byLetter || words.ayah === null) return { ...words, letters: null }
    // An ayah without letter timings: its words light, and the letters before it are read.
    if (letters[words.ayah].length === 0) {
      const front = { ayah: words.ayah, word: words.word ?? 0, letter: Infinity }
      return { ...words, letters: { lit: [], front } }
    }
    const now = highlightLetters(timeline, ms)
    if (!now) return { ayah: words.ayah, word: null, letters: { lit: [], front: null } }
    return { ayah: now.front.ayah, word: now.front.word, letters: now }
  }

  return {
    ...player,
    total: lengths.some((length) => length === null) ? null : sum,
    position: started ? starts[track] + ms : 0,
    layer,
    draw: byLetter ? draw : null,
    lit: litNow(),
    // The word being recited by the word timings, whatever is lit.
    words,
    // Where a word starts in the layer shown.
    startOfWord: (ayah: TimedAyah & LetteredAyah, number: number): number | undefined =>
      letters[ayahs.indexOf(ayah)]?.find(({ word }) => word === number)?.from ??
      ayah.times.find(([word]) => word === number)?.[1],
    // Where an ayah starts on the line of time; null when it has no times.
    startOf: (ayah: TimedAyah) => (ayah.track === null || ayah.from === null ? null : starts[ayah.track] + ayah.from),
    seekTo: (position: number) => seek(...locate(position)),
    playFrom: (ayah: TimedAyah, at = ayah.from ?? 0) => {
      if (ayah.track !== null) play(ayah.track, at)
    },
  }
}
