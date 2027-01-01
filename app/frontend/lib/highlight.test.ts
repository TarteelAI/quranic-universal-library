import { describe, expect, it } from 'vitest'

import { highlight, HOLD, type TimedAyah } from './highlight'

const ayah = (from: number | null, to: number | null, times: TimedAyah['times'] = [], track = 0): TimedAyah => ({
  track,
  from,
  to,
  times,
})
const lit = (ayahs: TimedAyah[], ms: number, track = 0) => {
  const { ayah, word } = highlight(ayahs, track, ms)
  return word === null ? ayah : `${ayah}:${word}`
}

describe('highlight', () => {
  const surah = [
    ayah(0, 3000, [
      [1, 100, 900],
      [2, 1000, 2900],
    ]),
    ayah(3100, 6000, [
      [1, 3200, 4000],
      [2, 4050, 5900],
    ]),
  ]

  it('lights the word whose window holds the moment', () => {
    expect(lit(surah, 100)).toBe('0:1')
    expect(lit(surah, 899)).toBe('0:1')
    expect(lit(surah, 1000)).toBe('0:2')
    expect(lit(surah, 4050)).toBe('1:2')
  })

  it('lights the ayah alone before its first word, and nothing before the first ayah', () => {
    expect(lit(surah, 50)).toBe(0)
    expect(lit([ayah(500, 900)], 499)).toBeNull()
    expect(lit(surah, 100, 1)).toBeNull()
  })

  it('keeps a word lit across the gap to the next one, also into the next ayah', () => {
    expect(lit(surah, 950)).toBe('0:1')
    expect(lit(surah, 3050)).toBe('0:2')
    expect(lit(surah, 3150)).toBe('0:2')
    expect(lit(surah, 3200)).toBe('1:1')
  })

  it('keeps the last word of the track lit until the audio ends', () => {
    expect(lit(surah, 9000)).toBe('1:2')
  })

  it('lets go in a real pause of three seconds or more, a moment into it', () => {
    const paused = (gap: number) => [
      ayah(0, 10_000, [
        [1, 0, 1000],
        [2, 1000 + gap, 9000],
      ]),
    ]
    expect(lit(paused(3000), 1000 + HOLD - 1)).toBe('0:1')
    expect(lit(paused(3000), 1000 + HOLD)).toBe(0)
    expect(lit(paused(3000), 4000)).toBe('0:2')
    expect(lit(paused(2999), 3900)).toBe('0:1')
  })

  it('does not take the time after a cut-off window for a pause, unless the ayah has ended', () => {
    const cutOff = [
      ayah(0, 9000, [
        [1, 0, 50],
        [2, 6000, 9000],
      ]),
      ayah(15_000, 20_000, [[1, 15_000, 20_000]]),
    ]
    expect(lit(cutOff, 5000)).toBe('0:1')
    const atTheEnd = [ayah(0, 1000, [[1, 0, 50]]), ayah(9000, 12_000, [[1, 9000, 12_000]])]
    expect(lit(atTheEnd, 5000)).toBe(0)
  })

  it('lights a word again when the reciter repeats it', () => {
    const repeated = [
      ayah(0, 6000, [
        [1, 0, 1000],
        [2, 1000, 2000],
        [1, 2000, 3000],
        [2, 3000, 4000],
        [3, 4000, 6000],
      ]),
    ]
    expect([500, 1500, 2500, 3500, 5000].map((ms) => lit(repeated, ms))).toEqual(['0:1', '0:2', '0:1', '0:2', '0:3'])
  })

  it('lights the latest of overlapping words, and the longer one again when the later has ended', () => {
    const overlapping = [
      ayah(0, 3000, [
        [1, 0, 2500],
        [2, 1000, 2000],
      ]),
      ayah(2800, 5000, [[1, 2400, 5000]]),
    ]
    expect(lit(overlapping, 1500)).toBe('0:2')
    expect(lit(overlapping, 2200)).toBe('0:1')
    // A word of the next ayah can start before the ayah does.
    expect(lit(overlapping, 2450)).toBe('1:1')
  })

  it('lights the ayah where there are no word timings, until the next ayah starts', () => {
    const ayahs = [ayah(0, 4470), ayah(4670, 12_540)]
    expect([0, 4469, 4500, 4670].map((ms) => lit(ayahs, ms))).toEqual([0, 0, 0, 1])
  })

  it('lights nothing where nothing is timed', () => {
    expect(lit([ayah(null, null), ayah(null, null)], 1000)).toBeNull()
  })

  it('reads only the track that plays', () => {
    const files = [ayah(0, null, [[1, 0, 900]], 0), ayah(0, null, [[1, 0, 900]], 1)]
    expect(lit(files, 5000, 0)).toBe('0:1')
    expect(lit(files, 100, 1)).toBe('1:1')
  })
})
