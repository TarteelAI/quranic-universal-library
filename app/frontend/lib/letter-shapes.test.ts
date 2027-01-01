// @vitest-environment node
import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadShaper } from './letter-shapes'

// A font of the repo. It has no Arabic, but HarfBuzz shapes its letters in the same way.
const FONT = readFileSync('app/assets/fonts/OpenSauceOne-Regular.ttf')
const serve = (status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(new Uint8Array(FONT), { status }))),
  )

describe('loadShaper', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws a word as one shape for each letter, from left to right and above the baseline', async () => {
    serve()
    const draw = await loadShaper('/font.ttf')
    const { width, unit, shapes } = draw('HI')

    expect(unit).toBeGreaterThan(0)
    expect(shapes.map(({ letters }) => letters)).toEqual([[0], [1]])
    const points = shapes.map(({ path }) =>
      [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]),
    )
    expect(Math.max(...points[0].map(([x]) => x))).toBeLessThan(Math.min(...points[1].map(([x]) => x)))
    expect(Math.max(...points[1].map(([x]) => x))).toBeLessThanOrEqual(width)
    expect(Math.max(...points.flat().map(([, y]) => y))).toBe(0)
    expect(draw('HI')).toBe(draw('HI'))
  })

  it('loads a font once, and again after it could not be loaded', async () => {
    serve(404)
    await expect(loadShaper('/late.ttf')).rejects.toThrow('Font 404')
    serve()
    await loadShaper('/late.ttf')
    await loadShaper('/late.ttf')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
