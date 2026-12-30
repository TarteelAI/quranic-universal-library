import { router } from '@inertiajs/react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import ResendConfirmationPage from './ResendConfirmationPage'

describe('auth/ResendConfirmationPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('posts the email as a user field', () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {})
    renderPage(ResendConfirmationPage, { props: {}, url: '/users/confirmation/new' })

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'reader@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send the link again' }))

    expect(post).toHaveBeenCalledTimes(1)
    const [url, data] = post.mock.calls[0]
    expect(url).toBe('/users/confirmation')
    expect(data).toEqual({ user: { email: 'reader@example.test' } })
  })

  it('says why a confirmation link confirmed nothing', () => {
    renderPage(ResendConfirmationPage, {
      props: { errors: { confirmation: ['Confirmation token is invalid'] } },
      url: '/users/confirmation/new',
    })

    expect(screen.getByRole('alert').textContent).toBe('Confirmation token is invalid')
    expect(screen.queryByRole('link', { name: 'Send it again' })).toBeNull()
  })
})
