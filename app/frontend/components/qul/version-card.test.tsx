import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { cardLabels, reciterCard, recordings, typePageProps } from '@/test/catalog'

import { VersionCard } from './version-card'
import { VersionList } from './version-list'

const pills = () => within(screen.getByRole('group', { name: 'Versions of Mahmoud Khalil Al-Husary' }))
const names = () =>
  pills()
    .getAllByRole('button')
    .map((pill) => pill.textContent)

describe('VersionCard', () => {
  it('has a pill for each recording, and says its timing level and length', () => {
    render(<VersionCard card={reciterCard} versions={recordings} labels={cardLabels} />)

    expect(names()).toEqual(['Murattal', 'Ijazah', 'Mujawwad', 'Muallim'])
    expect(screen.getByText('4 recordings')).toBeDefined()
    expect(screen.getByTestId('version-facts').textContent).toBe('Letter & word timings · ~43 habout 43 hours')
  })

  it('names four timing levels, and the files only of a recording without a gapless version', () => {
    render(<VersionCard card={reciterCard} versions={recordings} labels={cardLabels} />)
    const facts = () => screen.getByTestId('version-facts').textContent

    fireEvent.click(pills().getByRole('button', { name: 'Ijazah' }))
    expect(facts()).toBe('Word timings · Ayah files only')
    fireEvent.click(pills().getByRole('button', { name: 'Mujawwad' }))
    expect(facts()).toMatch(/^Ayah timings · ~/)
    fireEvent.click(pills().getByRole('button', { name: 'Muallim' }))
    expect(facts()).toBe('No timing')
  })

  it('changes the preview, the facts, the title link and the bundle in place', () => {
    render(<VersionCard card={reciterCard} versions={recordings} labels={cardLabels} />)
    const link = screen.getByRole('link', { name: 'Mahmoud Khalil Al-Husary' })
    expect(link.getAttribute('href')).toBe('/resources/recitation/husary-21')
    const well = screen.getByTestId('card-preview')

    fireEvent.click(pills().getByRole('button', { name: 'Mujawwad' }))
    expect(link.isConnected).toBe(true)
    expect(link.getAttribute('href')).toBe('/resources/recitation/husary-23')
    expect(pills().getByRole('button', { name: 'Mujawwad' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('version-facts').textContent).toContain('Ayah timings')
    expect(
      screen.getByRole('button', { name: `Add ${recordings.find((version) => version.id === 23)!.name} to bundle` }),
    ).toBeDefined()
    // The version's own well.
    expect(screen.getByTestId('card-preview')).not.toBe(well)
  })

  it('keeps the version chosen when a filter changes the others, and shows the first while it is filtered out', () => {
    const [murattal, , mujawwad, muallim] = recordings
    const card = (versions: typeof recordings) => (
      <VersionCard card={reciterCard} versions={versions} labels={cardLabels} />
    )
    const { rerender } = render(card(recordings))
    const pressed = () => pills().getByRole('button', { pressed: true }).textContent
    const href = () => screen.getByRole('link', { name: 'Mahmoud Khalil Al-Husary' }).getAttribute('href')

    fireEvent.click(pills().getByRole('button', { name: 'Mujawwad' }))
    // Murattal goes, so Mujawwad is now the first.
    rerender(card([mujawwad, muallim]))
    expect(pressed()).toBe('Mujawwad')
    expect(href()).toBe('/resources/recitation/husary-23')

    rerender(card([murattal, muallim]))
    expect(pressed()).toBe('Murattal')
    expect(href()).toBe('/resources/recitation/husary-21')

    rerender(card(recordings))
    expect(pressed()).toBe('Mujawwad')
  })

  it('keeps the version chosen on screen when a filter moves it behind the button', () => {
    const versions = Array.from({ length: 9 }, (_, index) => ({
      ...recordings[0],
      id: 100 + index,
      version: `Translation ${index}`,
    }))
    const card = (shown: typeof versions) => <VersionCard card={reciterCard} versions={shown} labels={cardLabels} />
    const { rerender } = render(card(versions.slice(6)))

    fireEvent.click(pills().getByRole('button', { name: 'Translation 7' }))
    rerender(card(versions))
    expect(names()).toEqual([0, 1, 2, 3, 4, 7].map((index) => `Translation ${index}`).concat('3 more'))
    expect(pills().getByRole('button', { pressed: true }).textContent).toBe('Translation 7')
  })

  it('shows the first five of many pills, and the rest when asked', () => {
    const versions = Array.from({ length: 9 }, (_, index) => ({
      ...recordings[0],
      id: 100 + index,
      version: `Translation ${index}`,
    }))
    render(<VersionCard card={reciterCard} versions={versions} labels={cardLabels} />)

    expect(names()).toEqual([0, 1, 2, 3, 4].map((index) => `Translation ${index}`).concat('4 more'))
    fireEvent.click(pills().getByRole('button', { name: '4 more' }))
    expect(names()).toHaveLength(10)
    fireEvent.click(pills().getByRole('button', { name: 'Translation 8' }))
    // The version shown is always one of the pills.
    fireEvent.click(pills().getByRole('button', { name: 'Show fewer' }))
    expect(pills().getByRole('button', { name: 'Translation 0' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('has no pills for one resource, and names its type only on a page of several', () => {
    const [version] = typePageProps.resources
    const [card] = typePageProps.cards
    const { unmount } = render(<VersionCard card={card} versions={[version]} labels={cardLabels} />)
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.queryByText('Translation')).toBeNull()
    unmount()

    const types = [{ key: 'translation', label: 'Translation' }]
    render(<VersionCard card={card} versions={[version]} labels={{ ...cardLabels, types }} />)
    expect(screen.getByText('Translation')).toBeDefined()
  })
})

describe('VersionList', () => {
  it('lists each recording of a reciter with its timing and length, under one well', () => {
    render(<VersionList label="Recitations" cards={[reciterCard]} versions={recordings} labels={cardLabels} />)

    const rows = screen.getAllByTestId('version-row')
    expect(rows).toHaveLength(4)
    expect(within(rows[1]).getByRole('button', { name: 'Play Ijazah' })).toBeDefined()
    expect(rows[0].textContent).toContain('Letter & word timings')
    expect(rows[0].textContent).not.toMatch(/surah by surah|files/i)
    expect(rows[1].textContent).toContain('Ayah files only')
    expect(rows[3].textContent).toContain('No timing')
    expect(screen.getAllByTestId('card-preview')).toHaveLength(1)
    expect(within(rows[2]).getByRole('link', { name: 'Mujawwad' }).getAttribute('href')).toBe(
      '/resources/recitation/husary-23',
    )
  })

  it('folds a long group', () => {
    const versions = Array.from({ length: 8 }, (_, index) => ({ ...typePageProps.resources[0], id: 200 + index }))
    const card = { ...typePageProps.cards[0], ids: versions.map(({ id }) => id) }
    render(<VersionList label="Translations" cards={[card]} versions={versions} labels={cardLabels} />)

    expect(screen.getAllByTestId('version-row')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }))
    expect(screen.getAllByTestId('version-row')).toHaveLength(8)
  })
})
