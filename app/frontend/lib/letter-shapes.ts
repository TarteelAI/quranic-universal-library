import * as React from 'react'

import type { FontFiles } from '@/types/serializers'

import { lettersOf } from './letters'

// Draws a word as one shape for each letter, in the font the text is set in, so a letter can take a colour
// of its own. The browser cannot do that to a joined word safely: a <span> for each letter breaks the
// spacing in Safari, and the CSS Custom Highlight API cuts off parts of the letters in Chrome. HarfBuzz
// shapes the word as the browser does, and its glyphs say which letter they belong to.

/** A shape of a word. `letters` are the ones it draws: more than one where the font joins them in one glyph. */
export interface LetterShape {
  letters: number[]
  /** A pause sign over the last letter: it is not recited, so it never lights */
  sign: boolean
  path: string
}

/** A word's shapes in font units, `unit` to the em, drawn from the baseline up (negative y). */
export interface WordShape {
  width: number
  unit: number
  shapes: LetterShape[]
}

export type DrawWord = (word: string) => WordShape

const PAUSE_SIGN = /[\u06d6-\u06db\u06de\u06e9]/
// The name of Allah is one glyph for its last three letters, which stays whole.
const ALLAH = /ل\p{M}*ل\p{M}*ه/u

type HarfBuzz = typeof import('harfbuzzjs')

// Moves a glyph to its place in the word and turns it upside down: fonts count up, SVG counts down.
function place(path: string, x: number, y: number) {
  return path.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, px, py) => `${Number(px) + x},${-(Number(py) + y)}`)
}

function shaper(hb: HarfBuzz, data: ArrayBuffer): DrawWord {
  const face = new hb.Face(new hb.Blob(data))
  const font = new hb.Font(face)
  const drawn = new Map<string, WordShape>()

  // The word's glyphs, each with the character it comes from, and the letters that have no glyph of their own.
  function shape(word: string, features: InstanceType<HarfBuzz['Feature']>[]) {
    const buffer = new hb.Buffer()
    buffer.addText(word)
    buffer.guessSegmentProperties()
    buffer.setClusterLevel(hb.ClusterLevel.CHARACTERS)
    hb.shape(font, buffer, features)
    let x = 0
    const glyphs = buffer.getGlyphInfosAndPositions().map((glyph) => {
      const path = place(font.glyphToPath(glyph.codepoint), x + (glyph.xOffset ?? 0), glyph.yOffset ?? 0)
      x += glyph.xAdvance ?? 0
      return { at: glyph.cluster, path }
    })
    const own = new Set(glyphs.map(({ at }) => at))
    const joined = lettersOf(word).map(({ from, char }) => char.trim() !== '' && !own.has(from))
    return { width: x, glyphs, joined }
  }

  return function draw(word) {
    const known = drawn.get(word)
    if (known) return known

    let result = shape(word, [])
    // The font draws a few whole words (بسم) as one glyph. Without its contextual forms they have a glyph for
    // each letter.
    if (result.joined.filter(Boolean).length > 1 && !ALLAH.test(word)) result = shape(word, [new hb.Feature('calt', 0)])

    const letters = lettersOf(word)
    const shapes = new Map<string, LetterShape>()
    for (const { at, path } of result.glyphs) {
      if (path === '') continue
      const letter = Math.max(letters.filter(({ from }) => from <= at).length - 1, 0)
      const sign = PAUSE_SIGN.test(word[at])
      const key = `${letter}${sign}`
      const shape = shapes.get(key) ?? { letters: [letter], sign, path: '' }
      shape.path += path
      // The glyph of the letter itself, not of a mark, also draws the letters after it that have none.
      if (at === letters[letter].from) for (let next = letter + 1; result.joined[next]; next++) shape.letters.push(next)
      shapes.set(key, shape)
    }
    const drawing = { width: result.width, unit: face.upem, shapes: [...shapes.values()] }
    drawn.set(word, drawing)
    return drawing
  }
}

const loaded = new Map<string, Promise<DrawWord>>()

// HarfBuzz reads TrueType, not WOFF2, so the font is fetched once more, in that format.
export function loadShaper(url: string) {
  const known = loaded.get(url)
  if (known) return known
  const loading = Promise.all([
    import('harfbuzzjs'),
    fetch(url).then((response) => {
      if (!response.ok) throw new Error(`Font ${response.status}`)
      return response.arrayBuffer()
    }),
  ]).then(([hb, data]) => shaper(hb, data))
  loaded.set(url, loading)
  // The next player that needs it tries again.
  loading.catch(() => loaded.delete(url))
  return loading
}

/**
 * Draws words in `font` letter by letter. Null until HarfBuzz and the font are in, which are loaded once
 * `wanted`, and for good when they cannot be: the player then lights whole words.
 */
export function useLetterShapes(font: FontFiles | null, wanted: boolean): DrawWord | null {
  const url = font?.sources.find(({ format }) => format === 'truetype')?.url
  const [shaper, setShaper] = React.useState<{ url: string; draw: DrawWord } | null>(null)

  React.useEffect(() => {
    if (!wanted || !url) return
    let current = true
    loadShaper(url).then(
      (draw) => current && setShaper({ url, draw }),
      () => {},
    )
    return () => {
      current = false
    }
  }, [url, wanted])

  return shaper && shaper.url === url ? shaper.draw : null
}
