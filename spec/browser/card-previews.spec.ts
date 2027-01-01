import type { Page, Request } from '@playwright/test'

import { expect, test } from './support/test'

// Card previews (Previews::Card) on the development clone: a card asks for its preview, and the
// browser for the preview's fonts, only once the card comes near the viewport.

const PREVIEW = /\/resources\/[^/]+\/[^/]+\/preview(\?|$)/
const FONT = /\.(woff2?|ttf|otf)(\?|$)/

function record(page: Page) {
  const previews: string[] = []
  const fonts: string[] = []
  const unversioned: string[] = []
  page.on('request', (request: Request) => {
    const path = new URL(request.url()).pathname
    if (PREVIEW.test(path)) {
      previews.push(path)
      // The version lets Cloudflare keep the preview (Previews::Card.version).
      if (!/^[0-9a-f]{12}$/.test(new URL(request.url()).searchParams.get('v') ?? '')) unversioned.push(request.url())
    }
    // Preview fonts come from the CDN; the interface fonts are this app's own.
    else if (FONT.test(path) && new URL(request.url()).hostname !== 'localhost') fonts.push(request.url())
  })
  return { previews, fonts, unversioned }
}

// Each card's detail path and the state of its preview well, in the card list `name`.
function wells(page: Page, name: string) {
  return page.getByRole('list', { name, exact: true }).evaluate((list) =>
    Array.from(list.querySelectorAll('article')).map((card) => ({
      path: card.querySelector('h3 a')!.getAttribute('href')!,
      state: card.querySelector<HTMLElement>('[data-testid="card-preview"]')?.dataset.state ?? 'none',
    })),
  )
}

async function settled(page: Page) {
  // A preview waits for its fonts, which on the development server can take a while.
  await expect(page.locator('[data-testid="card-preview"][data-state="loading"]')).toHaveCount(0, { timeout: 15_000 })
  await page.waitForLoadState('networkidle')
}

test('a type page loads previews and fonts only for the cards on screen', async ({ page }) => {
  test.slow()
  const seen = record(page)
  const list = 'Quran scripts'
  const requested = (cards: { path: string; state: string }[]) =>
    new Set(cards.filter((card) => card.state !== 'waiting').map((card) => `${card.path}/preview`))

  // A screen too low for any card: nothing is asked for.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: size.width, height: 120 })
  await page.goto('/resources/quran-script')
  await settled(page)
  expect((await wells(page, list)).every((card) => card.state === 'waiting')).toBe(true)
  expect(seen.previews).toEqual([])
  expect(seen.fonts).toEqual([])
  await page.setViewportSize(size)

  const cards = page.getByRole('list', { name: list, exact: true }).locator('article')
  await cards.first().scrollIntoViewIfNeeded()
  // The preview shows once its fonts are in too.
  await expect(cards.first().getByTestId('card-preview')).toHaveAttribute('data-state', 'loaded', { timeout: 15_000 })
  await settled(page)
  const top = await wells(page, list)
  expect(top.at(-1)!.state).toBe('waiting')
  expect(new Set(seen.previews)).toEqual(requested(top))
  expect(seen.fonts.length).toBeGreaterThan(0)
  const before = { previews: seen.previews.length, fonts: seen.fonts.length }

  // A jump to the last card skips the cards in between: they never ask for anything.
  await cards.last().scrollIntoViewIfNeeded()
  await expect(cards.last().getByTestId('card-preview')).toHaveAttribute('data-state', 'loaded', { timeout: 15_000 })
  await settled(page)
  const after = await wells(page, list)
  expect(after.at(-1)!.state).toBe('loaded')
  expect(after.some((card) => card.state === 'waiting')).toBe(true)
  expect(seen.previews.length).toBeGreaterThan(before.previews)
  expect(new Set(seen.previews)).toEqual(requested(after))
  expect(new Set(seen.previews).size).toBe(seen.previews.length)
  expect(seen.unversioned).toEqual([])
  // A font that several cards draw in is downloaded once.
  expect(new Set(seen.fonts).size).toBe(seen.fonts.length)
  console.log(
    `[card previews] ${after.length} cards: on load 0 previews and 0 fonts; at the first card ${before.previews} ` +
      `previews and ${before.fonts} fonts; after the jump to the last card ${seen.previews.length} previews and ` +
      `${seen.fonts.length} fonts`,
  )
})

test('the catalog asks for the previews of the first screen only, and a failed one says so in its place', async ({
  page,
  stubs,
}) => {
  test.slow()
  const seen = record(page)
  let failed = ''
  await stubs.route(PREVIEW, async (route) => {
    failed ||= new URL(route.request().url()).pathname
    if (new URL(route.request().url()).pathname === failed) await route.fulfill({ status: 500 })
    else await route.continue()
  })
  await page.goto('/resources')
  await settled(page)

  // The overview: the first section is on the first screen, most of the others below it.
  const cards = await wells(page, 'Recitations')
  expect(cards).toHaveLength(3)
  const shown = await page.locator('main article').count()
  expect(seen.previews.length).toBeGreaterThan(0)
  expect(seen.previews.length).toBeLessThan(shown)

  const plain = cards.find((card) => `${card.path}/preview` === failed)!
  expect(plain.state).toBe('empty')
  const well = page.locator(`article:has(h3 a[href="${plain.path}"]) [data-testid="card-preview"]`)
  await expect(well).toHaveText('No preview')
  // The same height as a loaded preview of its kind, so the grid stays in line.
  const loaded = page.locator('[data-testid="card-preview"][data-kind="recitation"][data-state="loaded"]').first()
  expect((await well.boundingBox())!.height).toBe((await loaded.boundingBox())!.height)
  console.log(
    `[card previews] /resources: ${cards.length} cards, ${cards.filter((card) => card.state !== 'none').length} ` +
      `preview wells after one failed; on load ${seen.previews.length} previews and ${seen.fonts.length} fonts`,
  )
})

// A loaded preview never widens the page: a line that does not wrap (a tafsir's ayah run, a font
// line, a mushaf page) is cut at its card's edge. On a phone a wider page would also widen the
// layout viewport, so the check is against the viewport the test set. Phone only: each run loads
// every preview of the page.
for (const path of ['/resources?category=tafsir', '/resources/font']) {
  test(`every preview on ${path} loads within the screen width`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout')
    test.slow()
    await page.goto(path)
    await settled(page)
    const cards = page.locator('article:has([data-testid="card-preview"])')
    expect(await cards.count()).toBeGreaterThan(0)
    // Each card in turn, until its preview has loaded or says there is none (a font whose files
    // are missing); a card scrolled past at once may never be seen.
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded()
      await expect(card.locator('[data-testid="card-preview"]')).toHaveAttribute('data-state', /^(loaded|empty)$/, {
        timeout: 15_000,
      })
    }
    await settled(page)

    const width = page.viewportSize()!.width
    const widths = await page.evaluate(() => ({
      inner: window.innerWidth,
      scroll: document.documentElement.scrollWidth,
    }))
    expect(widths).toEqual({ inner: width, scroll: width })
  })
}

// On a slow network with an empty cache: each card's preview shows only once every font it draws
// in has loaded, all of it at once, and the cards keep their size while they load. A layout
// without a preview (an SVG layout) says so in a well of the same size. Prints the time from the
// scroll to the first and the last preview shown, and the font requests.
test('layout previews show whole, on a slow network, without moving the page', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'measured at desktop width')
  test.slow()
  const seen = record(page)
  // Every well, from the first frame: when it first shows its preview, and whether the fonts it
  // draws in had all loaded by then; and the layout shifts.
  await page.addInitScript(() => {
    const w = window as unknown as {
      shown: Record<string, { at: number; missing: string[] }>
      full: Record<string, number>
      shift: number
    }
    w.shown = {}
    w.full = {}
    w.shift = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) w.shift += entry.value
    }).observe({ type: 'layout-shift', buffered: true })
    const check = () => {
      document.querySelectorAll<HTMLElement>('[data-testid="card-preview"]').forEach((well, index) => {
        const key = well.closest('article')?.querySelector('h3 a')?.getAttribute('href') ?? String(index)
        if (w.full[key] || !well.querySelector('[data-line]')) return
        const families = Array.from(well.querySelectorAll<HTMLElement>('[style*="font-family"]'), (element) =>
          element.style.fontFamily.replace(/"/g, ''),
        )
        const missing = families.filter((family) => !document.fonts.check(`12px "${family}"`))
        w.shown[key] ??= { at: performance.now(), missing }
        if (missing.length === 0) w.full[key] = performance.now()
      })
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })

  // A short window, so no card is near it while the page itself loads at full speed.
  await page.setViewportSize({ width: 1280, height: 120 })
  await page.goto('/resources/mushaf-layout')
  await page.waitForLoadState('networkidle')
  const wellsOf = page.locator('[data-testid="card-preview"]')
  expect(await wellsOf.evaluateAll((wells) => wells.map((well) => well.dataset.state))).not.toContain('loaded')
  expect(seen.fonts).toEqual([])

  // Throttled from here (cache empty: a new browser context), then the cards come on screen.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  })
  await page.setViewportSize({ width: 1280, height: 800 })
  // Only the shifts from here on: the previews', not the page's own load.
  const start = await page.evaluate(() => {
    ;(window as unknown as { shift: number }).shift = 0
    document.querySelector('article:has([data-testid="card-preview"])')!.scrollIntoView()
    return performance.now()
  })
  await expect(wellsOf.first()).not.toHaveAttribute('data-state', 'waiting')
  await expect(page.locator('[data-testid="card-preview"][data-state="loading"]')).toHaveCount(0, {
    timeout: 90_000,
  })
  await page.waitForLoadState('networkidle')

  const result = await page.evaluate(() => {
    const w = window as unknown as {
      shown: Record<string, { at: number; missing: string[] }>
      full: Record<string, number>
      shift: number
    }
    return { shown: w.shown, full: w.full, shift: w.shift }
  })
  const shown = Object.values(result.shown)
  const early = shown.filter((entry) => entry.missing.length > 0)
  const empty = page.locator('[data-testid="card-preview"][data-state="empty"]')
  const times = Object.values(result.full)
    .map((at) => Math.round(at - start))
    .sort((a, b) => a - b)
  console.log(
    `[card previews] /resources/mushaf-layout, throttled, cold cache: ${times.length} previews in full, the first ` +
      `${times[0]} ms and the last ${times.at(-1)} ms after the scroll; ${early.length} shown before their fonts; ` +
      `${seen.fonts.length} font requests ` +
      `(${new Set(seen.fonts).size} distinct); ${await empty.count()} without a preview; layout shift ` +
      `${result.shift.toFixed(4)}`,
  )
  expect(shown.length).toBeGreaterThan(0)
  expect(early).toEqual([])
  expect(result.shift).toBeLessThan(0.01)

  // Every well that has loaded or given up is as high as the others.
  const settledWells = page.locator(
    '[data-testid="card-preview"][data-state="loaded"], [data-testid="card-preview"][data-state="empty"]',
  )
  const heights = await settledWells.evaluateAll((wells) => wells.map((well) => well.getBoundingClientRect().height))
  expect(new Set(heights).size).toBe(1)
  for (const well of await empty.all()) await expect(well).toHaveText('No preview')
})
