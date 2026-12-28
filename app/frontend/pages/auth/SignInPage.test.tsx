import { router } from '@inertiajs/react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import SignInPage from './SignInPage'

describe('auth/SignInPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('posts the email, the password and the remember choice as user fields', () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {})
    renderPage(SignInPage, { props: { email: '' }, url: '/users/sign_in' })

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'reader@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-password' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Remember me on this device' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(post).toHaveBeenCalledTimes(1)
    const [url, data] = post.mock.calls[0]
    expect(url).toBe('/users/sign_in')
    expect(data).toEqual({ user: { email: 'reader@example.test', password: 'a-password', remember_me: '1' } })
  })

  it('shows the sign-in error above the form and clears the password', async () => {
    vi.spyOn(router, 'post').mockImplementation((_url, _data, options) => {
      options?.onError?.({ email: ['Invalid email or password.'] })
    })
    renderPage(SignInPage, { props: { email: 'reader@example.test' }, url: '/users/sign_in' })

    const password = screen.getByLabelText('Password')
    fireEvent.change(password, { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Invalid email or password.'))
    expect(password).toHaveProperty('value', '')
  })

  it('switches to sign-up and links the help pages', () => {
    renderPage(SignInPage, { props: { email: '' }, url: '/users/sign_in' })

    const switcher = within(screen.getByRole('navigation', { name: 'Account' }))
    expect(switcher.getByRole('link', { name: 'Sign in' }).getAttribute('aria-current')).toBe('page')
    expect(switcher.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/users/sign_up')
    expect(screen.getByRole('link', { name: 'Forgot your password?' }).getAttribute('href')).toBe('/users/password/new')
    expect(screen.getByRole('link', { name: 'Send it again' }).getAttribute('href')).toBe('/users/confirmation/new')
    expect(screen.getByRole('link', { name: 'Get unlock instructions' }).getAttribute('href')).toBe('/users/unlock/new')
  })
})
