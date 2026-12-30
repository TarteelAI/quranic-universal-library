import { router } from '@inertiajs/react'
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'
import type { SiteSearchIndex } from '@/types/serializers'

import SearchPage from './SearchPage'

const base: SiteSearchIndex = {
  query: '',
  exact: false,
  across: false,
  script: 'text_qpc_hafs',
  scripts: [
    { value: 'text_qpc_hafs', label: 'QPC Hafs' },
    { value: 'text_uthmani', label: 'Uthmani (Me Quran)' },
  ],
  minQueryLength: 2,
  font: null,
  results: null,
}

const results: SiteSearchIndex['results'] = {
  page: 1,
  pages: 2,
  count: 21,
  ayahs: [
    {
      key: '1:1',
      matchedIn: ['QPC Hafs'],
      segments: [
        { text: 'بِسۡمِ ', match: false },
        { text: 'ٱللَّهِ', match: true },
        { text: ' ٱلرَّحۡمَٰنِ', match: false },
      ],
    },
  ],
}

describe('site/SearchPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('offers examples before a search', () => {
    renderPage(SearchPage, { props: base, url: '/search' })

    const example = screen.getByRole('link', { name: /An ayah by number/ })
    expect(example.getAttribute('href')).toBe('/search?q=2%3A255')
  })

  it('searches with the options in the URL, leaving the defaults out', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(SearchPage, { props: base, url: '/search' })

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' الله ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))

    expect(get).toHaveBeenCalledTimes(1)
    expect(get.mock.calls[0][0]).toBe('/search?q=%D8%A7%D9%84%D9%84%D9%87')
  })

  it('searches again when an option changes once there is a query', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(SearchPage, { props: { ...base, query: 'الله', results }, url: '/search?q=الله' })

    fireEvent.click(screen.getByRole('checkbox', { name: /Exact match/ }))
    expect(get.mock.calls[0][0]).toContain('exact=1')

    fireEvent.change(screen.getByRole('combobox', { name: 'Script' }), { target: { value: 'text_uthmani' } })
    expect(get.mock.calls[1][0]).toContain('script=text_uthmani')
  })

  it('trims the query when an option change searches again', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(SearchPage, { props: base, url: '/search' })

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' الله ' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Exact match/ }))

    expect(get.mock.calls[0][0]).toBe('/search?q=%D8%A7%D9%84%D9%84%D9%87&exact=1')
  })

  it('goes to the plain /search for an empty search', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(SearchPage, { props: { ...base, query: 'الله', results }, url: '/search?q=الله' })

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))

    expect(get.mock.calls[0][0]).toBe('/search')
  })

  it('keeps the results page when only the display script changes', () => {
    const get = vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(SearchPage, {
      props: { ...base, query: 'الله', results: { ...results, page: 2 } },
      url: '/search?q=الله&page=2',
    })

    fireEvent.change(screen.getByRole('combobox', { name: 'Script' }), { target: { value: 'text_uthmani' } })
    expect(get.mock.calls[0][0]).toContain('script=text_uthmani&page=2')

    fireEvent.click(screen.getByRole('checkbox', { name: /Exact match/ }))
    expect(get.mock.calls[1][0]).not.toContain('page=')
  })

  it('marks the matched text and links each ayah and the next page', () => {
    renderPage(SearchPage, { props: { ...base, query: 'الله', results }, url: '/search?q=الله' })

    const list = screen.getByRole('region', { name: 'Results' })
    expect(within(list).getByText('21 ayahs · page 1 of 2')).toBeTruthy()
    expect(list.querySelector('mark')?.textContent).toBe('ٱللَّهِ')
    expect(within(list).getByRole('link', { name: '1:1' }).getAttribute('href')).toBe('/ayah/1:1')
    expect(within(list).getByText('QPC Hafs')).toBeTruthy()
    expect(within(list).getByRole('link', { name: /Next/ }).getAttribute('href')).toContain('page=2')
  })

  it('says when nothing matched', () => {
    renderPage(SearchPage, {
      props: { ...base, query: 'xyz', results: { page: 1, pages: 1, count: 0, ayahs: [] } },
      url: '/search?q=xyz',
    })

    expect(screen.getByText(/No ayahs found/)).toBeTruthy()
  })
})
