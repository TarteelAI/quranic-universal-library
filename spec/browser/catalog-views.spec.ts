import type { Page } from '@playwright/test'

import { expect as baseExpect, test } from './support/test'

// Each step waits on a server search; allow for a slow server.
const expect = baseExpect.configure({ timeout: 15_000 })

// React has taken over the server-rendered page, so its handlers respond.
async function hydrated(page: Page) {
  await page.waitForFunction(() =>
    Object.keys(document.getElementById('app') ?? {}).some((key) => key.startsWith('__reactContainer')),
  )
}

// The filter controls: the rail on desktop, the bottom drawer (opened first) on phones.
async function openFilters(page: Page, phone: boolean) {
  if (!phone) return page.getByRole('complementary', { name: 'Filters' })
  await page.getByRole('button', { name: /^Filters/ }).click()
  return page.getByRole('dialog', { name: 'Filters' })
}

async function closeFilters(page: Page, phone: boolean) {
  if (!phone) return
  await page
    .getByRole('dialog', { name: 'Filters' })
    .getByRole('button', { name: /^Show \d+ results?$/ })
    .click()
  await expect(page.getByRole('dialog', { name: 'Filters' })).toBeHidden()
}

const cardNames = (page: Page) => page.locator('main article h3').allTextContents()

test.describe('catalog views and type page search (002-11)', () => {
  test('the catalog opens on a few cards of each category, and lists all of them under a sort', async ({ page }) => {
    await page.goto('/resources')
    await hydrated(page)

    await expect(page.getByRole('combobox', { name: 'Sort' })).toHaveValue('')
    await expect(page.getByRole('list', { name: 'Recitations' }).getByRole('article')).toHaveCount(3)
    const more = page.getByRole('link', { name: /^See all \d+ recitations$/ })
    await expect(more).toHaveAttribute('href', '/resources/recitation')

    await page.getByRole('combobox', { name: 'Sort' }).selectOption('name')
    await expect(page).toHaveURL(/\/resources\?sort=name$/)
    await expect(page.getByRole('list', { name: 'Resources' }).getByRole('article')).toHaveCount(24)
    await expect(more).toHaveCount(0)

    // A category's filter keeps its heading.
    await page.goto('/resources?category=audio')
    await expect(page.getByRole('heading', { level: 2, name: 'Audio' })).toBeVisible()
  })

  test('the list view survives a reload and Back, and a shared URL opens it', async ({ page }, testInfo) => {
    await page.goto('/resources/translation')
    await hydrated(page)
    const view = page.getByRole('group', { name: 'View' })
    const list = view.getByRole('button', { name: 'List' })
    const cards = view.getByRole('button', { name: 'Cards' })
    await expect(cards).toHaveAttribute('aria-pressed', 'true')
    const names = await cardNames(page)

    if (testInfo.project.name === 'phone') expect((await view.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await list.click()
    await expect(page).toHaveURL(/\/resources\/translation\?view=list$/)
    await expect(list).toHaveAttribute('aria-pressed', 'true')
    const groups = page.getByTestId('version-group')
    await expect(groups.first()).toBeVisible()
    // The same groups in the same order, each with its versions in rows.
    expect(await groups.getByRole('heading', { level: 3 }).allTextContents()).toEqual(names)
    const rows = groups.first().getByTestId('version-row')
    await expect(rows).toHaveCount(5)
    await groups
      .first()
      .getByRole('button', { name: /^Show all/ })
      .click()
    expect(await rows.count()).toBeGreaterThan(5)

    await page.reload()
    await hydrated(page)
    await expect(list).toHaveAttribute('aria-pressed', 'true')
    // No row is wider than the screen. (On a phone a wider page widens the layout viewport too, so
    // compare with the emulated screen.)
    const rights = await page
      .getByTestId('version-row')
      .evaluateAll((all) => all.map((row) => row.getBoundingClientRect().right))
    expect(Math.max(...rights)).toBeLessThanOrEqual(page.viewportSize()!.width)

    await page.goBack()
    await expect(page).toHaveURL(/\/resources\/translation$/)
    await expect(cards).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('main article').first()).toBeVisible()

    await page.goto('/resources?type=tafsir&q=noble&view=list')
    await hydrated(page)
    await expect(list).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('searchbox', { name: 'Search resources' })).toHaveValue('noble')
    await expect(page.locator('main article')).toHaveCount(0)
  })

  test('recitations filter by timing, not by file packaging or language, and the search field clears with its own button', async ({
    page,
  }, testInfo) => {
    const phone = testInfo.project.name === 'phone'
    await page.goto('/resources/recitation')
    await hydrated(page)
    let filters = await openFilters(page, phone)
    await expect(filters.getByRole('group', { name: 'Timing data' }).getByRole('checkbox')).toHaveCount(4)
    await expect(filters.getByRole('group', { name: 'Audio files' })).toHaveCount(0)
    await expect(filters.getByRole('group', { name: 'Language' })).toHaveCount(0)

    await filters.getByRole('checkbox', { name: /^Ayah timings/ }).click()
    await expect(page).toHaveURL(/\/resources\/recitation\?timing=ayah$/)
    await expect(filters.getByRole('checkbox', { name: /^Ayah timings/ })).toHaveAttribute('aria-checked', 'true')
    await closeFilters(page, phone)

    const search = page.getByRole('searchbox', { name: 'Search recitations' })
    await search.fill('zzzz')
    await expect(page).toHaveURL(/\/resources\/recitation\?q=zzzz&timing=ayah$/)
    await expect(page.getByText('Nothing matches this search')).toBeVisible()

    // The clear button sits at the field's end; clicking it searches again, like typing.
    const box = (await search.boundingBox())!
    await page.mouse.click(box.x + box.width - 8, box.y + box.height / 2)
    await expect(search).toHaveValue('')
    await expect(page).toHaveURL(/\/resources\/recitation\?timing=ayah$/)
    await expect(page.locator('main article').first()).toBeVisible()

    // A second value of a facet widens it.
    filters = await openFilters(page, phone)
    await filters.getByRole('checkbox', { name: /^Word timings/ }).click()
    await expect(page).toHaveURL(/\?timing\[\]=ayah&timing\[\]=word$/)
  })

  test('a long facet has a field to find a value, and shows all of them when asked', async ({ page }, testInfo) => {
    const phone = testInfo.project.name === 'phone'
    await page.goto('/resources/translation')
    await hydrated(page)
    const filters = await openFilters(page, phone)
    const language = filters.getByRole('group', { name: 'Language' })
    await expect(language.getByRole('checkbox')).toHaveCount(7)
    if (phone)
      for (const label of await language.locator('label').all())
        expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44)

    await language.getByRole('button', { name: /^Show all/ }).click()
    expect(await language.getByRole('checkbox').count()).toBeGreaterThan(20)
    await language.getByRole('searchbox', { name: 'Find in language' }).fill('swahili')
    await expect(language.getByRole('checkbox')).toHaveCount(1)
    await language.getByRole('checkbox', { name: /^Swahili/ }).click()
    await expect(page).toHaveURL(/\/resources\/translation\?language=sw$/)
  })

  test('the layouts have a control for their script, and the page fits the screen', async ({ page }, testInfo) => {
    await page.goto('/resources/mushaf-layout')
    await hydrated(page)
    const script = page.getByRole('group', { name: 'Script' })
    await expect(script.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    if (testInfo.project.name === 'phone') expect((await script.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    )

    await script.getByRole('button', { name: /^IndoPak/ }).click()
    await expect(page).toHaveURL(/\/resources\/mushaf-layout\?script=indopak$/)
    await page.getByRole('combobox', { name: 'Sort' }).selectOption('updated')
    await expect(page).toHaveURL(/\?script=indopak&sort=updated$/)
    await script.getByRole('button', { name: 'All' }).click()
    await expect(page).toHaveURL(/\/resources\/mushaf-layout\?sort=updated$/)
  })

  test("a type page's query, language and page survive a reload and Back", async ({ page }, testInfo) => {
    const phone = testInfo.project.name === 'phone'
    await page.goto('/resources/translation')
    await hydrated(page)
    const search = page.getByRole('searchbox', { name: 'Search translations' })
    const pages = page.getByRole('navigation', { name: 'Pages' })
    await expect(page.locator('main article')).toHaveCount(24)
    const first = await cardNames(page)

    await pages.getByRole('link', { name: 'Next' }).click()
    await expect(page).toHaveURL(/\/resources\/translation\?page=2$/)
    await expect(pages.getByText('Page 2 of')).toBeVisible()
    const second = await cardNames(page)
    expect(second.filter((name) => first.includes(name))).toEqual([])

    await page.goBack()
    await expect(page).toHaveURL(/\/resources\/translation$/)
    await expect(pages.getByText('Page 1 of')).toBeVisible()
    expect(await cardNames(page)).toEqual(first)

    const filters = await openFilters(page, phone)
    await filters.getByRole('checkbox', { name: /^Urdu/ }).click()
    await expect(page).toHaveURL(/\/resources\/translation\?language=ur$/)
    await closeFilters(page, phone)
    await expect.poll(() => cardNames(page)).toEqual(['Urdu'])
    await search.fill('maududi')
    await expect(page).toHaveURL(/\/resources\/translation\?q=maududi&language=ur$/)

    await page.reload()
    await hydrated(page)
    await expect(search).toHaveValue('maududi')
    await expect(page.getByRole('button', { name: 'Remove Urdu' })).toBeVisible()
    expect(await cardNames(page)).toEqual(['Urdu'])

    // Typing replaced the language's history entry; Back goes to the page before the language.
    await page.goBack()
    await expect(page).toHaveURL(/\/resources\/translation$/)
    await expect(search).toHaveValue('')
    await expect(page.getByRole('button', { name: 'Remove Urdu' })).toHaveCount(0)
  })
})
