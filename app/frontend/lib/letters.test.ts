import { describe, expect, it } from 'vitest'

import { type LetterRow, letterTimes, lettersOf, unpackLetters } from './letters'

// The times are made up.
function times(word: string, rows: [string, number, number][], { key = '1:1', again = [] as number[] } = {}) {
  const letters = rows.map(([letter, from, to]) => [1, from, letter, to - from])
  const starts: [number, number, number][] = [rows[0][1], ...again].map((from) => [1, from, from + 100])
  return letterTimes({ key, words: [word], times: starts, letters }).map(({ letter, from, to }) => [letter, from, to])
}

describe('unpackLetters', () => {
  it('follows on from letter to letter, across gaps, steps back and letters that share their time', () => {
    const rows: LetterRow[] = [
      [1, 'بِ', 680, 780],
      [1, 'سْ', 780, 830],
      [2, 'ٱ', 960, 1340],
      [2, 'ل', 960, 1340],
      [2, 'هِ', 1400, 1470],
      [2, 'هِ', 1450, 1500],
    ]
    expect(
      unpackLetters([
        [1, 680, 'بِ', 100, 'سْ', 50],
        [2, 960, 'ٱ|ل', 380, '', 60, 'هِ', 70, '', -20, 'هِ', 50],
      ]),
    ).toEqual(rows)
    expect(unpackLetters([])).toEqual([])
  })
})

describe('lettersOf', () => {
  const letters = (word: string) => lettersOf(word).map(({ from, to }) => [...word].slice(from, to).join(''))

  it('keeps the marks with their letter, and a small alef as a letter of its own', () => {
    expect(letters('بِسۡمِ')).toEqual(['بِ', 'سۡ', 'مِ'])
    expect(letters('مَٰلِكِ')).toEqual(['مَ', 'ٰ', 'لِ', 'كِ'])
    expect(letters('ٱلۡقَيُّومُۚ')).toHaveLength(6)
  })

  it('takes a hamza without a carrier for a letter', () => {
    expect(lettersOf('يَـُٔودُهُۥ').map(({ char }) => char)).toContain('\u0654')
    expect(lettersOf('شَيۡئٗا').map(({ char }) => char)).not.toContain('\u0654')
  })
})

describe('letterTimes', () => {
  it('matches letters that the timings spell another way, in order', () => {
    // No marks, a plain alef for the wasla.
    expect(
      times('ٱلۡحَمۡدُ', [
        ['ا', 0, 10],
        ['ل', 10, 20],
        ['ح', 20, 30],
        ['م', 30, 40],
        ['د', 40, 50],
      ]),
    ).toEqual([
      [0, 0, 10],
      [1, 10, 20],
      [2, 20, 30],
      [3, 30, 40],
      [4, 40, 50],
    ])
  })

  it('lengthens a letter by its mark where the two are timed apart', () => {
    expect(
      times('قُلۡ', [
        ['ق', 0, 10],
        ['ُ', 10, 30],
        ['ل', 30, 50],
      ]),
    ).toEqual([
      [0, 0, 30],
      [1, 30, 50],
    ])
  })

  it('leaves a silent letter without times, and holds the letter before a sound that is not written', () => {
    expect(
      times('قَالُواْ', [
        ['قَ', 0, 10],
        ['ا', 10, 30],
        ['لُ', 30, 40],
        ['و', 40, 60],
      ]).map(([letter]) => letter),
    ).toEqual([0, 1, 2, 3])
    expect(
      times('لِلَّهِ', [
        ['لِ', 0, 10],
        ['لَّ', 10, 30],
        ['ٰ', 30, 60],
        ['هِ', 60, 70],
      ]),
    ).toEqual([
      [0, 0, 10],
      [1, 10, 60],
      [2, 60, 70],
    ])
  })

  it('keeps an opening letter lit for its whole name', () => {
    const names: [string, number, number][] = [...'الفلامميم'].map((letter, index) => [
      letter,
      index * 10,
      index * 10 + 10,
    ])
    expect(times('الٓمٓ', names, { key: '2:1' })).toEqual([
      [0, 0, 30],
      [1, 30, 60],
      [2, 60, 90],
    ])
  })

  it('takes a word recited twice in a row as two recitals', () => {
    const word = (from: number): [string, number, number][] => [
      ['قُ', from, from + 50],
      ['لۡ', from + 50, from + 100],
    ]
    expect(times('قُلۡ', [...word(0), ...word(500)], { again: [500] })).toEqual([
      [0, 0, 50],
      [1, 50, 100],
      [0, 500, 550],
      [1, 550, 600],
    ])
  })
})
