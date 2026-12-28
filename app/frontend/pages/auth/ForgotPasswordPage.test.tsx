import { router } from '@inertiajs/react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import ForgotPasswordPage from './ForgotPasswordPage'

describe('auth/ForgotPasswordPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('posts the email as a user field', () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {})
    renderPage(ForgotPasswordPage, { props: {}, url: '/users/password/new' })

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'reader@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send the reset link' }))

    expect(post).toHaveBeenCalledTimes(1)
    const [url, data] = post.mock.calls[0]
    expect(url).toBe('/users/password')
    expect(data).toEqual({ user: { email: 'reader@example.test' } })
  })

  it('links back to sign-in and to the other help pages, not to itself', () => {
    renderPage(ForgotPasswordPage, { props: {}, url: '/users/password/new' })

    const signIn = screen.getByText('Remember your password?').querySelector('a')
    expect(signIn?.getAttribute('href')).toBe('/users/sign_in')
    expect(screen.queryByRole('link', { name: 'Reset it' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Send it again' }).getAttribute('href')).toBe('/users/confirmation/new')
  })
})
