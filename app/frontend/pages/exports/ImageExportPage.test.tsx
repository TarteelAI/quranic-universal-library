import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { imagesProps } from '@/test/exports'
import { renderPage } from '@/test/inertia'

import ImageExportPage from './ImageExportPage'

function choose(group: string, name: string) {
  const radio = screen.getByRole('radiogroup', { name: group }).querySelectorAll<HTMLButtonElement>('[role="radio"]')
  const button = [...radio].find((element) => element.textContent === name)!
  fireEvent.click(button)
  return button
}

describe('exports/ImageExportPage', () => {
  it('starts on the kind in the props, at the first ayah, in the first script when there is no colour tajweed one', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    expect(screen.getByRole('radio', { name: 'Ayah' }).getAttribute('aria-checked')).toBe('true')
    expect((screen.getByLabelText('Script') as HTMLSelectElement).value).toBe('code_v1')
    expect(screen.getByLabelText('Ayah (1 to 7)')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Download zip \(7 pictures\)/ })).toBeTruthy()
    const open = new URL(screen.getByRole('link', { name: 'Open this one' }).getAttribute('href')!, 'http://localhost')
    expect(open.pathname).toBe('/exports/ayah')
    expect(open.searchParams.get('ayah')).toBe('1:1')
    expect(open.searchParams.has('bare')).toBe(false)
  })

  it('counts the words of the chosen ayah for a word, and a range to its last word', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    choose('What to save', 'Word')
    fireEvent.change(screen.getByLabelText('Ayah (1 to 7)'), { target: { value: '7' } })

    expect(screen.getByLabelText('Word (1 to 9)')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Download zip \(9 pictures\)/ })).toBeTruthy()
    expect(screen.queryByText(/Max width/)).toBeNull()
  })

  it('pages through a mushaf with an outline font and no font size', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    choose('What to save', 'Mushaf page')
    expect(screen.queryByText(/Font size/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect((screen.getByLabelText(/^Page \(1 to/) as HTMLInputElement).value).toBe('2')
    expect([...(screen.getByLabelText('Font') as HTMLSelectElement).options].map((option) => option.text)).toEqual([
      "The mushaf's own",
      'Dotted',
      'Outline',
    ])
  })

  it('has no transparency or quality choice that the format cannot keep', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    expect(screen.queryByText(/Quality/)).toBeNull()
    choose('Format', 'JPEG')

    expect(screen.getByText(/Quality: 92%/)).toBeTruthy()
    const transparent = screen.getByRole('checkbox', { name: 'Transparent' }) as HTMLInputElement
    expect(transparent.disabled).toBe(true)
    expect(transparent.checked).toBe(false)
    expect(screen.getByText('JPEG has no transparency.')).toBeTruthy()
  })

  it('lets a number field be emptied while typing, and shows the value again on blur', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    const ayah = screen.getByLabelText('Ayah (1 to 7)') as HTMLInputElement
    fireEvent.change(ayah, { target: { value: '' } })
    expect(ayah.value).toBe('')
    fireEvent.change(ayah, { target: { value: '5' } })
    expect(ayah.value).toBe('5')
    expect(screen.getByRole('button', { name: /Download zip \(3 pictures\)/ })).toBeTruthy()
    fireEvent.change(ayah, { target: { value: '' } })
    fireEvent.blur(ayah)
    expect(ayah.value).toBe('5')
  })

  it('keeps the end of an ayah range when the ayah changes', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    const to = screen.getByLabelText('From ayah 1 to') as HTMLInputElement
    fireEvent.change(to, { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect((screen.getByLabelText('From ayah 2 to') as HTMLInputElement).value).toBe('4')
    expect(screen.getByRole('button', { name: /Download zip \(3 pictures\)/ })).toBeTruthy()
  })

  it('draws again only for a key that moves a slider', () => {
    renderPage(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    const slider = screen.getByLabelText(/^Font size: 64px/) as HTMLInputElement
    fireEvent.change(slider, { target: { value: '70' } })
    expect(screen.getByLabelText(/^Font size: 70px/)).toBeTruthy()
    fireEvent.keyUp(slider, { key: 'Tab' })
    const open = () => new URL(screen.getByRole('link', { name: 'Open this one' }).getAttribute('href')!, 'http://x')
    expect(open().searchParams.get('font_size')).toBe('64')
    fireEvent.keyUp(slider, { key: 'ArrowRight' })
    expect(open().searchParams.get('font_size')).toBe('70')
  })
})
