import { highlight, type Highlight, type TimedAyah } from '@/lib/highlight'
import { usePlayer } from '@/lib/player'

const NOTHING: Highlight = { ayah: null, word: null }

// The player of a recitation preview: its tracks as one line of time, and what to light of its
// ayahs at the position played (lib/highlight.ts). A track's length is the file's own once it has
// loaded, else the one the server knows; `total` is null while one is unknown.
export function useRecitation(preview: { tracks: string[]; durations: (number | null)[] }, ayahs: TimedAyah[]) {
  const player = usePlayer(preview.tracks)
  const { track, started, ms, seek, play } = player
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

  return {
    ...player,
    total: lengths.some((length) => length === null) ? null : sum,
    position: started ? starts[track] + ms : 0,
    lit: started && !player.failed ? highlight(ayahs, track, ms) : NOTHING,
    // Where an ayah starts on the line of time; null when it has no times.
    startOf: (ayah: TimedAyah) => (ayah.track === null || ayah.from === null ? null : starts[ayah.track] + ayah.from),
    seekTo: (position: number) => seek(...locate(position)),
    playFrom: (ayah: TimedAyah, at = ayah.from ?? 0) => {
      if (ayah.track !== null) play(ayah.track, at)
    },
  }
}
