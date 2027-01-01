import * as React from 'react'

import type { LetterPlace } from '@/lib/highlight'
import type { DrawWord } from '@/lib/letter-shapes'
import { lettersOf } from '@/lib/letters'
import { cn } from '@/lib/utils'
import type { PreviewsRecitationPassage } from '@/types/serializers'

import type { Lit } from './use-recitation'

/** How an ayah shows while a recording is followed letter by letter. */
export interface AyahLetters {
  /** What is lit in it, each as "word.letter" */
  lit: string
  /** The last letter read: those after it are still to come. Null when none is. */
  front: Pick<LetterPlace, 'word' | 'letter'> | null
}

// The same two for every ayah that is not being recited, so those do not render again.
const READ: AyahLetters = { lit: '', front: { word: Infinity, letter: Infinity } }
const TO_COME: AyahLetters = { lit: '', front: null }

/** The letters of the ayah at `index`; undefined while the words' layer is shown. */
export function ayahLetters({ letters }: Lit, index: number): AyahLetters | undefined {
  if (!letters) return undefined
  const { lit, front } = letters
  const here = lit.filter(({ ayah }) => ayah === index)
  if (front?.ayah === index || here.length > 0)
    return {
      lit: here.map(({ word, letter }) => `${word}.${letter}`).join(' '),
      front: front && (front.ayah > index ? READ.front : front.ayah === index ? front : null),
    }
  return front && front.ayah > index ? READ : TO_COME
}

const COMING = 'text-foreground/35'

// An ayah's words and its end sign, with the word being recited lit (its number, from 1), or the whole
// ayah (`lit`) where the recording has no word timings. With `onWord` a timed word can be pressed; it stays out
// of the tab order, since a long surah has thousands. A no-break space ties the end sign to the last
// word, so no line starts with it. Memoised: a surah's other ayahs do not render again as the
// highlight moves.
//
// With `letters` the recording is followed letter by letter: what is still to come is dimmed, and with
// `draw` the letters being recited take a colour. An ayah without letter timings stays text.
export const AyahWords = React.memo(function AyahWords({
  ayah,
  word,
  lit = false,
  letters,
  draw = null,
  onWord,
}: {
  ayah: PreviewsRecitationPassage
  word: number | null
  lit?: boolean
  letters?: AyahLetters
  draw?: DrawWord | null
  onWord?: (ayah: PreviewsRecitationPassage, word: number) => void
}) {
  const timed = new Set(onWord ? ayah.times.map(([number]) => number) : [])
  const byLetter = letters !== undefined && ayah.letters.length > 0
  return (
    <span
      data-words={ayah.key}
      data-lit={lit || undefined}
      className={cn('box-decoration-clone rounded-md', lit && 'bg-highlight', letters?.front === null && COMING)}
    >
      {ayah.words.map((text, index) => {
        const number = index + 1
        const current = number === word && !byLetter
        const front = letters?.front
        const className = cn(
          'rounded-md px-0.5 py-1 transition-colors duration-100',
          current && 'bg-highlight',
          front && number > front.word && COMING,
        )
        const content =
          draw && byLetter ? (
            <LetterWord
              text={text}
              draw={draw}
              lit={litIn(letters.lit, number)}
              front={front?.word === number ? front.letter : Infinity}
            />
          ) : (
            text
          )
        const state = {
          'data-word': number,
          'data-lit': current || undefined,
          'data-reading': (byLetter && number === word) || undefined,
        }
        return (
          <React.Fragment key={number}>
            {index > 0 && ' '}
            {timed.has(number) ? (
              <button
                type="button"
                tabIndex={-1}
                {...state}
                onClick={() => onWord?.(ayah, number)}
                className={cn(className, 'cursor-pointer', !current && 'hover:bg-foreground/5')}
              >
                {content}
              </button>
            ) : (
              <span {...state} className={className}>
                {content}
              </span>
            )}
          </React.Fragment>
        )
      })}
      {ayah.marker && `\u00a0${ayah.marker}`}
    </span>
  )
})

// The letters lit in one word, out of an ayah's.
function litIn(lit: string, word: number) {
  return lit
    .split(' ')
    .filter((key) => key.startsWith(`${word}.`))
    .map((key) => key.slice(key.indexOf('.') + 1))
    .join(' ')
}

// How far above the baseline the drawing's own box reaches (em). The letters overflow it, so the line keeps
// the height its text gives it.
const RISE = 0.6

// A word drawn as a shape for each letter, in the size and place of its text. `front` is the last letter
// read, and `lit` the letters being recited, as indexes with spaces between them.
const LetterWord = React.memo(function LetterWord({
  text,
  draw,
  lit,
  front,
}: {
  text: string
  draw: DrawWord
  lit: string
  front: number
}) {
  const { width, unit, shapes } = draw(text)
  const now = lit === '' ? [] : lit.split(' ').map(Number)
  const last = lettersOf(text).length - 1
  return (
    <span className="relative">
      <svg
        aria-hidden="true"
        viewBox={`0 ${-RISE * unit} ${width} ${RISE * unit}`}
        className="inline-block overflow-visible align-baseline"
        style={{ width: `${width / unit}em`, height: `${RISE}em` }}
      >
        {shapes.map(({ letters, sign, path }) => {
          const on = !sign && letters.some((letter) => now.includes(letter))
          const coming = !on && letters[0] > front && !(sign && front >= last)
          return (
            <path
              key={`${letters[0]}${sign}`}
              d={path}
              data-letter={letters[0]}
              data-lit={on || undefined}
              className={cn(
                'fill-current transition-[fill] duration-200 motion-reduce:transition-none',
                on && 'fill-letter duration-30',
                coming && 'fill-foreground/35',
              )}
            />
          )
        })}
      </svg>
      <span className="sr-only">{text}</span>
    </span>
  )
})
