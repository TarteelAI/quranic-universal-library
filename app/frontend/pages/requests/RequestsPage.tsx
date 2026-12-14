import { Link, router, usePage } from '@inertiajs/react'
import { ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon } from 'lucide-react'
import * as React from 'react'
import { toast } from 'sonner'

import { Container, SiteShell } from '@/components/layout'
import { EmptyState } from '@/components/qul/catalog'
import { PageHeader } from '@/components/qul/page-header'
import { RequestButton, RequestStatusBadge } from '@/components/qul/request-dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { newUserSession, requestsPage, resourceRequestVote, requestsRequests } from '@/routes'
import type { RequestsListItem, RequestsRequestsIndex } from '@/types/serializers'

type Sort = RequestsRequestsIndex['sort']

const SORTS: { key: Sort; label: string }[] = [
  { key: 'votes', label: 'Most votes' },
  { key: 'date', label: 'Newest' },
]

// The list URL: votes and page 1 are the defaults, so they stay out of it.
const listUrl = (sort: Sort, page = 1) => {
  const query = { ...(sort === 'date' ? { sort } : {}), ...(page > 1 ? { page } : {}) }
  return requestsPage(Object.keys(query).length ? { query } : undefined).url
}

// Shows the vote and its count at once, before the server answers. Inertia puts the list back
// as it was when the visit fails.
const toggleVote = (id: number, voted: boolean) => (props: RequestsRequestsIndex) => ({
  requests: props.requests.map((item) =>
    item.id === id ? { ...item, voted, votes: item.votes + (voted ? 1 : -1) } : item,
  ),
})

type ListPage = { props: Record<string, unknown> }

// Whether the server's answer has the user's vote on the request; undefined when it is not listed.
function votedIn(page: ListPage, id: number) {
  return (page.props.requests as RequestsListItem[] | undefined)?.find((item) => item.id === id)?.voted
}

/**
 * Votes for a request or takes the vote back as an optimistic update: the button and the count
 * change at once, and the server's answer (only the list) replaces them. When the visit fails,
 * Inertia restores the list, a toast says so and the list is reloaded, in case the vote was stored
 * after all. One visit per button is in flight at a time, so a double-click cannot send a vote and
 * its undo racing each other: a click meanwhile shows at once and is sent when the visit ends, if
 * it still differs from the server's answer. A request awaiting review, which only its sender sees,
 * takes no votes. A signed-out visitor gets a link to sign-in that comes back to this page.
 */
function VoteButton({ request }: { request: RequestsListItem }) {
  const { url, props } = usePage()
  const sending = React.useRef(false)
  // The vote wanted after the visit in flight, shown until it is sent; null when there is none.
  const [queued, setQueued] = React.useState<boolean | null>(null)
  const queuedRef = React.useRef<boolean | null>(null)
  const queue = (vote: boolean | null) => {
    queuedRef.current = vote
    setQueued(vote)
  }
  const voted = queued ?? request.voted
  let votes = request.votes
  if (voted !== request.voted) votes += voted ? 1 : -1
  const label = `${votes} ${votes === 1 ? 'vote' : 'votes'}`
  const className =
    'flex w-14 shrink-0 flex-col items-center gap-0.5 rounded-lg border bg-card py-2 text-sm font-medium tabular-nums transition-colors hover:border-foreground/30 disabled:opacity-50'

  if (!props.auth.user)
    return (
      <a
        href={newUserSession({ query: { user_return_to: url } }).url}
        aria-label={`Sign in to vote for ${request.title} (${label})`}
        className={className}
      >
        <ChevronUpIcon className="size-4" aria-hidden="true" />
        {votes}
      </a>
    )

  if (!request.reviewed)
    return (
      <button
        type="button"
        disabled
        aria-label={`Voting opens once ${request.title} is reviewed`}
        className={className}
      >
        <ChevronUpIcon className="size-4" aria-hidden="true" />
        {votes}
      </button>
    )

  const send = (vote: boolean) => {
    sending.current = true
    let failed = false
    let answer: boolean | undefined
    const fail = () => {
      failed = true
      toast.error('Your vote did not go through. Try again.', { id: 'request-vote' })
      return false // no error page
    }
    const options = {
      only: ['requests'],
      preserveScroll: true,
      onSuccess: (page: ListPage) => {
        answer = votedIn(page, request.id)
      },
      onHttpException: fail,
      onNetworkError: fail,
      onFinish: () => {
        sending.current = false
        const next = queuedRef.current
        queue(null)
        // After a failure the list is reloaded, in case the vote was stored after all; a click made
        // meanwhile is then sent if it still differs from the server.
        const sendQueued = (voted: boolean | undefined) => {
          if (next !== null && voted !== undefined && next !== voted) send(next)
        }
        if (failed)
          router.reload({
            only: ['requests'],
            onSuccess: (page: ListPage) => sendQueued(votedIn(page, request.id)),
            onHttpException: () => false,
            onNetworkError: () => false,
          })
        else sendQueued(answer)
      },
    }
    const optimistic = router.optimistic(toggleVote(request.id, vote))
    if (vote) optimistic.post(resourceRequestVote(request.id).url, {}, options)
    else optimistic.delete(requestsRequests.unvote(request.id).url, options)
  }

  const toggle = () => {
    if (sending.current) queue(!voted)
    else send(!request.voted)
  }

  return (
    <button
      type="button"
      aria-pressed={voted}
      aria-label={`Vote for ${request.title} (${label})`}
      onClick={toggle}
      className={cn(className, voted && 'border-primary bg-primary text-primary-foreground hover:border-primary')}
    >
      <ChevronUpIcon className="size-4" aria-hidden="true" />
      {votes}
    </button>
  )
}

// /requests: the visible resource requests, and the signed-in user's own awaiting review, with their status and votes, by votes or newest first,
// 20 to a page. Composed from existing components; it has no prototype design.
export default function RequestsPage({ requests, sort, page, pages, total }: RequestsRequestsIndex) {
  const { nav } = usePage().props

  return (
    <SiteShell>
      <Container className="max-w-4xl pt-12 pb-16">
        <PageHeader
          title="Resource requests"
          count={total}
          description="Resources people have asked QUL to add. Vote for the ones you need: requests with more votes get picked up first."
          actions={<RequestButton link={nav.request} variant="default" />}
        />

        <nav aria-label="Sort" className="mt-8 flex items-center gap-1.5 text-sm">
          {SORTS.map((option) => (
            <Link
              key={option.key}
              href={listUrl(option.key)}
              aria-current={option.key === sort ? 'true' : undefined}
              className={cn(
                'inline-flex h-8 items-center rounded-full border bg-card px-3 transition-colors hover:border-foreground/30',
                option.key === sort && 'border-primary bg-primary text-primary-foreground hover:border-primary',
              )}
            >
              {option.label}
            </Link>
          ))}
        </nav>

        {requests.length > 0 ? (
          <ol aria-label="Requests" className="mt-6 divide-y border-y">
            {requests.map((request) => (
              <li key={request.id} className="flex gap-4 py-5">
                <VoteButton request={request} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-lg font-medium tracking-tight break-words">{request.title}</h2>
                    <RequestStatusBadge
                      status={request.status}
                      label={request.statusLabel}
                      reviewed={request.reviewed}
                    />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {[request.type, request.language, request.date].filter(Boolean).join(' · ')}
                  </p>
                  <p className="break-words whitespace-pre-line">{request.description}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState
            className="mt-6"
            icon="request"
            title="No requests yet"
            description="Ask for a resource QUL does not have, and others can vote for it."
          />
        )}

        {pages > 1 && (
          <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3 text-sm">
            {page > 1 ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={listUrl(sort, page - 1)} rel="prev">
                  <ChevronLeftIcon /> Previous
                </Link>
              </Button>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground tabular-nums">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={listUrl(sort, page + 1)} rel="next">
                  Next <ChevronRightIcon />
                </Link>
              </Button>
            ) : (
              <span />
            )}
          </nav>
        )}
      </Container>
    </SiteShell>
  )
}
