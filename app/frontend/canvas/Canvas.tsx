import { MoonIcon, RotateCcwIcon, ScanIcon } from 'lucide-react'
import { router } from '@inertiajs/react'
import { toast } from 'sonner'
import {
  Component,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { chooseTheme, useTheme } from '@/lib/theme'

import {
  clampToWorld,
  DEFAULT_CAMERA,
  fitBounds,
  loadCamera,
  packGroups,
  panBy,
  reveal,
  saveCamera,
  unionRects,
  zoomAt,
  type Camera,
  type Point,
  type Rect,
  type Size,
} from './camera'
import { groups } from './groups'
import type { CanvasGroup } from './types'

const GROUP_PADDING = 40
const SLOT_GAP_X = 48
const SLOT_GAP_Y = 40
// Screen space the toolbar (top) and the drop comment bar (bottom right) cover.
const INSET_TOP = 64
const INSET_BOTTOM = 64
const HASH_PREFIX = '#canvas/'
const ARROW_STEP = 64
const SETTLE_MS = 200
const SAVE_MS = 300
const EASE_MS = 240

const groupWidth = (group: CanvasGroup) =>
  group.columns * group.slotWidth + (group.columns - 1) * SLOT_GAP_X + GROUP_PADDING * 2 + 2

const sameSize = (a: Size | undefined, b: Size) => a?.width === b.width && a?.height === b.height

function storage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

// The part of the screen the canvas shows content in: below the toolbar, above the comment bar.
const visibleArea = (): Rect => ({
  x: 0,
  y: INSET_TOP,
  width: window.innerWidth,
  height: Math.max(1, window.innerHeight - INSET_TOP - INSET_BOTTOM),
})

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// True when an element between `target` and `stop` can scroll in the wheel's direction, so the
// wheel belongs to that element (nested scrolling inside a preview).
function scrollsNatively(target: EventTarget | null, dx: number, dy: number, stop: Element) {
  for (let el = target instanceof Element ? target : null; el && el !== stop; el = el.parentElement) {
    const style = getComputedStyle(el)
    const scrollY = /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight
    const scrollX = /auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth
    if (scrollY && ((dy < 0 && el.scrollTop > 0) || (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight)))
      return true
    if (scrollX && ((dx < 0 && el.scrollLeft > 0) || (dx > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth)))
      return true
  }
  return false
}

// The group a #canvas/<id> address names, if any.
// A camera the visitor moves no longer shows the linked group: the address drops the hash, so a
// reload keeps the stored camera instead of jumping back to the group.
const leaveHash = () => {
  if (hashGroup())
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
}

const hashGroup = () =>
  window.location.hash.startsWith(HASH_PREFIX)
    ? decodeURIComponent(window.location.hash.slice(HASH_PREFIX.length))
    : null

const isPanSurface = (target: EventTarget | null) => target instanceof Element && target.hasAttribute('data-canvas-pan')

const linksOff = () => toast('Links are off in the canvas', { id: 'canvas-links-off' })

// The zoom readout's own store, so a zoom frame re-renders the readout and nothing else.
function createZoomStore() {
  let percent = 100
  const listeners = new Set<() => void>()
  return {
    get: () => percent,
    set(next: number) {
      if (next === percent) return
      percent = next
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
type ZoomStore = ReturnType<typeof createZoomStore>

function ZoomReadout({ store }: { store: ZoomStore }) {
  const percent = useSyncExternalStore(store.subscribe, store.get)
  return (
    <output aria-label="Zoom" aria-live="off" className="w-12 text-center text-xs text-muted-foreground tabular-nums">
      {percent}%
    </output>
  )
}

type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number }

// The component canvas: every group in one pannable, zoomable world. Only the camera is stored.
export function Canvas() {
  const viewportRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const camera = useRef<Camera>(DEFAULT_CAMERA)
  const hadStoredCamera = useRef(false)
  const frame = useRef(0)
  const animation = useRef(0)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const layoutRef = useRef<(Rect & { id: string })[] | null>(null)
  const worldBounds = useRef<Rect | null>(null)

  const [sizes, setSizes] = useState<Record<string, Size>>({})
  const [ready, setReady] = useState(false)
  const [zoomStore] = useState(createZoomStore)

  const layout = useMemo(() => {
    const measured = groups.map((group) => sizes[group.id])
    if (measured.some((size) => !size)) return null
    const positions = packGroups(measured as Size[])
    return groups.map((group, i) => ({ id: group.id, ...positions[i], ...(measured[i] as Size) }))
  }, [sizes])

  // Writes the camera to the world layer, kept where some of the world shows. Called from
  // animation frames only.
  const apply = useCallback(() => {
    if (worldBounds.current) {
      camera.current = clampToWorld(camera.current, worldBounds.current, {
        width: window.innerWidth,
        height: window.innerHeight,
      })
    }
    const { x, y, zoom } = camera.current
    if (worldRef.current) worldRef.current.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`
    zoomStore.set(Math.round(zoom * 100))
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => saveCamera(storage(), camera.current), SAVE_MS)
  }, [zoomStore])

  const schedule = useCallback(() => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      apply()
    })
  }, [apply])

  const stopAnimation = useCallback(() => {
    cancelAnimationFrame(animation.current)
    animation.current = 0
  }, [])

  const moveTo = useCallback(
    (target: Camera, animate: boolean) => {
      stopAnimation()
      if (!animate || reducedMotion()) {
        camera.current = target
        schedule()
        return
      }
      const from = camera.current
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / EASE_MS)
        const eased = 1 - (1 - t) ** 3
        camera.current = {
          x: from.x + (target.x - from.x) * eased,
          y: from.y + (target.y - from.y) * eased,
          zoom: from.zoom * (target.zoom / from.zoom) ** eased,
        }
        apply()
        animation.current = t < 1 ? requestAnimationFrame(step) : 0
      }
      animation.current = requestAnimationFrame(step)
    },
    [apply, schedule, stopAnimation],
  )

  const fitAll = useCallback(
    (animate: boolean) => {
      if (worldBounds.current) moveTo(fitBounds(worldBounds.current, visibleArea()), animate)
    },
    [moveTo],
  )

  const goToGroup = useCallback(
    (id: string, animate: boolean) => {
      const rect = layoutRef.current?.find((group) => group.id === id)
      if (!rect) return false
      moveTo(fitBounds(rect, visibleArea()), animate)
      return true
    },
    [moveTo],
  )

  // The stored camera, before the first paint.
  useLayoutEffect(() => {
    const stored = loadCamera(storage())
    hadStoredCamera.current = stored !== null
    camera.current = stored ?? DEFAULT_CAMERA
    apply()
  }, [apply])

  // Measures every group (title, border and padding included) whenever its size changes.
  useLayoutEffect(() => {
    const world = worldRef.current
    if (!world) return
    const observer = new ResizeObserver((entries) => {
      setSizes((current) => {
        let next = current
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.canvasGroup
          const box = entry.borderBoxSize?.[0]
          const el = entry.target as HTMLElement
          const size = {
            width: Math.ceil(box?.inlineSize ?? el.offsetWidth),
            height: Math.ceil(box?.blockSize ?? el.offsetHeight),
          }
          if (!id || sameSize(next[id], size)) continue
          next = { ...next, [id]: size }
        }
        return next
      })
    })
    world.querySelectorAll('[data-canvas-group]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  // Once the layout has stopped changing: go to the linked group, or fit all on a first visit.
  useEffect(() => {
    layoutRef.current = layout
    worldBounds.current = unionRects(layout ?? [])
    if (!layout || ready) return
    const timer = setTimeout(() => {
      const target = hashGroup()
      if (!(target && goToGroup(target, false))) {
        if (hadStoredCamera.current) schedule()
        else fitAll(false)
      }
      setReady(true)
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [layout, ready, fitAll, goToGroup, schedule])

  // Gestures, keys, links and focus. Everything here is removed again on unmount.
  useEffect(() => {
    const viewport = viewportRef.current
    const world = worldRef.current
    if (!viewport || !world) return

    const pointers = new Map<number, Point>()
    let spaceHeld = false
    let gestureZoom = 1
    let revealFrame = 0

    const update = (next: Camera) => {
      leaveHash()
      camera.current = next
      schedule()
    }

    const setCursor = () => {
      let cursor = ''
      if (pointers.size > 0) cursor = 'grabbing'
      else if (spaceHeld) cursor = 'grab'
      viewport.style.cursor = cursor
    }

    const endGestures = () => {
      for (const id of pointers.keys()) {
        if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id)
      }
      pointers.clear()
      spaceHeld = false
      setCursor()
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      if (!spaceHeld && !isPanSurface(event.target)) return
      if (spaceHeld) event.preventDefault()
      stopAnimation()
      if (pointers.size === 0 && document.activeElement !== viewport) viewport.focus({ preventScroll: true })
      try {
        viewport.setPointerCapture(event.pointerId)
      } catch {
        return // The pointer is already gone.
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      setCursor()
    }

    const onPointerMove = (event: PointerEvent) => {
      const previous = pointers.get(event.pointerId)
      if (!previous) return
      const current = { x: event.clientX, y: event.clientY }
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1]
      pointers.set(event.pointerId, current)
      if (!other) {
        update(panBy(camera.current, current.x - previous.x, current.y - previous.y))
        return
      }
      // Two pointers: pinch around their midpoint and pan with it.
      const before = { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 }
      const after = { x: (current.x + other.x) / 2, y: (current.y + other.y) / 2 }
      const ratio =
        Math.hypot(current.x - other.x, current.y - other.y) /
        Math.max(1, Math.hypot(previous.x - other.x, previous.y - other.y))
      const zoomed = zoomAt(camera.current, camera.current.zoom * ratio, before)
      update(panBy(zoomed, after.x - before.x, after.y - before.y))
    }

    const onPointerEnd = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId)
      setCursor()
    }

    const onWheel = (event: WheelEvent) => {
      // Wheel deltas in lines or pages, as some mice send, become pixels.
      let unit = 1
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) unit = 16
      else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = viewport.clientHeight
      const dx = event.deltaX * unit
      const dy = event.deltaY * unit
      if (event.ctrlKey || event.metaKey) {
        // Mouse wheel with ⌘ or Ctrl, or a trackpad pinch (which reports ctrlKey).
        event.preventDefault()
        stopAnimation()
        const factor = Math.exp(-Math.max(-50, Math.min(50, dy)) * 0.01)
        update(zoomAt(camera.current, camera.current.zoom * factor, { x: event.clientX, y: event.clientY }))
        return
      }
      if (scrollsNatively(event.target, dx, dy, viewport)) return
      event.preventDefault()
      stopAnimation()
      update(panBy(camera.current, -dx, -dy))
    }

    // Safari reports a trackpad pinch as gesture events instead of ctrlKey wheels. On iOS a
    // touch pinch sends both; the pointer pinch handles that one.
    const onGestureStart = (event: Event) => {
      event.preventDefault()
      gestureZoom = camera.current.zoom
    }
    const onGestureChange = (event: Event) => {
      event.preventDefault()
      if (pointers.size > 0) return
      const { scale, clientX, clientY } = event as GestureEvent
      update(zoomAt(camera.current, gestureZoom * scale, { x: clientX, y: clientY }))
    }

    // Canvas shortcuts work only while the canvas itself has focus, never inside a preview.
    const onKeyDown = (event: KeyboardEvent) => {
      const shell = event.target === viewport || event.target === document.body
      if (!shell || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === ' ') {
        event.preventDefault()
        spaceHeld = true
        setCursor()
        return
      }
      if (event.target !== viewport) return
      const step = event.shiftKey ? ARROW_STEP * 4 : ARROW_STEP
      const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      const keys: Record<string, () => void> = {
        ArrowLeft: () => update(panBy(camera.current, step, 0)),
        ArrowRight: () => update(panBy(camera.current, -step, 0)),
        ArrowUp: () => update(panBy(camera.current, 0, step)),
        ArrowDown: () => update(panBy(camera.current, 0, -step)),
        '+': () => moveTo(zoomAt(camera.current, camera.current.zoom * 1.25, center), true),
        '=': () => moveTo(zoomAt(camera.current, camera.current.zoom * 1.25, center), true),
        '-': () => moveTo(zoomAt(camera.current, camera.current.zoom / 1.25, center), true),
        '0': () => moveTo(DEFAULT_CAMERA, true),
        '1': () => fitAll(true),
      }
      const action = keys[event.key]
      if (!action) return
      event.preventDefault()
      stopAnimation()
      leaveHash()
      action()
    }

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !spaceHeld) return
      spaceHeld = false
      setCursor()
    }

    // Keyboard focus that lands outside the visible area brings the camera to it.
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !world.contains(target) || !target.matches(':focus-visible')) return
      cancelAnimationFrame(revealFrame)
      revealFrame = requestAnimationFrame(() => {
        revealFrame = 0
        const next = reveal(camera.current, target.getBoundingClientRect(), visibleArea())
        if (next !== camera.current) moveTo(next, true)
      })
    }

    // The browser scrolls an overflow-hidden box to show focus; the camera does that instead.
    const onScroll = () => {
      if (viewport.scrollTop !== 0) viewport.scrollTop = 0
      if (viewport.scrollLeft !== 0) viewport.scrollLeft = 0
    }

    // Links, including those in portals: canvas links move the camera, the rest are off.
    const onClick = (event: MouseEvent) => {
      if (event.type === 'auxclick' && event.button !== 1) return
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!anchor) return
      event.preventDefault()
      const href = anchor.getAttribute('href') ?? ''
      if (href.startsWith(HASH_PREFIX)) {
        window.history.replaceState(window.history.state, '', href)
        goToGroup(decodeURIComponent(href.slice(HASH_PREFIX.length)), true)
        return
      }
      linksOff()
    }

    // Every Inertia visit (a Link, a menu button calling router.visit, a prefetch, a reload) is
    // cancelled through the router's public before event: there is no server behind the canvas.
    const offBefore = router.on('before', (event) => {
      const { visit } = event.detail
      if (!visit.prefetch && !visit.async) linksOff()
      return false
    })

    const onHashChange = () => {
      const id = hashGroup()
      if (id) goToGroup(id, true)
    }

    const onVisibility = () => {
      if (document.hidden) endGestures()
    }
    const onPageHide = () => saveCamera(storage(), camera.current)

    viewport.addEventListener('pointerdown', onPointerDown)
    viewport.addEventListener('pointermove', onPointerMove)
    viewport.addEventListener('pointerup', onPointerEnd)
    viewport.addEventListener('pointercancel', onPointerEnd)
    viewport.addEventListener('lostpointercapture', onPointerEnd)
    viewport.addEventListener('wheel', onWheel, { passive: false })
    viewport.addEventListener('gesturestart', onGestureStart)
    viewport.addEventListener('gesturechange', onGestureChange)
    viewport.addEventListener('focusin', onFocusIn)
    viewport.addEventListener('scroll', onScroll)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', endGestures)
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('click', onClick, true)
    document.addEventListener('auxclick', onClick, true)

    return () => {
      endGestures()
      viewport.removeEventListener('pointerdown', onPointerDown)
      viewport.removeEventListener('pointermove', onPointerMove)
      viewport.removeEventListener('pointerup', onPointerEnd)
      viewport.removeEventListener('pointercancel', onPointerEnd)
      viewport.removeEventListener('lostpointercapture', onPointerEnd)
      viewport.removeEventListener('wheel', onWheel)
      viewport.removeEventListener('gesturestart', onGestureStart)
      viewport.removeEventListener('gesturechange', onGestureChange)
      viewport.removeEventListener('focusin', onFocusIn)
      viewport.removeEventListener('scroll', onScroll)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', endGestures)
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('auxclick', onClick, true)
      offBefore()
      cancelAnimationFrame(revealFrame)
      stopAnimation()
      cancelAnimationFrame(frame.current)
      frame.current = 0
      clearTimeout(saveTimer.current)
      saveCamera(storage(), camera.current)
    }
  }, [schedule, stopAnimation, moveTo, fitAll, goToGroup])

  const theme = useTheme()

  return (
    <>
      <div
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label="Component canvas. Arrow keys pan, plus and minus zoom, 0 resets, 1 fits all."
        className="fixed inset-0 overflow-hidden bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <div data-canvas-pan className="absolute inset-0 touch-none" />
        <div
          ref={worldRef}
          className="absolute top-0 left-0 origin-top-left"
          style={{ visibility: ready ? 'visible' : 'hidden' }}
        >
          {groups.map((group, i) => (
            <GroupFrame key={group.id} group={group} position={layout?.[i]} />
          ))}
        </div>
      </div>

      <div
        role="toolbar"
        aria-label="Canvas view"
        className="fixed top-3 left-3 z-40 flex items-center gap-1 rounded-xl border bg-background/90 p-1 shadow-sm backdrop-blur"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Fit all"
          title="Fit all (1)"
          onClick={() => {
            leaveHash()
            fitAll(true)
          }}
        >
          <ScanIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Reset view"
          title="Reset view (0)"
          onClick={() => {
            leaveHash()
            moveTo(DEFAULT_CAMERA, true)
          }}
        >
          <RotateCcwIcon />
        </Button>
        <ZoomReadout store={zoomStore} />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dark theme"
          aria-pressed={theme === 'dark'}
          onClick={() => chooseTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          <MoonIcon />
        </Button>
      </div>

      <Toaster />
    </>
  )
}

// Everything in a group but its previews lets pointers through to a pan layer behind it, which
// alone takes touch-action: none, so a pan or pinch can start anywhere in the frame.
const GroupFrame = memo(function GroupFrame({ group, position }: { group: CanvasGroup; position: Point | undefined }) {
  const titleId = `canvas-title-${group.id}`
  return (
    <section
      data-canvas-group={group.id}
      aria-labelledby={titleId}
      className="absolute"
      style={{ left: position?.x ?? 0, top: position?.y ?? 0, width: groupWidth(group) }}
    >
      <div data-canvas-pan aria-hidden="true" className="absolute inset-0 touch-none" />
      <h2 id={titleId} className="pointer-events-none relative mb-2 text-sm text-muted-foreground">
        {group.title}
      </h2>
      <div
        className="pointer-events-none relative grid rounded-2xl border border-dashed border-muted-foreground/25"
        style={{
          padding: GROUP_PADDING,
          columnGap: SLOT_GAP_X,
          rowGap: SLOT_GAP_Y,
          gridTemplateColumns: `repeat(${group.columns}, ${group.slotWidth}px)`,
        }}
      >
        {group.examples.map((example) => (
          <div key={example.id} className="flex min-w-0 flex-col items-start gap-3">
            <p className="text-xs text-muted-foreground">{example.label}</p>
            <div className="pointer-events-auto w-full min-w-0">
              <SlotBoundary>{example.render()}</SlotBoundary>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
})

// One example that throws shows its error in its own slot instead of taking the canvas down.
class SlotBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error)
      return <p className="text-xs text-destructive">Failed to render: {this.state.error.message}</p>
    return this.props.children
  }
}
