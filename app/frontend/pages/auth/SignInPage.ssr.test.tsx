// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import SignInPage from './SignInPage'

describe('auth/SignInPage on the server', () => {
  it('renders the form with the email it starts with without browser globals', async () => {
    const { body } = await renderPageOnServer(SignInPage, {
      props: { email: 'reader@example.test' },
      url: '/users/sign_in',
    })

    expect(body).toContain('Welcome back')
    expect(body).toContain('value="reader@example.test"')
    expect(body).toContain('autoComplete="current-password"')
  })
})
