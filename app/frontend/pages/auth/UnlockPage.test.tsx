import { router } from '@inertiajs/react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import UnlockPage from './UnlockPage'

describe('auth/UnlockPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('posts the email as a user field', () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {})
    renderPage(UnlockPage, { props: {}, url: '/users/unlock/new' })

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'reader@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send the unlock link' }))

    expect(post).toHaveBeenCalledTimes(1)
    const [url, data] = post.mock.calls[0]
    expect(url).toBe('/users/unlock')
    expect(data).toEqual({ user: { email: 'reader@example.test' } })
  })

  it('says why an unlock link unlocked nothing', () => {
    renderPage(UnlockPage, {
      props: { errors: { unlock: ['Unlock token is invalid'] } },
      url: '/users/unlock/new',
    })

    expect(screen.getByRole('alert').textContent).toBe('Unlock token is invalid')
    expect(screen.queryByRole('link', { name: 'Get unlock instructions' })).toBeNull()
  })
})
