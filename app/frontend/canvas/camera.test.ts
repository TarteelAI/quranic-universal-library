import { describe, expect, it } from 'vitest'

import {
  clampCamera,
  clampToWorld,
  DEFAULT_CAMERA,
  fitBounds,
  loadCamera,
  MAX_OFFSET,
  MAX_ZOOM,
  MIN_ZOOM,
  packGroups,
  parseCamera,
  reveal,
  saveCamera,
  serializeCamera,
  STORAGE_KEY,
  toWorld,
  zoomAt,
} from './camera'

describe('clampCamera', () => {
  it('keeps the zoom and position inside their bounds', () => {
    expect(clampCamera({ x: 1e9, y: -1e9, zoom: 99 })).toEqual({ x: MAX_OFFSET, y: -MAX_OFFSET, zoom: MAX_ZOOM })
    expect(clampCamera({ x: 0, y: 0, zoom: 0.001 }).zoom).toBe(MIN_ZOOM)
  })

  it('replaces values that are not finite', () => {
    expect(clampCamera({ x: Number.NaN, y: Infinity, zoom: Number.NaN })).toEqual({
      x: DEFAULT_CAMERA.x,
      y: DEFAULT_CAMERA.y,
      zoom: 1,
    })
  })
})

describe('clampToWorld', () => {
  const world = { x: 0, y: 0, width: 1000, height: 500 }
  const viewport = { width: 400, height: 300 }

  it('brings a camera far from the world back to its edge', () => {
    expect(clampToWorld({ x: 1e5, y: -1e5, zoom: 1 }, world, viewport)).toEqual({ x: 336, y: -436, zoom: 1 })
  })

  it('leaves a camera that shows the world alone', () => {
    const camera = { x: -200, y: -100, zoom: 1 }
    expect(clampToWorld(camera, world, viewport)).toEqual(camera)
  })
})

describe('zoomAt', () => {
  it('keeps the world point under the cursor where it is', () => {
    const camera = { x: 120, y: -40, zoom: 0.8 }
    const cursor = { x: 500, y: 300 }
    const before = toWorld(camera, cursor)
    const after = toWorld(zoomAt(camera, 2, cursor), cursor)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('stops at the zoom limits', () => {
    expect(zoomAt(DEFAULT_CAMERA, 100, { x: 0, y: 0 }).zoom).toBe(MAX_ZOOM)
    expect(zoomAt(DEFAULT_CAMERA, 0, { x: 0, y: 0 }).zoom).toBe(MIN_ZOOM)
  })
})

describe('fitBounds', () => {
  const viewport = { x: 0, y: 0, width: 1000, height: 800 }

  it('centres the bounds and never zooms past 100%', () => {
    expect(fitBounds({ x: 0, y: 0, width: 100, height: 100 }, viewport)).toEqual({ x: 450, y: 350, zoom: 1 })
  })

  it('zooms out until large bounds fit inside the padding', () => {
    const camera = fitBounds({ x: 0, y: 0, width: 4000, height: 1000 }, viewport, 50)
    expect(camera.zoom).toBeCloseTo(900 / 4000)
    expect(camera.x).toBeCloseTo(50)
  })
})

describe('reveal', () => {
  const viewport = { x: 0, y: 0, width: 1000, height: 800 }

  it('leaves the camera alone when the target is in view', () => {
    const camera = { x: 0, y: 0, zoom: 1 }
    expect(reveal(camera, { x: 100, y: 100, width: 50, height: 20 }, viewport)).toBe(camera)
  })

  it('pans just enough to show a target off either edge', () => {
    const camera = { x: 0, y: 0, zoom: 1 }
    expect(reveal(camera, { x: 1200, y: 100, width: 50, height: 20 }, viewport, 32)).toEqual({ x: -282, y: 0, zoom: 1 })
    expect(reveal(camera, { x: 100, y: -300, width: 50, height: 20 }, viewport, 32)).toEqual({ x: 0, y: 332, zoom: 1 })
  })
})

describe('packGroups', () => {
  it('stacks groups in columns with a gap, so none overlap', () => {
    const sizes = [
      { width: 300, height: 100 },
      { width: 500, height: 200 },
      { width: 200, height: 50 },
      { width: 100, height: 100 },
    ]
    expect(packGroups(sizes, 2, 10)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 110 },
      { x: 510, y: 0 },
      { x: 510, y: 60 },
    ])
  })

  it('moves only the groups below a group that grows', () => {
    const before = packGroups(
      [
        { width: 100, height: 100 },
        { width: 100, height: 100 },
        { width: 100, height: 100 },
      ],
      3,
      10,
    )
    const after = packGroups(
      [
        { width: 100, height: 400 },
        { width: 100, height: 100 },
        { width: 100, height: 100 },
      ],
      3,
      10,
    )
    expect(after).toEqual(before)
  })
})

describe('parseCamera', () => {
  it('reads the current format', () => {
    expect(parseCamera(serializeCamera({ x: 10.5, y: -20, zoom: 0.75 }))).toEqual({ x: 10.5, y: -20, zoom: 0.75 })
  })

  it('clamps stored values that are out of bounds', () => {
    expect(parseCamera(JSON.stringify({ v: 1, x: 1e7, y: 0, zoom: 50 }))).toEqual({
      x: MAX_OFFSET,
      y: 0,
      zoom: MAX_ZOOM,
    })
  })

  it.each([
    ['nothing stored', null],
    ['an empty string', ''],
    ['invalid JSON', '{"v":1,'],
    ['a non-object', '42'],
    ['null', 'null'],
    ['a string zoom', '{"v":1,"x":0,"y":0,"zoom":"2"}'],
    ['a missing field', '{"v":1,"x":0,"zoom":1}'],
    ['a zero zoom', '{"v":1,"x":0,"y":0,"zoom":0}'],
    ['no version', '{"x":0,"y":0,"zoom":1}'],
    ['an unknown version', '{"v":2,"x":0,"y":0,"zoom":1}'],
    ['oversized data', JSON.stringify({ v: 1, x: 0, y: 0, zoom: 1, pad: 'x'.repeat(500) })],
  ])('gives null (defaults) for %s', (_, raw) => {
    expect(parseCamera(raw)).toBeNull()
  })
})

describe('loadCamera and saveCamera', () => {
  it('round-trips through storage under the canvas key', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }
    saveCamera(storage, { x: 1, y: 2, zoom: 1.5 })
    expect([...store.keys()]).toEqual([STORAGE_KEY])
    expect(loadCamera(storage)).toEqual({ x: 1, y: 2, zoom: 1.5 })
  })

  it('survives storage that is missing, blocked or full', () => {
    const throwing = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(loadCamera(undefined)).toBeNull()
    expect(loadCamera(throwing)).toBeNull()
    expect(() => saveCamera(throwing, DEFAULT_CAMERA)).not.toThrow()
    expect(() => saveCamera(undefined, DEFAULT_CAMERA)).not.toThrow()
  })
})
