import { router } from '@inertiajs/react'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { layoutPageProps, typePageProps } from '@/test/catalog'
import { renderPage } from '@/test/inertia'
import type { CatalogTypesShow } from '@/types/serializers'

import TypePage from './TypePage'

describe('catalog/TypePage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the type title, its description and the resource count', () => {
    renderPage(TypePage, { props: typePageProps })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Translations2')
    expect(screen.getByText('Translations of the Quran in many languages.')).toBeDefined()
  })

  it('shows one card per resource, linking to its detail page', () => {
    renderPage(TypePage, { props: typePageProps })

    const cards = within(screen.getByRole('list', { name: 'Translations' })).getAllByRole('article')
    expect(cards).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Sahih International' }).getAttribute('href')).toBe(
      '/resources/translation/sahih-international',
    )
    // What every card of the type would repeat, and the file formats, are not on them.
    expect(cards[0].textContent).toBe('Sahih International')
    expect(within(cards[0]).getByTestId('card-preview').dataset.kind).toBe('text')
  })

  it("takes the first of the type's sorts as the default, which the URL leaves out", () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    const sorts = [{ key: 'timing', label: 'Best timing first' }, ...typePageProps.sorts]
    const search = { q: '', sort: 'popular' as const, page: 1, pages: 1, matches: 2, phrases: [], filters: [] }
    renderPage(TypePage, { props: { ...typePageProps, sorts, search } })

    const select = screen.getByRole('combobox', { name: 'Sort' })
    fireEvent.change(select, { target: { value: 'timing' } })
    expect(get).toHaveBeenLastCalledWith('/resources/translation', {}, expect.anything())
    fireEvent.change(select, { target: { value: 'name' } })
    expect(get).toHaveBeenLastCalledWith('/resources/translation?sort=name', {}, expect.anything())
  })

  it('shows the type icon in the header', () => {
    renderPage(TypePage, { props: typePageProps })

    const header = screen.getByRole('heading', { level: 1 }).parentElement!.parentElement!
    expect(header.querySelector('.bg-cat-translation-subtle svg')).not.toBeNull()
  })

  it('opens a detail page from a card with an in-app visit', () => {
    const visit = vi.spyOn(router, 'visit').mockImplementation(() => {})
    renderPage(TypePage, { props: typePageProps })

    fireEvent.click(screen.getByRole('link', { name: 'Sahih International' }))
    expect(visit).toHaveBeenCalledWith('/resources/translation/sahih-international', expect.anything())
  })

  it("links to the type's format docs, a page outside the new pages, with a plain link", () => {
    const visit = vi.spyOn(router, 'visit').mockImplementation(() => {})
    renderPage(TypePage, { props: typePageProps })

    const docs = screen.getByRole('link', { name: 'Translation format docs' })
    expect(docs.getAttribute('href')).toBe('/docs/resource-translations')
    fireEvent.click(docs)
    expect(visit).not.toHaveBeenCalled()
  })

  it('shows no format docs link for a type without a guide', () => {
    renderPage(TypePage, { props: { ...typePageProps, guidePath: null } })

    expect(screen.queryByRole('link', { name: /format docs/ })).toBeNull()
  })

  it('links to every type page and marks the current one', () => {
    renderPage(TypePage, { props: typePageProps })

    const nav = screen.getByRole('navigation', { name: 'Other resource types' })
    expect(within(nav).getByRole('link', { name: 'Tafsirs' }).getAttribute('href')).toBe('/resources/tafsir')
    expect(within(nav).getByRole('link', { name: 'Translations' }).getAttribute('aria-current')).toBe('page')
  })

  it('says so when no resource of the type is published', () => {
    renderPage(TypePage, { props: { ...typePageProps, resources: [], cards: [], total: 0 } })

    expect(screen.getByText('No resources of this type are published yet.')).toBeDefined()
  })

  it('shows no "Which one should I pick?" block and no older versions for a type without status data', () => {
    renderPage(TypePage, { props: typePageProps })

    expect(screen.queryByRole('heading', { name: 'Which one should I pick?' })).toBeNull()
    expect(screen.queryByText(/Older versions/)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows the pick block and collapses older versions', () => {
    renderPage(TypePage, { props: layoutPageProps })

    expect(screen.getByRole('heading', { level: 2, name: 'Which one should I pick?' })).toBeDefined()
    expect(screen.getByText('Use the layout of the printed mushaf that your readers know.')).toBeDefined()

    const current = within(screen.getByRole('list', { name: 'Mushaf layouts' })).getAllByRole('article')
    expect(current.map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'KFGQPC V2 layout',
      'Indopak 15 lines',
      'Mushaf Qatar',
    ])
    expect(within(current[2]).getByText('15 lines · 604 pages')).toBeDefined()
    expect(screen.queryByText('Recommended')).toBeNull()

    const older = screen.getByText(/Older versions \(2\)/).closest('details')
    expect(older?.open).toBe(false)
    // jsdom does not toggle <details> on a summary click; the browser test covers that.
    older!.open = true
    const olderCards = within(screen.getByRole('list', { name: 'Older versions' })).getAllByRole('article')
    expect(olderCards).toHaveLength(2)
    expect(within(olderCards[0]).getByText('Legacy')).toBeDefined()
    const superseded = olderCards[1]
    expect(within(superseded).getByText('Superseded')).toBeDefined()
    expect(within(superseded).getByRole('link', { name: 'Replaced by KFGQPC V2 layout' }).getAttribute('href')).toBe(
      '/resources/mushaf-layout/kfgqpc-v2-layout',
    )
  })

  it('shows every card once across the groups', () => {
    const { container } = renderPage(TypePage, { props: layoutPageProps })

    expect(container.querySelectorAll('article')).toHaveLength(layoutPageProps.resources.length)
  })

  it('shows the comparison table with typed facts, linking each layout and its font', () => {
    renderPage(TypePage, { props: layoutPageProps })

    const table = screen.getByRole('table', { name: 'Comparison' })
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent)
    expect(headers).toEqual([
      'Mushaf layout',
      'Script family',
      'Pages',
      'Lines per page',
      'Rendering',
      'Font',
      'Status',
    ])
    const [, first, second] = within(table).getAllByRole('row')
    expect(
      within(first)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['KFGQPC V2 layout', 'Madani', '604', '15', 'Glyph font for each page', 'QPC V2 Font', 'Stable'])
    expect(within(first).getByRole('link', { name: 'QPC V2 Font' }).getAttribute('href')).toBe(
      '/resources/font/qpc-v2-font',
    )
    const visit = vi.spyOn(router, 'visit').mockImplementation(() => {})
    fireEvent.click(within(first).getByRole('link', { name: 'KFGQPC V2 layout' }))
    expect(visit).toHaveBeenCalledWith('/resources/mushaf-layout/kfgqpc-v2-layout', expect.anything())
    fireEvent.click(within(first).getByRole('link', { name: 'QPC V2 Font' }))
    expect(visit).toHaveBeenLastCalledWith('/resources/font/qpc-v2-font', expect.anything())
    expect(
      within(second)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Old Indopak layout', '–', '–', '–', '–', '–', 'Legacy'])
  })

  describe('a type with many resources', () => {
    const languages = [
      { key: 'en', name: 'English', count: 60 },
      { key: 'ur', name: 'Urdu', count: 12 },
      { key: 'id', name: 'Indonesian', count: 9 },
      { key: 'tr', name: 'Turkish', count: 8 },
      { key: 'fr', name: 'French', count: 6 },
      { key: 'bn', name: 'Bengali', count: 5 },
      { key: 'ru', name: 'Russian', count: 4 },
    ]
    const searched: CatalogTypesShow = {
      ...typePageProps,
      total: 204,
      search: {
        q: 'sahih',
        sort: 'name',
        page: 2,
        pages: 3,
        matches: 60,
        phrases: [],
        filters: [
          {
            key: 'language',
            label: 'Language',
            values: ['en'],
            options: languages,
          },
          {
            key: 'granularity',
            label: 'Granularity',
            values: [],
            options: [
              { key: '1_word', name: 'Word by word', count: 5 },
              { key: '1_ayah', name: 'Ayah by ayah', count: 55 },
            ],
          },
        ],
      },
    }

    afterEach(() => vi.useRealTimers())

    const rail = () => within(screen.getByRole('complementary', { name: 'Filters' }))

    it('shows the search, the filters of the type, the sort and the pages, from the URL', () => {
      renderPage(TypePage, { props: searched })

      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Translations204')
      expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search translations' }).value).toBe('sahih')
      expect(
        rail()
          .getByRole('checkbox', { name: /^English/ })
          .getAttribute('aria-checked'),
      ).toBe('true')
      expect(rail().getByRole('checkbox', { name: /^Urdu/ }).getAttribute('aria-checked')).toBe('false')
      expect(rail().getByText('Granularity')).toBeDefined()
      expect(screen.getByRole('button', { name: 'Remove English' })).toBeDefined()
      // The sort has an icon, not a visible label.
      expect(screen.queryByText('Sort')).toBeNull()
      const sort = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort' })
      expect(sort.value).toBe('name')
      expect(
        within(sort)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['Most downloaded', 'Name', 'Recently updated'])
      const pages = within(screen.getByRole('navigation', { name: 'Pages' }))
      expect(pages.getByText('Page 2 of 3')).toBeDefined()
      expect(pages.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
        '/resources/translation?q=sahih&language=en&sort=name&page=3',
      )
      expect(pages.getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe(
        '/resources/translation?q=sahih&language=en&sort=name',
      )
    })

    it('reloads the cards when a filter or the sort changes, adding a history entry', () => {
      const get = vi.spyOn(router, 'get').mockImplementation(() => {})
      renderPage(TypePage, { props: searched })

      // A second value of one filter: both are in the URL.
      fireEvent.click(rail().getByRole('checkbox', { name: /^Urdu/ }))
      expect(get).toHaveBeenCalledWith(
        '/resources/translation?q=sahih&language[]=en&language[]=ur&sort=name',
        {},
        expect.objectContaining({
          only: ['resources', 'cards', 'sections', 'view', 'search'],
          preserveState: true,
          preserveScroll: true,
          replace: false,
        }),
      )
      fireEvent.click(rail().getByRole('checkbox', { name: /^English/ }))
      expect(get).toHaveBeenLastCalledWith(
        '/resources/translation?q=sahih&sort=name',
        {},
        expect.objectContaining({ replace: false }),
      )
      // Most downloaded is the order a type page opens in, so the URL leaves it out.
      fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'popular' } })
      expect(get).toHaveBeenLastCalledWith(
        '/resources/translation?q=sahih&language=en',
        {},
        expect.objectContaining({ replace: false }),
      )
      fireEvent.click(screen.getByRole('button', { name: 'List' }))
      expect(get).toHaveBeenLastCalledWith(
        '/resources/translation?q=sahih&language=en&sort=name&view=list',
        {},
        expect.objectContaining({ replace: false }),
      )
    })

    it('shows a filter change on the checkbox at once and fades the old cards while they load', () => {
      const get = vi.spyOn(router, 'get').mockImplementation(() => {})
      const { unmount } = renderPage(TypePage, { props: searched })
      const busy = () => document.querySelector('[aria-busy][class*="transition-opacity"]')!

      fireEvent.click(rail().getByRole('checkbox', { name: /^Word by word/ }))
      const options = get.mock.lastCall![2]!
      act(() => options.onStart!({} as never))
      expect(busy().getAttribute('aria-busy')).toBe('true')
      expect(busy().className).toContain('opacity-50')
      act(() => options.onFinish!({} as never))
      expect(busy().getAttribute('aria-busy')).toBe('false')

      // What Inertia renders before the server answers (a mocked router cannot apply it itself).
      const update = options.optimistic!({ search: searched.search } as never) as Pick<CatalogTypesShow, 'search'>
      unmount()
      renderPage(TypePage, { props: { ...searched, ...update } })
      expect(
        rail()
          .getByRole('checkbox', { name: /^Word by word/ })
          .getAttribute('aria-checked'),
      ).toBe('true')
      expect(
        rail()
          .getByRole('checkbox', { name: /^English/ })
          .getAttribute('aria-checked'),
      ).toBe('true')
      expect(within(screen.getByRole('navigation', { name: 'Pages' })).getByText('Page 1 of 3')).toBeDefined()
    })

    it('fades the old cards while another page loads', () => {
      vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => {})
      renderPage(TypePage, { props: searched })

      act(() => {
        fireEvent.click(within(screen.getByRole('navigation', { name: 'Pages' })).getByRole('link', { name: 'Next' }))
      })
      expect(document.querySelector('[aria-busy][class*="transition-opacity"]')!.getAttribute('aria-busy')).toBe('true')
    })

    it('searches again when the field is cleared', () => {
      vi.useFakeTimers()
      const get = vi.spyOn(router, 'get').mockImplementation(() => {})
      renderPage(TypePage, { props: searched })

      fireEvent.change(screen.getByRole('searchbox', { name: 'Search translations' }), { target: { value: '' } })
      act(() => vi.advanceTimersByTime(300))
      expect(get).toHaveBeenCalledWith(
        '/resources/translation?language=en&sort=name',
        {},
        expect.objectContaining({ replace: true }),
      )
    })

    it('searches once the typing pauses, replacing the history entry', () => {
      vi.useFakeTimers()
      const get = vi.spyOn(router, 'get').mockImplementation(() => {})
      renderPage(TypePage, { props: searched })

      fireEvent.change(screen.getByRole('searchbox', { name: 'Search translations' }), { target: { value: 'urdu' } })
      expect(get).not.toHaveBeenCalled()
      act(() => vi.advanceTimersByTime(300))
      expect(get).toHaveBeenCalledWith(
        '/resources/translation?q=urdu&language=en&sort=name',
        {},
        expect.objectContaining({ replace: true }),
      )
    })

    it('says so when nothing matches, and still offers the request card', () => {
      renderPage(TypePage, {
        props: { ...searched, resources: [], cards: [], search: { ...searched.search!, matches: 0 } },
      })

      expect(screen.getByText('Nothing matches this search')).toBeDefined()
      expect(screen.queryByText('No resources of this type are published yet.')).toBeNull()
      expect(screen.getByRole('link', { name: 'Request a resource' })).toBeDefined()
    })
  })

  it('shows no search, filters or pages for a type that is not searched', () => {
    renderPage(TypePage, { props: typePageProps })

    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Language' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull()
  })

  it('shows the request card on every type page, linking where the header request link does', () => {
    for (const props of [typePageProps, layoutPageProps, { ...typePageProps, resources: [], cards: [], total: 0 }]) {
      const { unmount } = renderPage(TypePage, { props })
      expect(screen.getByText("Can't find what you need?")).toBeDefined()
      expect(screen.getByRole('link', { name: 'Request a resource' }).getAttribute('href')).toBe(
        'https://github.com/TarteelAI/quranic-universal-library/issues/new?template=resource_request.yml',
      )
      unmount()
    }
  })
  it('puts fonts under a heading for each use, and the layouts of one script behind a control', () => {
    const headings = ['Quran text', 'Quran text', 'Surah names']
    const fonts = typePageProps.cards.concat({ ...typePageProps.cards[0], key: 'resource:9' })
    const { unmount } = renderPage(TypePage, {
      props: { ...typePageProps, cards: fonts.map((card, index) => ({ ...card, heading: headings[index] })) },
    })
    expect(within(screen.getByRole('list', { name: 'Quran text' })).getAllByRole('article')).toHaveLength(2)
    expect(screen.getByRole('heading', { level: 2, name: 'Surah names' })).toBeDefined()
    unmount()

    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    const script = {
      key: 'script' as const,
      label: 'Script',
      values: [],
      options: [
        { key: 'madani', name: 'Madani', count: 3 },
        { key: 'indopak', name: 'IndoPak', count: 2 },
      ],
    }
    renderPage(TypePage, {
      props: {
        ...layoutPageProps,
        search: { q: '', sort: 'popular', page: 1, pages: 1, matches: 5, phrases: [], filters: [script] },
      },
    })
    const control = within(screen.getByRole('group', { name: 'Script' }))
    expect(control.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(control.getByRole('button', { name: /^IndoPak/ }))
    expect(get).toHaveBeenCalledWith('/resources/mushaf-layout?script=indopak', {}, expect.anything())
    expect(screen.queryByRole('complementary', { name: 'Filters' })).toBeNull()
  })
})
