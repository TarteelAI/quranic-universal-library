import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { FacetGroup } from './catalog'

const languages = ['English', 'Urdu', 'Bengali', 'Russian', 'Turkish', 'French', 'Spanish', 'German', 'Malay']
const options = (checked: string[] = []) =>
  languages.map((label) => ({ value: label, label, count: 1, checked: checked.includes(label) }))
const shown = () =>
  screen.getAllByRole('checkbox').map((box) => box.closest('label')!.querySelector('.truncate')!.textContent)

describe('FacetGroup', () => {
  it('shows a short facet whole', () => {
    render(<FacetGroup title="Language" options={options().slice(0, 8)} onToggle={() => {}} />)

    expect(shown()).toHaveLength(8)
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('shows seven values of a long one, the checked ones and, when asked, the rest', () => {
    render(<FacetGroup title="Language" options={options(['Malay'])} onToggle={() => {}} />)

    expect(shown()).toEqual([...languages.slice(0, 7), 'Malay'])
    fireEvent.click(screen.getByRole('button', { name: 'Show all 9' }))
    expect(shown()).toEqual(languages)
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(shown()).toHaveLength(8)
  })

  it('finds a value among all of them', () => {
    const onToggle = vi.fn()
    render(<FacetGroup title="Language" options={options()} onToggle={onToggle} />)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Find in language' }), { target: { value: 'ger' } })
    expect(shown()).toEqual(['German'])
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onToggle).toHaveBeenCalledWith('German')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zz' } })
    expect(screen.getByText('No match.')).toBeDefined()
  })

  it('finds a value with or without its accents', () => {
    const labels = ['Français', 'Türkçe', 'Español', ...languages]
    render(
      <FacetGroup
        title="Language"
        options={labels.map((label) => ({ value: label, label, count: 1, checked: false }))}
        onToggle={() => {}}
      />,
    )
    const find = (value: string) => {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value } })
      return shown()
    }

    expect(find('francais')).toEqual(['Français'])
    expect(find('TURKCE')).toEqual(['Türkçe'])
    expect(find('españ')).toEqual(['Español'])
    expect(find('ürdu')).toEqual(['Urdu'])
  })
})
