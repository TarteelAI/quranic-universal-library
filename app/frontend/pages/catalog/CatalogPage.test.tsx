import { router } from '@inertiajs/react'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { catalogPageProps } from '@/test/catalog'
import { renderPage } from '@/test/inertia'
import type { CatalogResourcesIndex } from '@/types/serializers'

import CatalogPage from './CatalogPage'

const SEARCH_PROPS = [
  'filters',
  'results',
  'cards',
  'overview',
  'phrases',
  'sections',
  'groups',
  'facets',
  'total',
  'page',
  'pages',
]

const filtered: CatalogResourcesIndex = {
  ...catalogPageProps,
  filters: { ...catalogPageProps.filters, q: 'sahih', script: ['madani', 'indopak'], format: ['json'], sort: 'name' },
  pages: 3,
  page: 2,
}

describe('catalog/CatalogPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('shows the result count and one card per result, linking to its detail page', () => {
    renderPage(CatalogPage, { props: catalogPageProps })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Resources2')
    const cards = within(screen.getByRole('list', { name: 'Resources' })).getAllByRole('article')
    expect(cards).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Tafsir Ibn Kathir' }).getAttribute('href')).toBe(
      '/resources/tafsir/tafsir-ibn-kathir',
    )
    // Several types side by side: a card names its type. Its formats and summary are on its page.
    expect(within(cards[0]).getByText('Translation')).toBeDefined()
    expect(screen.queryByText('JSON · SQLite')).toBeNull()
    expect(screen.queryByText('English translation of the Quran, ayah by ayah.')).toBeNull()
    // The tafsir has no card preview here: its type icon is a tile beside the title.
    expect(cards[1].querySelector('[data-testid="card-preview"]')).toBeNull()
    expect(cards[1].querySelector('.bg-cat-tafsir-subtle svg')).not.toBeNull()
  })

  it('opens a detail page from a card with an in-app visit', () => {
    const visit = vi.spyOn(router, 'visit').mockImplementation(() => {})
    renderPage(CatalogPage, { props: catalogPageProps })

    fireEvent.click(screen.getByRole('link', { name: 'Tafsir Ibn Kathir' }))
    expect(visit).toHaveBeenCalledWith('/resources/tafsir/tafsir-ibn-kathir', expect.anything())
  })

  it('shows the filters of the URL in the controls, as chips and in the paging links', () => {
    renderPage(CatalogPage, { props: filtered })

    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search resources' }).value).toBe('sahih')
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort' }).value).toBe('name')
    // The sort is named for assistive technology; on screen it has an icon, not a label.
    expect(screen.queryByText('Sort')).toBeNull()
    const rail = within(screen.getByRole('complementary', { name: 'Filters' }))
    for (const name of [/^Madani/, /^IndoPak/, /^JSON/])
      expect(rail.getByRole('checkbox', { name }).getAttribute('aria-checked')).toBe('true')
    expect(rail.getByRole('checkbox', { name: /^Translation/ }).getAttribute('aria-checked')).toBe('false')
    const chips = within(screen.getByRole('group', { name: 'Active filters' }))
    expect(chips.getAllByRole('button', { name: /^Remove/ }).map((chip) => chip.getAttribute('aria-label'))).toEqual([
      'Remove “sahih”',
      'Remove Madani',
      'Remove IndoPak',
      'Remove JSON',
    ])
    const pages = within(screen.getByRole('navigation', { name: 'Pages' }))
    expect(pages.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/resources?q=sahih&script[]=madani&script[]=indopak&format=json&sort=name&page=3',
    )
    expect(pages.getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe(
      '/resources?q=sahih&script[]=madani&script[]=indopak&format=json&sort=name',
    )
  })

  it('reloads only the search props when a filter changes, adding a history entry', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(CatalogPage, { props: filtered })

    fireEvent.click(
      within(screen.getByRole('complementary', { name: 'Filters' })).getByRole('checkbox', { name: /^IndoPak/ }),
    )
    expect(get).toHaveBeenCalledWith(
      '/resources?q=sahih&script[]=madani&format=json&sort=name',
      {},
      { only: SEARCH_PROPS, preserveState: true, preserveScroll: true, replace: false },
    )

    fireEvent.click(screen.getByRole('button', { name: 'Remove JSON' }))
    expect(get).toHaveBeenLastCalledWith(
      '/resources?q=sahih&script[]=madani&script[]=indopak&sort=name',
      {},
      expect.objectContaining({ replace: false }),
    )
  })

  it('searches once the typing pauses, replacing the history entry', () => {
    vi.useFakeTimers()
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(CatalogPage, { props: catalogPageProps })

    const field = screen.getByRole('searchbox', { name: 'Search resources' })
    fireEvent.change(field, { target: { value: 'ur' } })
    fireEvent.change(field, { target: { value: 'urdu' } })
    expect(get).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(300))

    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('/resources?q=urdu&sort=popular', {}, expect.objectContaining({ replace: true }))
  })

  it('searches again when the field is cleared', () => {
    vi.useFakeTimers()
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(CatalogPage, { props: filtered })

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search resources' }), { target: { value: '' } })
    act(() => vi.advanceTimersByTime(300))
    expect(get).toHaveBeenCalledWith(
      '/resources?script[]=madani&script[]=indopak&format=json&sort=name',
      {},
      expect.objectContaining({ replace: true }),
    )
  })

  it('shows only the filters that fit the chosen type and still split its results', () => {
    renderPage(CatalogPage, {
      props: { ...catalogPageProps, filters: { ...catalogPageProps.filters, type: ['translation'], sort: null } },
    })

    const rail = within(screen.getByRole('complementary', { name: 'Filters' }))
    // Translations filter by language and granularity; the one language left does not split them.
    expect(rail.getByText('Type')).toBeDefined()
    expect(rail.getByText('Granularity')).toBeDefined()
    for (const title of ['Language', 'Script', 'Format', 'Status']) expect(rail.queryByText(title)).toBeNull()
    const sort = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort' })
    expect(
      within(sort)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Most downloaded', 'Name', 'Recently updated'])
  })

  it('lists Most downloaded once when a type is chosen and the URL asks for it', () => {
    renderPage(CatalogPage, {
      props: { ...catalogPageProps, filters: { ...catalogPageProps.filters, type: ['translation'], sort: 'popular' } },
    })

    const sort = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort' })
    expect(sort.value).toBe('')
    expect(
      within(sort)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Most downloaded', 'Name', 'Recently updated'])
  })

  it('shows the empty state and the request card when nothing matches', () => {
    renderPage(CatalogPage, { props: { ...filtered, results: [], cards: [], total: 0, pages: 1, page: 1 } })

    expect(screen.getByText('Nothing matches this search')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Clear all filters' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Request a resource' }).getAttribute('href')).toBe(
      'https://github.com/TarteelAI/quranic-universal-library/issues/new?template=resource_request.yml',
    )
  })

  it('shows the request card in the empty search state with no filters too', () => {
    renderPage(CatalogPage, { props: { ...catalogPageProps, results: [], cards: [], total: 0 } })

    expect(screen.getByText('Nothing matches this search')).toBeDefined()
    expect(screen.getByText("Can't find what you need?")).toBeDefined()
  })

  it('puts the results under a heading per category when they come grouped', () => {
    renderPage(CatalogPage, {
      props: {
        ...catalogPageProps,
        filters: { ...catalogPageProps.filters, sort: null },
        groups: [
          { category: { key: 'translation', label: 'Translation' }, total: 210, count: 1 },
          { category: { key: 'tafsir', label: 'Tafsir' }, total: 114, count: 1 },
        ],
      },
    })

    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort' }).value).toBe('')
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Translation',
      'Tafsir',
    ])
    expect(within(screen.getByRole('list', { name: 'Translation' })).getByRole('article').textContent).toContain(
      'Sahih International',
    )
    expect(within(screen.getByRole('list', { name: 'Tafsir' })).getByRole('article').textContent).toContain(
      'Tafsir Ibn Kathir',
    )
    expect(screen.queryByRole('list', { name: 'Resources' })).toBeNull()
  })

  it('switches to the list view with a history entry, and keeps it in the paging links', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    const { unmount } = renderPage(CatalogPage, { props: filtered })

    const grid = screen.getByRole('button', { name: 'Cards' })
    expect(grid.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(get).toHaveBeenCalledWith(
      '/resources?q=sahih&script[]=madani&script[]=indopak&format=json&sort=name&view=list',
      {},
      expect.objectContaining({ only: SEARCH_PROPS, replace: false }),
    )
    unmount()

    renderPage(CatalogPage, { props: { ...filtered, filters: { ...filtered.filters, view: 'list' } } })
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true')
    const groups = within(screen.getByRole('list', { name: 'Resources' })).getAllByTestId('version-group')
    expect(groups).toHaveLength(2)
    expect(within(groups[0]).getByTestId('version-row').querySelector('[data-testid="card-preview"]')).not.toBeNull()
    expect(
      within(screen.getByRole('navigation', { name: 'Pages' }))
        .getByRole('link', { name: 'Next' })
        .getAttribute('href'),
    ).toBe('/resources?q=sahih&script[]=madani&script[]=indopak&format=json&sort=name&page=3&view=list')
  })
  it('takes several values of a facet, and keeps one alone in the URL', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    const { unmount } = renderPage(CatalogPage, { props: { ...catalogPageProps, filters: { ...filtered.filters } } })
    const rail = () => within(screen.getByRole('complementary', { name: 'Filters' }))

    fireEvent.click(rail().getByRole('checkbox', { name: /^SQLite/ }))
    expect(get).toHaveBeenLastCalledWith(
      '/resources?q=sahih&script[]=madani&script[]=indopak&format[]=json&format[]=sqlite&sort=name',
      {},
      expect.objectContaining({ replace: false }),
    )
    unmount()

    renderPage(CatalogPage, { props: { ...filtered, filters: { ...filtered.filters, format: ['json', 'sqlite'] } } })
    fireEvent.click(rail().getByRole('checkbox', { name: /^JSON/ }))
    expect(get).toHaveBeenLastCalledWith(
      '/resources?q=sahih&script[]=madani&script[]=indopak&format=sqlite&sort=name',
      {},
      expect.anything(),
    )
  })

  it('shows a phrase of the query used as a filter as a chip, which takes its words out of the query', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(CatalogPage, {
      props: {
        ...catalogPageProps,
        filters: { ...catalogPageProps.filters, q: 'husary word timing', sort: null },
        phrases: [{ label: 'Word timings', rest: 'husary' }],
      },
    })

    expect(screen.queryByRole('button', { name: 'Remove “husary word timing”' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Word timings' }))
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('/resources?q=husary', {}, expect.objectContaining({ replace: false }))
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search resources' }).value).toBe('husary')
  })

  it('calls the order of recitations by its name, the finest timing first, and keeps the other sorts', () => {
    const sorts = () =>
      Array.from(screen.getByRole('combobox', { name: 'Sort' }).children, (option) => option.textContent)
    const filters = { ...catalogPageProps.filters, q: '', sort: null }
    const { vocabularies } = catalogPageProps
    const recitation = { ...vocabularies.types[0], key: 'recitation', label: 'Recitation' }
    const { unmount } = renderPage(CatalogPage, {
      props: {
        ...catalogPageProps,
        filters: { ...filters, type: ['recitation'] },
        vocabularies: { ...vocabularies, types: [...vocabularies.types, recitation] },
      },
    })
    expect(sorts()).toEqual(['Best timing first', 'Most downloaded', 'Name', 'Recently updated'])
    unmount()

    renderPage(CatalogPage, { props: { ...catalogPageProps, filters: { ...filters, type: ['translation'] } } })
    expect(sorts()).toEqual(['Most downloaded', 'Name', 'Recently updated'])
  })

  it('shows the overview: a few cards of each category with a link to all of them', () => {
    renderPage(CatalogPage, {
      props: {
        ...catalogPageProps,
        filters: { ...catalogPageProps.filters, sort: null },
        overview: [
          { key: 'translation', total: 204, cards: 1 },
          { key: 'tafsir', total: 108, cards: 1 },
        ],
      },
    })

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Translations',
      'Tafsirs',
    ])
    expect(screen.getByRole('link', { name: 'See all 204 translations' }).getAttribute('href')).toBe(
      '/resources/translation',
    )
    expect(within(screen.getByRole('list', { name: 'Tafsirs' })).getAllByRole('article')).toHaveLength(1)
    // Nothing to lay out in a list yet.
    expect(screen.queryByRole('group', { name: 'View' })).toBeNull()
  })

  it('links the tabs to the type pages, keeping the query, and marks the one shown', () => {
    renderPage(CatalogPage, { props: { ...filtered, filters: { ...filtered.filters, section: 'data' } } })

    const tabs = within(screen.getByRole('navigation', { name: 'Resource categories' }))
    expect(tabs.getByRole('link', { name: /^Tafsirs/ }).getAttribute('href')).toBe('/resources/tafsir?q=sahih')
    expect(tabs.getByRole('link', { name: /^All/ }).getAttribute('href')).toBe('/resources?q=sahih')
    expect(tabs.getByRole('link', { name: /^Quran data/ }).getAttribute('href')).toBe('/resources?q=sahih&section=data')
    expect(tabs.getByRole('link', { name: /^Quran data/ }).getAttribute('aria-current')).toBe('page')
  })
})
