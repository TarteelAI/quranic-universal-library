// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import ForgotPasswordPage from './ForgotPasswordPage'

describe('auth/ForgotPasswordPage on the server', () => {
  it('renders the form without browser globals', async () => {
    const { body } = await renderPageOnServer(ForgotPasswordPage, { props: {}, url: '/users/password/new' })

    expect(body).toContain('Forgot your password?')
    expect(body).toContain('Send the reset link')
  })
})
