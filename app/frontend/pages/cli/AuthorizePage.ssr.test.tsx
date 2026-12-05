// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { authorizePageProps } from '@/test/cli'
import { renderPageOnServer } from '@/test/inertia'
import { signedInAuth } from '@/test/shell'

import AuthorizePage from './AuthorizePage'

describe('cli/AuthorizePage on the server', () => {
  const options = { shared: { auth: signedInAuth }, url: '/cli/authorize' }

  it('renders the consent without browser globals', async () => {
    const { body } = await renderPageOnServer(AuthorizePage, { props: authorizePageProps, ...options })

    expect(body).toContain('Authorize the QUL CLI')
    expect(body).toContain('reader@example.test')
    expect(body).toContain('http://127.0.0.1:53682/callback')
  })

  it('renders an issued code and a refused request without browser globals', async () => {
    const issued = await renderPageOnServer(AuthorizePage, {
      props: { ...authorizePageProps, callback: null, code: 'spec-code' },
      ...options,
    })
    expect(issued.body).toContain('spec-code')

    const refused = await renderPageOnServer(AuthorizePage, {
      props: { ...authorizePageProps, problems: ['code_challenge_method must be S256'] },
      ...options,
    })
    expect(refused.body).toContain('code_challenge_method must be S256')
  })
})
