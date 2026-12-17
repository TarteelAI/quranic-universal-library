// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import ResetPasswordPage from './ResetPasswordPage'

describe('auth/ResetPasswordPage on the server', () => {
  it('renders the form without browser globals', async () => {
    const { body } = await renderPageOnServer(ResetPasswordPage, {
      props: { resetPasswordToken: 'the-token', passwordMinLength: 12, passwordMaxLength: 128 },
      url: '/users/password/edit?reset_password_token=the-token',
    })

    expect(body).toContain('Choose a new password')
    expect(body).toContain('autoComplete="new-password"')
  })
})
