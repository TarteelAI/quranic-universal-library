// Camera and layout for the component canvas: pure functions, no DOM and no sample data.
// A world point p shows on screen at p * zoom + (x, y).

export type Camera = { x: number; y: number; zoom: number }
export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Rect = Point & Size

// Low enough that fit-all shows the whole world on a phone.
export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 4
// How far the camera may pan, in screen px. Far past any layout, small enough to stay finite.
export const MAX_OFFSET = 100_000
// Where reset puts the world origin: clear of the toolbar at the top left.
export const DEFAULT_CAMERA: Camera = { x: 48, y: 88, zoom: 1 }

export const STORAGE_KEY = 'qul-canvas:camera'
const STORAGE_VERSION = 1
// A stored camera is about 50 characters; anything much longer is not ours.
const MAX_STORED_LENGTH = 256

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export const clampZoom = (zoom: number) => clamp(Number.isFinite(zoom) ? zoom : 1, MIN_ZOOM, MAX_ZOOM)

export function clampCamera({ x, y, zoom }: Camera): Camera {
  return {
    x: clamp(Number.isFinite(x) ? x : DEFAULT_CAMERA.x, -MAX_OFFSET, MAX_OFFSET),
    y: clamp(Number.isFinite(y) ? y : DEFAULT_CAMERA.y, -MAX_OFFSET, MAX_OFFSET),
    zoom: clampZoom(zoom),
  }
}

// Keeps at least `margin` px of the world (screen size at the camera's zoom) inside the viewport,
// so no camera, stored or panned, shows only empty canvas.
export function clampToWorld(camera: Camera, world: Rect, viewport: Size, margin = 64): Camera {
  const { zoom } = camera
  const limit = (value: number, start: number, size: number, viewSize: number) => {
    const edge = Math.min(margin, (size * zoom) / 2, viewSize / 2)
    return clamp(value, edge - (start + size) * zoom, viewSize - edge - start * zoom)
  }
  return {
    x: limit(camera.x, world.x, world.width, viewport.width),
    y: limit(camera.y, world.y, world.height, viewport.height),
    zoom,
  }
}

export const panBy = (camera: Camera, dx: number, dy: number) =>
  clampCamera({ ...camera, x: camera.x + dx, y: camera.y + dy })

// Zooms to `zoom` keeping the world point under the screen point `at` where it is.
export function zoomAt(camera: Camera, zoom: number, at: Point): Camera {
  const next = clampZoom(zoom)
  const scale = next / camera.zoom
  return clampCamera({ x: at.x - (at.x - camera.x) * scale, y: at.y - (at.y - camera.y) * scale, zoom: next })
}

export const toWorld = (camera: Camera, point: Point): Point => ({
  x: (point.x - camera.x) / camera.zoom,
  y: (point.y - camera.y) / camera.zoom,
})

// The camera that shows `bounds` (world) whole and centred in the viewport, never above 100%:
// fitting spreads the view, it never enlarges components.
export function fitBounds(bounds: Rect, viewport: Rect, padding = 48): Camera {
  const width = Math.max(1, viewport.width - padding * 2)
  const height = Math.max(1, viewport.height - padding * 2)
  const zoom = clampZoom(Math.min(1, width / Math.max(1, bounds.width), height / Math.max(1, bounds.height)))
  return clampCamera({
    x: viewport.x + (viewport.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: viewport.y + (viewport.height - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  })
}

// The smallest pan that brings `target` (screen px) inside the viewport with a margin. Returns
// the camera unchanged when it is already in view; a target larger than the view shows its top left.
export function reveal(camera: Camera, target: Rect, viewport: Rect, margin = 32): Camera {
  const shift = (start: number, size: number, viewStart: number, viewSize: number) => {
    if (start < viewStart + margin || size > viewSize - margin * 2) return viewStart + margin - start
    const overflow = start + size - (viewStart + viewSize - margin)
    return overflow > 0 ? -overflow : 0
  }
  const dx = shift(target.x, target.width, viewport.x, viewport.width)
  const dy = shift(target.y, target.height, viewport.y, viewport.height)
  return dx === 0 && dy === 0 ? camera : panBy(camera, dx, dy)
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  const left = Math.min(...rects.map((r) => r.x))
  const top = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// How many layout columns for `count` groups: wide groups, so fewer columns than rows.
export const columnCount = (count: number) => Math.max(1, Math.ceil(Math.sqrt(count) / 1.2))

// Places groups top to bottom in columns, in order, from their measured sizes. A group keeps its
// column whatever its size, so a group that grows only moves the groups below it (and the
// columns to its right, if it widens); nothing overlaps.
export function packGroups(sizes: Size[], columns = columnCount(sizes.length), gap = 96): Point[] {
  const perColumn = Math.max(1, Math.ceil(sizes.length / columns))
  const positions: Point[] = []
  let x = 0
  for (let start = 0; start < sizes.length; start += perColumn) {
    const column = sizes.slice(start, start + perColumn)
    let y = 0
    for (const size of column) {
      positions.push({ x, y })
      y += size.height + gap
    }
    x += Math.max(...column.map((size) => size.width)) + gap
  }
  return positions
}

// Reads a stored camera. Malformed, oversized and unknown-version data give null (use defaults).
// Version 1 is the first format, so there is nothing older to migrate yet; a later format adds
// its migration from 1 here.
export function parseCamera(raw: string | null): Camera | null {
  if (!raw || raw.length > MAX_STORED_LENGTH) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const { v, x, y, zoom } = data as Record<string, unknown>
  if (v !== STORAGE_VERSION) return null
  if (![x, y, zoom].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  if ((zoom as number) <= 0) return null
  return clampCamera({ x: x as number, y: y as number, zoom: zoom as number })
}

export function serializeCamera(camera: Camera): string {
  const { x, y, zoom } = clampCamera(camera)
  const round = (n: number) => Math.round(n * 100) / 100
  return JSON.stringify({ v: STORAGE_VERSION, x: round(x), y: round(y), zoom: Math.round(zoom * 10_000) / 10_000 })
}

// Storage can be missing, blocked or full: reading then gives null and saving does nothing.
export function loadCamera(storage: Pick<Storage, 'getItem'> | undefined): Camera | null {
  try {
    return parseCamera(storage?.getItem(STORAGE_KEY) ?? null)
  } catch {
    return null
  }
}

export function saveCamera(storage: Pick<Storage, 'setItem'> | undefined, camera: Camera) {
  try {
    storage?.setItem(STORAGE_KEY, serializeCamera(camera))
  } catch {
    // Quota or access error: the camera lasts until the next load.
  }
}
