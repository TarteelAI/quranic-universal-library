import type { HttpClient, HttpResponse } from '@inertiajs/core'
import { http } from '@inertiajs/react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'
import { requestsPageProps } from '@/test/requests'
import { requestsNav, signedInAuth } from '@/test/shell'

import RequestsPage from './RequestsPage'

// The vote button through Inertia's real router, with a fake HTTP client that holds each request
// until the test answers it. In a file of its own: the router keeps the first page it is given for
// the whole file: each test but the last leaves Hausa translation as the props have it (1 vote, not
// voted).

type Sent = { method: string; path: string; answer: (response: HttpResponse) => void }

const original = http.getClient()
afterEach(() => {
  http.setClient(original)
  vi.restoreAllMocks()
})

function fakeServer() {
  const sent: Sent[] = []
  http.setClient({
    request: (config: { url: string; method: string }) =>
      new Promise<HttpResponse>((answer) =>
        sent.push({ method: config.method, path: new URL(config.url, 'http://localhost').pathname, answer }),
      ),
  } as unknown as HttpClient)
  return sent
}

// The list as the server returns it, with Hausa translation (id 3) at the given votes.
const listPage = (votes: number, voted: boolean): HttpResponse => ({
  status: 200,
  headers: { 'x-inertia': 'true', 'content-type': 'application/json' },
  data: JSON.stringify({
    component: 'PageUnderTest',
    props: { requests: requestsPageProps.requests.map((item) => (item.id === 3 ? { ...item, votes, voted } : item)) },
    url: '/requests',
    version: null,
    flash: {},
  }),
})

const hausa = (votes: number) => `Vote for Hausa translation (${votes} ${votes === 1 ? 'vote' : 'votes'})`

it('sends a click made while a vote is in flight after it, one visit at a time', async () => {
  const sent = fakeServer()
  renderPage(RequestsPage, {
    props: requestsPageProps,
    shared: { nav: requestsNav, auth: signedInAuth },
    url: '/requests',
  })

  // A double-click: the vote, then its undo, both shown at once; only the vote is sent.
  fireEvent.click(screen.getByRole('button', { name: hausa(1) }))
  fireEvent.click(await screen.findByRole('button', { name: hausa(2) }))
  expect(screen.getByRole('button', { name: hausa(1) }).getAttribute('aria-pressed')).toBe('false')
  await waitFor(() => expect(sent).toHaveLength(1))

  // The undo goes once the vote is answered, and its answer is what stays.
  await act(async () => sent[0].answer(listPage(2, true)))
  await waitFor(() => expect(sent.map(({ method, path }) => [method, path])[1]).toEqual(['delete', '/requests/3/vote']))
  expect(screen.getByRole('button', { name: hausa(1) }).getAttribute('aria-pressed')).toBe('false')
  await act(async () => sent[1].answer(listPage(1, false)))
  await waitFor(() => expect(screen.getByRole('button', { name: hausa(1) }).getAttribute('aria-pressed')).toBe('false'))
  expect(sent).toHaveLength(2)
})

it('after a failed vote, sends a click made meanwhile when the reloaded list differs from it', async () => {
  vi.spyOn(toast, 'error').mockImplementation(() => 'request-vote')
  const sent = fakeServer()
  renderPage(RequestsPage, {
    props: requestsPageProps,
    shared: { nav: requestsNav, auth: signedInAuth },
    url: '/requests',
  })

  fireEvent.click(screen.getByRole('button', { name: hausa(1) }))
  fireEvent.click(await screen.findByRole('button', { name: hausa(2) }))
  await waitFor(() => expect(sent).toHaveLength(1))

  // The vote fails, but the reload shows it was stored: the undo clicked meanwhile is sent.
  await act(async () => sent[0].answer({ status: 500, data: 'Server error', headers: {} }))
  await waitFor(() => expect(sent).toHaveLength(2))
  await act(async () => sent[1].answer(listPage(2, true)))
  await waitFor(() => expect(sent.map(({ method }) => method)).toEqual(['post', 'get', 'delete']))
  await act(async () => sent[2].answer(listPage(1, false)))
  await waitFor(() => expect(screen.getByRole('button', { name: hausa(1) }).getAttribute('aria-pressed')).toBe('false'))
})

it('shows a vote at once, puts it back with a toast when it fails, and keeps the server answer', async () => {
  const error = vi.spyOn(toast, 'error').mockImplementation(() => 'request-vote')
  const sent = fakeServer()
  renderPage(RequestsPage, {
    props: requestsPageProps,
    shared: { nav: requestsNav, auth: signedInAuth },
    url: '/requests',
  })

  // The vote shows before the server answers.
  fireEvent.click(screen.getByRole('button', { name: hausa(1) }))
  const pressed = await screen.findByRole('button', { name: hausa(2) })
  expect(pressed.getAttribute('aria-pressed')).toBe('true')
  await waitFor(() => expect(sent.map(({ method, path }) => [method, path])).toEqual([['post', '/requests/3/vote']]))

  // A failure puts the vote back, says so without an error page, and reloads the list.
  await act(async () => sent[0].answer({ status: 500, data: 'Server error', headers: {} }))
  await waitFor(() => expect(screen.getByRole('button', { name: hausa(1) }).getAttribute('aria-pressed')).toBe('false'))
  expect(error).toHaveBeenCalledWith('Your vote did not go through. Try again.', { id: 'request-vote' })
  await waitFor(() => expect(sent.map(({ method }) => method)).toEqual(['post', 'get']))
  await act(async () => sent[1].answer(listPage(1, false)))

  // Voting again works, and the server's count (someone else voted meanwhile) wins.
  fireEvent.click(screen.getByRole('button', { name: hausa(1) }))
  expect(await screen.findByRole('button', { name: hausa(2) })).toBeDefined()
  await waitFor(() => expect(sent).toHaveLength(3))
  await act(async () => sent[2].answer(listPage(3, true)))
  await waitFor(() => expect(screen.getByRole('button', { name: hausa(3) }).getAttribute('aria-pressed')).toBe('true'))
})
