import { router } from '@inertiajs/react'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import ResetPasswordPage from './ResetPasswordPage'

const props = { resetPasswordToken: 'the-token', passwordMinLength: 12, passwordMaxLength: 128 }

describe('auth/ResetPasswordPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends the new password with the token from the link', () => {
    const patch = vi.spyOn(router, 'patch').mockImplementation(() => {})
    renderPage(ResetPasswordPage, { props, url: '/users/password/edit?reset_password_token=the-token' })

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the new password' }))

    expect(patch).toHaveBeenCalledTimes(1)
    const [url, data] = patch.mock.calls[0]
    expect(url).toBe('/users/password')
    expect(data).toEqual({ user: { password: 'a-long-password', reset_password_token: 'the-token' } })
  })

  it('says when the link is no longer valid and links to a new one', async () => {
    vi.spyOn(router, 'patch').mockImplementation((_url, _data, options) => {
      options?.onError?.({ reset_password_token: ['Reset password token has expired, please request a new one'] })
    })
    renderPage(ResetPasswordPage, { props, url: '/users/password/edit?reset_password_token=the-token' })

    const password = screen.getByLabelText('New password')
    fireEvent.change(password, { target: { value: 'a-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the new password' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('has expired'))
    expect(screen.getByRole('link', { name: 'Ask for a new link' }).getAttribute('href')).toBe('/users/password/new')
    expect(password).toHaveProperty('value', '')
  })
})
