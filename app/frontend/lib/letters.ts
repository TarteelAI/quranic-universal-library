// The letter timings of a recitation, matched to the letters of the words on screen.
//
// The timings spell a word in their own way (three spellings are in use: with marks, without, with the
// marks timed apart), so letters are matched in order, by an alignment, and never by position. They are a
// layer of their own beside the word timings: the two can disagree, so a player lights one or the other.

/** A recited letter as the data holds it: its word (from 1), its text, its start and end in milliseconds. */
export type LetterRow = [word: number, letter: string, from: number, to: number]

/** A letter of a word on screen that is recited: the word (from 1) and the letter's index in lettersOf. */
export interface LetterTime {
  word: number
  letter: number
  from: number
  to: number
}

/** Reads back the short form the server sends (Audio::LetterTimings.pack). */
export function unpackLetters(packed: (number | string)[][]): LetterRow[] {
  return packed.flatMap(([word, start, ...rest]) => {
    const rows: LetterRow[] = []
    let clock = start as number
    for (let index = 0; index < rest.length; index += 2) {
      const from = clock
      clock += rest[index + 1] as number
      // An empty text only moves the clock.
      if (rest[index] === '') continue
      for (const letter of (rest[index] as string).split('|')) rows.push([word as number, letter, from, clock])
    }
    return rows
  })
}

// The signs that ride on the letter before them. ٰ ۥ ۦ are not among them: they carry a held vowel.
const MARK = /[\u034f\u064b-\u065f\u06d6-\u06e4\u06e7-\u06ed\u08f0-\u08f2\u0640]/
const TATWEEL = '\u0640'
// A hamza with no carrier (ـٔ) is a letter of its own.
const HAMZA = '\u0654'
const HAMZA_CARRIERS = new Set('وياىئؤأإ\u06e5\u06e6')

const isLetter = (char: string) => !MARK.test(char)

// Letters that the spellings write differently.
const VARIANTS: Record<string, string> = {
  ٱ: 'ا',
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  '\u0670': 'ا',
  ء: 'ا',
  '\u0654': 'ا',
  ى: 'ي',
  ئ: 'ي',
  '\u06e6': 'ي',
  ی: 'ي',
  ؤ: 'و',
  '\u06e5': 'و',
  ة: 'ه',
  '\u06e8': 'ن',
}
const fold = (letter: string) => VARIANTS[letter] ?? letter

/** A letter of a word with the marks it carries: the word's characters from `from` up to `to`. */
export interface WordLetter {
  char: string
  from: number
  to: number
}

/** The letters of a word as it is written. */
export function lettersOf(word: string): WordLetter[] {
  const chars = [...word]
  const letters: WordLetter[] = []
  // Whether the marks that start here hold a hamza without a carrier.
  const bareHamza = (start: number) => {
    const char = chars[start]
    const last = letters.at(-1)
    if (char !== TATWEEL && !(char === HAMZA && last && !HAMZA_CARRIERS.has(last.char))) return false
    let end = start + 1
    while (end < chars.length && !isLetter(chars[end])) end++
    return chars.slice(start, end).includes(HAMZA)
  }
  chars.forEach((char, index) => {
    const last = letters.at(-1)
    if (last?.char !== HAMZA && bareHamza(index)) letters.push({ char: HAMZA, from: index, to: index + 1 })
    else if (isLetter(char) || !last) letters.push({ char, from: index, to: index + 1 })
    else last.to = index + 1
  })
  return letters
}

interface Sound {
  char: string
  from: number
  to: number
}

// Two timings this close (ms) follow on from each other.
const TOUCHING = 20

// The timed letters without their marks. A mark timed apart lengthens its letter, unless it shares the time
// of the letter that follows.
function soundsOf(rows: LetterRow[]): Sound[] {
  const sounds: Sound[] = []
  rows.forEach(([, text, from, to], index) => {
    const letters = [...text].filter(isLetter)
    if (letters.length === 0 && text.includes(HAMZA)) letters.push(HAMZA)
    for (const char of letters) sounds.push({ char, from, to })
    if (letters.length > 0) return

    const last = sounds.at(-1)
    const next = rows[index + 1]
    const shared = next && next[2] === from && next[3] === to && [...next[1]].some(isLetter)
    if (last && !shared && to > last.to && from <= last.to + TOUCHING) last.to = to
  })
  return sounds
}

const SKIP = 1
function difference(a: string, b: string) {
  if (a === b) return 0
  return fold(a) === fold(b) ? 0.2 : 3
}

// Which written letter each sound is, as [letter, sound] pairs in order: the cheapest way to turn one list
// into the other (edit distance), where two different letters are never paired.
function align(written: string[], sounds: string[]): [number, number][] {
  const cost = Array.from({ length: written.length + 1 }, () => new Float64Array(sounds.length + 1))
  for (let i = 0; i <= written.length; i++) cost[i][0] = i * SKIP
  for (let j = 0; j <= sounds.length; j++) cost[0][j] = j * SKIP
  for (let i = 1; i <= written.length; i++)
    for (let j = 1; j <= sounds.length; j++)
      cost[i][j] = Math.min(
        cost[i - 1][j - 1] + difference(written[i - 1], sounds[j - 1]),
        cost[i - 1][j] + SKIP,
        cost[i][j - 1] + SKIP,
      )

  const pairs: [number, number][] = []
  let i = written.length
  let j = sounds.length
  while (i > 0 && j > 0) {
    const between = difference(written[i - 1], sounds[j - 1])
    if (Math.abs(cost[i][j] - (cost[i - 1][j - 1] + between)) < 1e-6) {
      if (between < 1) pairs.push([i - 1, j - 1])
      i--
      j--
    } else if (Math.abs(cost[i][j] - (cost[i - 1][j] + SKIP)) < 1e-6) i--
    else j--
  }
  return pairs.reverse()
}

// The names of the letters that open some surahs, which are recited one by one: الٓمٓ is "alif lam mim".
const NAMES: Record<string, string> = {
  ا: 'الف',
  ل: 'لام',
  م: 'ميم',
  ص: 'صاد',
  ر: 'را',
  ك: 'كاف',
  ه: 'ها',
  ي: 'يا',
  ع: 'عين',
  ط: 'طا',
  س: 'سين',
  ح: 'حا',
  ق: 'قاف',
  ن: 'نون',
}
// The ayahs whose first word is such letters.
const OPENINGS = new Set(
  (
    '2:1 3:1 7:1 10:1 11:1 12:1 13:1 14:1 15:1 19:1 20:1 26:1 27:1 28:1 29:1 30:1 31:1 32:1 36:1 38:1 40:1 41:1 ' +
    '42:1 42:2 43:1 44:1 45:1 46:1 50:1 68:1'
  ).split(' '),
)

// The times of a word's letters in one recital of it.
function timesOf(text: string, rows: LetterRow[], opening: boolean): LetterTime[] {
  const word = rows[0][0]
  const written = lettersOf(text)
  const sounds = soundsOf(rows)

  if (opening && sounds.length > written.length) {
    // Each written letter takes the time of its whole name, and the last one what is left.
    let at = 0
    return written.flatMap(({ char }, letter) => {
      const length = letter === written.length - 1 ? sounds.length - at : (NAMES[fold(char)]?.length ?? 1)
      const name = sounds.slice(at, at + length)
      at += length
      if (name.length === 0) return []
      return [{ word, letter, from: Math.min(...name.map((s) => s.from)), to: Math.max(...name.map((s) => s.to)) }]
    })
  }

  const pairs = align(
    written.map(({ char }) => char),
    sounds.map(({ char }) => char),
  )
  const times = pairs.map(([letter, sound]) => ({ word, letter, from: sounds[sound].from, to: sounds[sound].to }))
  // A sound the text does not write (the long ā of ٱللَّه) keeps the letter before it lit.
  sounds.forEach((sound, index) => {
    if (pairs.some(([, paired]) => paired === index)) return
    if (times.some(({ from, to }) => from <= sound.from && to >= sound.to)) return
    const before = pairs.filter(([, paired]) => paired < index).length - 1
    if (before !== -1 && sound.from <= times[before].to + TOUCHING)
      times[before].to = Math.max(times[before].to, sound.to)
  })
  return times
}

// How far apart (ms) a word's start can be in the two layers.
const LAYER_SLACK = 30

// The rows in runs, one for each recital of a word. A word recited twice in a row is one run of letters in
// the data; the starts of its word timings say where the second begins.
function recitals(rows: LetterRow[], times: [number, number, number][]): LetterRow[][] {
  const runs: LetterRow[][] = []
  for (const row of rows) {
    const run = runs.at(-1)
    if (run && run[0][0] === row[0]) run.push(row)
    else runs.push([row])
  }
  return runs.flatMap((run) => {
    const again = times
      .filter(([word]) => word === run[0][0])
      .slice(1)
      .map(([, from]) => from)
      .filter((from) => from > run[0][2] + LAYER_SLACK && from <= run.at(-1)![2] + LAYER_SLACK)
    const parts: LetterRow[][] = [[]]
    for (const row of run) {
      if (again.length > 0 && row[2] >= again[0] - LAYER_SLACK) {
        again.shift()
        if (parts.at(-1)!.length > 0) parts.push([])
      }
      parts.at(-1)!.push(row)
    }
    return parts
  })
}

/** An ayah as a recitation preview holds it. */
export interface LetteredAyah {
  key: string
  words: string[]
  times: [number, number, number][]
  letters: (number | string)[][]
}

/** The times of the letters on screen of an ayah, in the order recited; none when it has no letter timings. */
export function letterTimes({ key, words, times, letters }: LetteredAyah): LetterTime[] {
  return recitals(unpackLetters(letters), times).flatMap((rows) => {
    const word = rows[0][0]
    const text = words[word - 1]
    return text ? timesOf(text, rows, word === 1 && OPENINGS.has(key)) : []
  })
}
