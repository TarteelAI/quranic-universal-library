import { router } from '@inertiajs/react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { authorizePageProps } from '@/test/cli'
import { renderPage } from '@/test/inertia'
import { signedInAuth } from '@/test/shell'

import AuthorizePage from './AuthorizePage'

const shared = { auth: signedInAuth }
const url = '/cli/authorize'

describe('cli/AuthorizePage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('asks for consent, naming the client, the account and where the code goes', () => {
    renderPage(AuthorizePage, { props: authorizePageProps, shared, url })

    expect(screen.getByText('Authorize the QUL CLI')).toBeDefined()
    expect(screen.getByText('qul on laptop')).toBeDefined()
    expect(screen.getByText('reader@example.test')).toBeDefined()
    expect(screen.getByText('http://127.0.0.1:53682/callback')).toBeDefined()
  })

  it('says the code is shown on the page in manual mode', () => {
    renderPage(AuthorizePage, { props: { ...authorizePageProps, callback: null }, shared, url })

    expect(screen.getByText('Shown on this page for you to paste into your terminal')).toBeDefined()
  })

  it('posts the decision to the URL the request came on', () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {})
    renderPage(AuthorizePage, { props: authorizePageProps, shared, url })

    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(post.mock.calls.map(([action, data]) => [action, data])).toEqual([
      [authorizePageProps.action, { decision: 'allow' }],
      [authorizePageProps.action, { decision: 'deny' }],
    ])
  })

  it('shows why a request is refused, with nothing to authorize', () => {
    const problems = ['redirect_uri must be http://127.0.0.1:<port>/callback or http://localhost:<port>/callback']
    renderPage(AuthorizePage, { props: { ...authorizePageProps, callback: null, problems }, shared, url })

    expect(screen.getByText('This sign-in link cannot be used')).toBeDefined()
    expect(screen.getByText(problems[0])).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Authorize' })).toBeNull()
  })

  it('shows an allowed manual-mode code to copy', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const code = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6'
    renderPage(AuthorizePage, { props: { ...authorizePageProps, callback: null, code }, shared, url })

    expect(screen.getByText('Paste this code into your terminal')).toBeDefined()
    expect(screen.getByText(code)).toBeDefined()
    expect(screen.getByText(/for the next 5 minutes/)).toBeDefined()
    expect(screen.getByText(/Never share this code with anyone/)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Authorize' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }))
    expect(writeText).toHaveBeenCalledWith(code)
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeDefined()
  })
})
