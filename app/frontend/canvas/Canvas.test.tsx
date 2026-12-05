import { act, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Canvas } from './Canvas'

const renders = vi.hoisted(() => ({ count: 0 }))

vi.mock('./groups', () => ({
  groups: [
    {
      id: 'sample',
      title: 'Sample',
      columns: 1,
      slotWidth: 100,
      components: [],
      examples: [
        {
          id: 'one',
          label: 'one',
          render: () => {
            renders.count += 1
            return createElement('span', null, 'Sample')
          },
        },
      ],
    },
  ],
}))

describe('Canvas', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('zooms without rendering the examples again', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    render(<Canvas />)
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
    const before = renders.count
    const viewport = screen.getByRole('region', { name: /Component canvas/ })

    for (let i = 0; i < 3; i++) {
      fireEvent.wheel(viewport, { deltaY: -40, ctrlKey: true, clientX: 10, clientY: 10 })
      await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
    }

    expect(screen.getByLabelText('Zoom').textContent).not.toBe('100%')
    expect(renders.count).toBe(before)
  })
})
