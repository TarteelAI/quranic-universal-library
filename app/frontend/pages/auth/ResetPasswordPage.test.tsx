import { router } from '@inertiajs/react'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import ResetPasswordPage from './ResetPasswordPage'

const props = { passwordMinLength: 12, passwordMaxLength: 128 }

describe('auth/ResetPasswordPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends only the new password: the token stays in the session', () => {
    const patch = vi.spyOn(router, 'patch').mockImplementation(() => {})
    renderPage(ResetPasswordPage, { props, url: '/users/password/edit' })

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the new password' }))

    expect(patch).toHaveBeenCalledTimes(1)
    const [url, data] = patch.mock.calls[0]
    expect(url).toBe('/users/password')
    expect(data).toEqual({ user: { password: 'a-long-password' } })
  })

  it('says when the link is no longer valid and links to a new one', async () => {
    vi.spyOn(router, 'patch').mockImplementation((_url, _data, options) => {
      options?.onError?.({ reset_password_token: ['Reset password token has expired, please request a new one'] })
    })
    renderPage(ResetPasswordPage, { props, url: '/users/password/edit' })

    const password = screen.getByLabelText('New password')
    fireEvent.change(password, { target: { value: 'a-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the new password' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('has expired'))
    expect(screen.getByRole('link', { name: 'Ask for a new link' }).getAttribute('href')).toBe('/users/password/new')
    expect(password).toHaveProperty('value', '')
  })

  it('shows the errors of a submit made without Inertia, which are only in the page props', () => {
    renderPage(ResetPasswordPage, {
      props: {
        ...props,
        errors: { password: ['Password is too short'], reset_password_token: ['Reset password token is invalid'] },
      },
      url: '/users/password/edit',
    })

    expect(screen.getByLabelText('New password').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Password is too short')).toBeTruthy()
    expect(
      screen
        .getAllByRole('alert')
        .map((alert) => alert.textContent)
        .join(' '),
    ).toContain('token is invalid')
  })
})
