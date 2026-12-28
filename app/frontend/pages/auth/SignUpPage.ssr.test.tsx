// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import SignUpPage from './SignUpPage'

describe('auth/SignUpPage on the server', () => {
  it('renders the form without browser globals', async () => {
    const { body } = await renderPageOnServer(SignUpPage, {
      props: { passwordMinLength: 12, passwordMaxLength: 128 },
      url: '/users/sign_up',
    })

    expect(body).toContain('Create your account')
    expect(body).toContain('autoComplete="new-password"')
    expect(body).toContain('At least 12 characters.')
  })
})
