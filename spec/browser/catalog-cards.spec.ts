import type { Locator, Page } from '@playwright/test'

import { expect, test } from './support/test'

// The catalog's cards (sprint 004) on the development clone: versions on one card, playback with the
// word being recited lit, searches that read a phrase as a filter, and the phone's first screen. The
// audio is the real recordings from the CDN unless a test stubs it.

const AUDIO = /\.mp3(\?|$)/

async function hydrated(page: Page) {
  await page.waitForFunction(() =>
    Object.keys(document.getElementById('app') ?? {}).some((key) => key.startsWith('__reactContainer')),
  )
}

function audioRequests(page: Page) {
  const urls: string[] = []
  page.on('request', (request) => {
    if (AUDIO.test(request.url())) urls.push(request.url())
  })
  return urls
}

// The first recitation card, with its preview in.
async function reciter(page: Page, query = '') {
  await page.goto(`/resources/recitation${query}`)
  await hydrated(page)
  const card = page.getByRole('list', { name: 'Recitations' }).getByRole('article').first()
  await expect(card.getByTestId('card-preview')).toHaveAttribute('data-state', 'loaded', { timeout: 30_000 })
  return card
}

const played = (card: Locator) => card.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime * 1000)
const playButton = (card: Locator) => card.getByRole('button', { name: 'Play Surah Al-Fatihah' })

test.describe('catalog cards', () => {
  test('a pill changes the preview and the page the card opens, in place', async ({ page }) => {
    const card = await reciter(page)
    const pills = card.getByRole('group', { name: /^Versions of/ }).getByRole('button')
    expect(await pills.count()).toBeGreaterThan(1)
    const link = card.getByRole('heading').getByRole('link')
    const [title, before] = [await link.textContent(), await link.getAttribute('href')]
    const height = (await card.boundingBox())!.height

    const preview = page.waitForRequest(/\/preview\?v=/)
    await pills.nth(1).click()
    await expect(pills.nth(1)).toHaveAttribute('aria-pressed', 'true')
    const after = await link.getAttribute('href')
    expect(after).not.toBe(before)
    expect(new URL((await preview).url()).pathname).toBe(`${after}/preview`)
    await expect(card.getByTestId('card-preview')).toHaveAttribute('data-state', 'loaded', { timeout: 30_000 })
    expect(await link.textContent()).toBe(title)
    expect((await card.boundingBox())!.height).toBe(height)

    await link.click()
    await expect(page).toHaveURL(new RegExp(`${after}$`))
  })

  test('a card lights the word being recited from its timings, and loads nothing before play', async ({ page }) => {
    const requests = audioRequests(page)
    const card = await reciter(page, '?timing=word')
    const detail = await card.getByRole('heading').getByRole('link').getAttribute('href')
    const { passage } = (await (await page.request.get(`${detail}/preview`)).json()) as {
      passage: { key: string; words: string[]; times: [number, number, number][] }[]
    }
    expect(requests).toEqual([])
    await expect(card.locator('[data-lit]')).toHaveCount(0)

    await playButton(card).click()
    await expect.poll(() => played(card), { timeout: 30_000 }).toBeGreaterThan(passage[0].times[1][1])
    expect(requests.length).toBeGreaterThan(0)
    await card.getByRole('button', { name: 'Pause' }).click()
    // The word lit is one whose window holds the position, or the last that started.
    const [ms, lit] = [await played(card), (await card.locator('[data-lit]').textContent())!]
    const started = passage.flatMap((ayah) =>
      ayah.times.filter(([, from]) => from <= ms + 50).map(([word]) => ayah.words[word - 1]),
    )
    expect(started.slice(-2)).toContain(lit)
  })

  test('the best-timed recitation comes first and lights each letter, or each word when asked', async ({ page }) => {
    const card = await reciter(page)
    await expect(card.getByText('Letter & word timings')).toBeVisible()
    const highlight = card.getByRole('group', { name: 'Highlight' })
    await expect(highlight.getByRole('button', { name: 'Letters' })).toHaveAttribute('aria-pressed', 'true')

    await playButton(card).click()
    await expect(card.locator('path[data-lit]').first()).toBeVisible({ timeout: 30_000 })
    await highlight.getByRole('button', { name: 'Words' }).click()
    await expect(card.locator('path[data-letter]')).toHaveCount(0)
    await expect(card.locator('[data-lit]')).toHaveCount(1)
  })

  test('one recitation plays at a time, and it stops when a visit starts', async ({ page }) => {
    const first = await reciter(page)
    const second = page.getByRole('list', { name: 'Recitations' }).getByRole('article').nth(1)
    await second.scrollIntoViewIfNeeded()
    await playButton(first).click()
    await expect.poll(() => played(first), { timeout: 30_000 }).toBeGreaterThan(0)
    await playButton(second).click()
    await expect(second.getByTestId('recitation-card')).toHaveAttribute('data-playing', 'true')
    await expect(first.getByTestId('recitation-card')).toHaveAttribute('data-playing', 'false')

    await page.evaluate(() => {
      const audio = [...document.querySelectorAll('audio')].find((element) => !element.paused)!
      Object.assign(window, { sounding: audio })
    })
    await page
      .getByRole('navigation', { name: 'Resource categories' })
      .getByRole('link', { name: /^Translations/ })
      .click()
    await expect(page).toHaveURL(/\/resources\/translation$/)
    expect(await page.evaluate(() => (window as unknown as { sounding: HTMLAudioElement }).sounding.paused)).toBe(true)
  })

  test('a position chosen before the audio loads is where it starts', async ({ page }) => {
    const requests = audioRequests(page)
    const card = await reciter(page)
    await card.getByRole('slider', { name: 'Position' }).evaluate((input: HTMLInputElement) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '20000')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await expect(card.getByTestId('card-clock')).toContainText('0:20')
    expect(requests).toEqual([])
    await playButton(card).click()
    await expect.poll(() => played(card), { timeout: 30_000 }).toBeGreaterThan(20_000)
    expect(await played(card)).toBeLessThan(25_000)
  })

  test('a recording that does not load says so, and the page still works', async ({ page, stubs }) => {
    await stubs.route(AUDIO, (route) => route.fulfill({ status: 404 }))
    const card = await reciter(page)
    await playButton(card).click()
    await expect(card.getByRole('status')).toHaveText('This recording could not be loaded.')
    await expect(playButton(card)).toBeVisible()
    await expect(card.locator('[data-lit]')).toHaveCount(0)
    await card.getByRole('heading').getByRole('link').click()
    await expect(page).toHaveURL(/\/resources\/recitation\/[^/]+$/)
  })

  test('a recording without timings says so and lights nothing while it plays', async ({ page }) => {
    const card = await reciter(page, '?timing=none')
    await expect(card.getByText('No timing')).toBeVisible()
    await playButton(card).click()
    await expect.poll(() => played(card), { timeout: 30_000 }).toBeGreaterThan(1000)
    await expect(card.locator('[data-lit]')).toHaveCount(0)
  })

  test('in the list a row plays its own recording in the well of its reciter', async ({ page }) => {
    const requests = audioRequests(page)
    await page.goto('/resources/recitation?view=list')
    await hydrated(page)
    const group = page.getByTestId('version-group').first()
    const row = group.getByTestId('version-row').nth(1)
    await row.getByRole('button', { name: /^Play/ }).click()
    await expect(row.getByRole('button', { name: /^Pause/ })).toBeVisible({ timeout: 30_000 })
    await expect.poll(() => requests.length, { timeout: 30_000 }).toBeGreaterThan(0)
    await row.getByRole('button', { name: /^Pause/ }).click()
    await expect(row.getByRole('button', { name: /^Play/ })).toBeVisible()
  })

  test('"husary word timing" is a name and a filter, whose chip takes it off', async ({ page }) => {
    await page.goto('/resources')
    await hydrated(page)
    const field = page.getByRole('searchbox', { name: 'Search resources' })
    await field.click()
    await page.getByRole('group', { name: 'Try searching' }).getByRole('button', { name: 'husary word timing' }).click()
    await expect(page).toHaveURL(/\?q=husary%20word%20timing$|\?q=husary\+word\+timing$/)
    const facts = page.locator('main article').getByTestId('version-facts')
    // Letter timings come with word timings, so they answer it too.
    await expect(facts.first()).toContainText(/word timings/i)
    for (const text of await facts.allTextContents()) expect(text).toMatch(/word timings/i)

    await page.getByRole('button', { name: 'Remove Word timings' }).click()
    await expect(page).toHaveURL(/\?q=husary$/)
    await expect(field).toHaveValue('husary')
  })

  test('the first result of a type page is on the first screen of a phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout')
    await page.setViewportSize({ width: 390, height: 844 })
    for (const type of ['recitation', 'translation', 'tafsir', 'quran-script', 'font', 'mushaf-layout']) {
      await page.goto(`/resources/${type}`)
      const title = page.locator('main article h3').first()
      expect((await title.boundingBox())!.y, type).toBeLessThan(844 - 44)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), type).toBe(390)
    }
  })
})
