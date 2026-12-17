// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import ResendConfirmationPage from './ResendConfirmationPage'

describe('auth/ResendConfirmationPage on the server', () => {
  it('renders the form and the error of a link without browser globals', async () => {
    const { body } = await renderPageOnServer(ResendConfirmationPage, {
      props: { errors: { confirmation: ['Confirmation token is invalid'] } },
      url: '/users/confirmation/new',
    })

    expect(body).toContain('Resend the confirmation email')
    expect(body).toContain('Confirmation token is invalid')
  })
})
