import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AgentPrompt } from './agent-prompt'

describe('AgentPrompt', () => {
  afterEach(() => vi.restoreAllMocks())

  it('copies the agent prompt with the current origin and the optional qul command', () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const { rerender } = render(
      <AgentPrompt task="add Tafsir Ibn Kathir to this project." command="qul add tafsir-ibn-kathir" />,
    )

    const region = screen.getByRole('region', { name: 'Use with an AI agent' })
    expect(within(region).getByRole('link', { name: '/skill/SKILL.md' }).getAttribute('href')).toBe('/skill/SKILL.md')
    expect(within(region).getByRole('link', { name: 'Get the QUL CLI' }).getAttribute('href')).toBe(
      '/docs/api#the-qul-cli',
    )

    fireEvent.click(within(region).getByRole('button', { name: 'Copy agent prompt' }))
    expect(writeText).toHaveBeenCalledWith(
      `Read ${window.location.origin}/skill/SKILL.md and follow it to add Tafsir Ibn Kathir to this project.`,
    )
    fireEvent.click(within(region).getByRole('button', { name: 'Copy qul command' }))
    expect(writeText).toHaveBeenLastCalledWith('qul add tafsir-ibn-kathir')

    rerender(<AgentPrompt task="choose the QUL data this project needs and add it." />)
    expect(within(region).queryByRole('button', { name: 'Copy qul command' })).toBeNull()
  })
})
