import { router } from '@inertiajs/react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ayahProps, mushafPageProps, mushafPages, mushafProps, wordProps } from '@/test/exports'
import { hydratePage, renderPage } from '@/test/inertia'

import AyahExportPage from './AyahExportPage'
import MushafExportPage from './MushafExportPage'
import MushafPageExportPage from './MushafPageExportPage'
import WordExportPage from './WordExportPage'

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

function visitedUrl(): URL {
  const call = vi.mocked(router.get).mock.calls.at(-1)
  return new URL(String(call?.[0]), 'http://localhost')
}

describe('export pages', () => {
  it('hydrates without a mismatch, then shows the toolbar to a person', async () => {
    const { container, logged, unmount } = await hydratePage(WordExportPage, { props: wordProps })
    expect(logged).toEqual([])
    expect(container.querySelector('.export-toolbar')).not.toBeNull()
    unmount()
    container.remove()
  })

  it('goes to the next word and changes the script, keeping the rest of the query', () => {
    window.history.replaceState(null, '', '/exports/word?word=1:1:2&font_size=40')
    vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(WordExportPage, { props: wordProps, url: '/exports/word?word=1:1:2&font_size=40' })

    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    expect(visitedUrl().searchParams.get('word')).toBe('1:1:3')
    expect(visitedUrl().searchParams.get('font_size')).toBe('40')

    fireEvent.change(screen.getByLabelText('Script'), { target: { value: 'text_qpc_hafs' } })
    expect(visitedUrl().searchParams.get('script')).toBe('text_qpc_hafs')
  })

  it('has no previous ayah before the first', () => {
    renderPage(AyahExportPage, { props: ayahProps })
    expect(screen.getByRole('button', { name: 'Previous ayah' })).toHaveProperty('disabled', true)
  })

  it('shows the page alone with ?bare=1', () => {
    window.history.replaceState(null, '', '/exports/ayah?bare=1')
    renderPage(AyahExportPage, { props: ayahProps, url: '/exports/ayah?bare=1' })
    expect(document.querySelector('.export-toolbar')).toBeNull()
  })

  it('turns tracing off and goes to another page of the mushaf', () => {
    window.history.replaceState(null, '', '/exports/mushaf_page?mushaf_id=2&page_number=2&css_class=tracing-mushaf')
    vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(MushafPageExportPage, { props: mushafPageProps })

    fireEvent.click(screen.getByLabelText('Tracing lines'))
    expect(visitedUrl().searchParams.has('css_class')).toBe(false)

    fireEvent.change(screen.getByLabelText('Page (of 604)'), { target: { value: '30' } })
    fireEvent.submit(screen.getByLabelText('Page (of 604)').closest('form')!)
    expect(visitedUrl().searchParams.get('page_number')).toBe('30')
  })

  it('runs the line checks and lists what they found', async () => {
    renderPage(MushafExportPage, { props: mushafProps })

    fireEvent.click(screen.getByRole('button', { name: 'Find anomalies' }))
    await screen.findByText(/Anomalies: 0 lines on 0 pages/)

    fireEvent.click(screen.getByRole('button', { name: 'Line width ratios' }))
    await screen.findByText(/Ratios: 1 lines on 1 pages/)
    screen.getByText('L3: 0')
    expect(document.querySelectorAll('.line-flagged')).toHaveLength(1)

    fireEvent.click(screen.getByLabelText('Turn off justification'))
    expect(document.getElementById('content')?.classList.contains('no-justify')).toBe(true)
  })

  it('shows the size while the slider moves, and loads it on a key that moves it, not on Tab', () => {
    vi.spyOn(router, 'get').mockImplementation(() => {})
    renderPage(WordExportPage, { props: wordProps })

    const slider = screen.getByLabelText(/^Size \(/) as HTMLInputElement
    fireEvent.change(slider, { target: { value: '90' } })
    expect(screen.getByLabelText('Size (90px)')).toBe(slider)
    fireEvent.keyUp(slider, { key: 'Tab' })
    expect(router.get).not.toHaveBeenCalled()
    fireEvent.keyUp(slider, { key: 'ArrowRight' })
    expect(visitedUrl().searchParams.get('font_size')).toBe('90')
  })

  it('lets a chosen colour win over the marker colours', () => {
    renderPage(MushafPageExportPage, { props: { ...mushafPageProps, color: '#ff0000' } })
    expect(document.getElementById('content')?.classList.contains('custom-color')).toBe(true)
  })

  it('draws no #content for a mushaf it cannot draw, or a page it does not have', () => {
    renderPage(MushafPageExportPage, {
      props: { ...mushafPageProps, pages: { ...mushafPages, rendering: 'none', pages: [] } },
    })
    expect(document.getElementById('content')).toBeNull()
    screen.getByText(/cannot be exported here/)
  })

  it('draws no #content on the line checks for a mushaf it cannot draw', () => {
    renderPage(MushafExportPage, { props: { ...mushafProps, pages: { ...mushafPages, rendering: 'none', pages: [] } } })
    expect(document.getElementById('content')).toBeNull()
    screen.getByText(/cannot be exported here/)
  })
})
