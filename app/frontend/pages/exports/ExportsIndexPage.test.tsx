import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { indexProps } from '@/test/exports'
import { renderPage } from '@/test/inertia'

import ExportsIndexPage from './ExportsIndexPage'

function form(name: string) {
  const section = screen.getByRole('region', { name })
  return { section: within(section), form: section.querySelector('form')! }
}

describe('exports/ExportsIndexPage', () => {
  it('has a GET form for each export page, with the query names the pages read', () => {
    renderPage(ExportsIndexPage, { props: indexProps, url: '/exports' })

    const forms = ['Word', 'Ayah', 'Mushaf page', 'Mushaf line checks'].map((name) => form(name).form)
    expect(forms.map((element) => element.getAttribute('action'))).toEqual([
      '/exports/word',
      '/exports/ayah',
      '/exports/mushaf_page',
      '/exports/mushaf',
    ])
    expect(forms.map((element) => element.getAttribute('method'))).toEqual(['get', 'get', 'get', 'get'])
    expect([...forms[0].elements].map((field) => (field as HTMLInputElement).name).filter(Boolean)).toEqual([
      'word',
      'script',
      'font_size',
    ])
    expect([...forms[2].elements].map((field) => (field as HTMLInputElement).name).filter(Boolean)).toEqual([
      'mushaf_id',
      'page_number',
      'font',
    ])
    expect([...forms[3].elements].map((field) => (field as HTMLInputElement).name).filter(Boolean)).toEqual([
      'mushaf_id',
      'per_page',
    ])
  })

  it('links to the image tool', () => {
    renderPage(ExportsIndexPage, { props: indexProps, url: '/exports' })

    expect(screen.getByRole('link', { name: /Save Quran images/ }).getAttribute('href')).toBe('/exports/images')
  })

  it('starts the scripts at QPC V1 and lists the image only for an ayah', () => {
    renderPage(ExportsIndexPage, { props: indexProps, url: '/exports' })

    const word = form('Word').section.getByLabelText('Script') as HTMLSelectElement
    expect(word.value).toBe('code_v1')
    expect([...word.options].map((option) => option.value)).toEqual(['code_v1', 'text_qpc_hafs'])
    const ayah = form('Ayah').section.getByLabelText('Script') as HTMLSelectElement
    expect([...ayah.options].map((option) => option.value)).toContain('image')
  })

  it('limits the page number to the pages of the chosen mushaf', () => {
    renderPage(ExportsIndexPage, { props: indexProps, url: '/exports' })

    const { section } = form('Mushaf page')
    const page = section.getByLabelText('Page (1 to 604)')
    expect(page.getAttribute('max')).toBe('604')
    fireEvent.change(section.getByLabelText('Mushaf'), { target: { value: '6' } })
    expect(section.getByLabelText('Page (1 to 548)').getAttribute('max')).toBe('548')
    const font = section.getByLabelText('Font') as HTMLSelectElement
    expect([...font.options].map((option) => option.textContent)).toEqual(["The mushaf's own", 'Dotted', 'Outline'])
  })
})
