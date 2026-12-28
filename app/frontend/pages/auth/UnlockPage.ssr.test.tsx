// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import UnlockPage from './UnlockPage'

describe('auth/UnlockPage on the server', () => {
  it('renders the form and the error of a link without browser globals', async () => {
    const { body } = await renderPageOnServer(UnlockPage, {
      props: { errors: { unlock: ['Unlock token is invalid'] } },
      url: '/users/unlock/new',
    })

    expect(body).toContain('Unlock your account')
    expect(body).toContain('Unlock token is invalid')
  })
})
