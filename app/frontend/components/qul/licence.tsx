import { CircleCheckIcon, CircleXIcon, ClockIcon, ExternalLinkIcon } from 'lucide-react'
import type * as React from 'react'

import { CopyButton } from '@/components/qul/copy-button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { CatalogAttribution, CatalogLicenceTerms, CatalogReference } from '@/types/serializers'

// Sanitized editor HTML (Catalog::ResourcePage::HTML_TAGS): lists, paragraphs, quotes and links.
const RICH =
  'text-pretty [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-s-2 [&_blockquote]:ps-4 [&_blockquote]:italic [&_li]:ms-5 [&_li+li]:mt-1 [&_ol]:list-decimal [&_p+p]:mt-3 [&_ul]:list-disc [&_*+ul]:mt-2 [&_*+ol]:mt-2'

const LABEL = 'text-xs font-medium tracking-wider text-muted-foreground uppercase'

const CONFIDENCE = {
  confirmed: {
    label: 'Confirmed',
    line: null,
    variant: 'success',
    tone: 'bg-success-subtle text-success',
    usage: 'What you can do',
  },
  published: {
    label: 'Published terms',
    line: 'These terms come from the source. QUL shares this resource under them. Check with the rights holder for the full terms and licence.',
    variant: 'info',
    tone: 'bg-info-subtle text-info',
    usage: "What the source's terms say",
  },
  unverified: {
    label: 'Unverified',
    line: 'This is our best reading of the licence, check with the rights holder for the full terms and licence.',
    variant: 'warning',
    tone: 'bg-warning-subtle text-warning',
    usage: 'What we understand the terms to be',
  },
} as const

function Rich({ html, className }: { html: string; className?: string }) {
  return <div className={cn(RICH, className)} dangerouslySetInnerHTML={{ __html: html }} />
}

function Section({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('flex flex-col gap-3 rounded-xl border bg-card p-5', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="font-medium">{title}</h3>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function ReferenceLink({ reference }: { reference: CatalogReference }) {
  if (!reference.href) return <span className="break-words">{reference.label}</span>
  const external = !reference.href.startsWith('mailto:')
  return (
    <a
      href={reference.href}
      className="break-all underline underline-offset-2"
      {...(external ? { target: '_blank', rel: 'noopener' } : {})}
    >
      {reference.label}
    </a>
  )
}

const USAGE = [
  { key: 'allowed', title: 'Allowed', Icon: CircleCheckIcon, tone: 'text-success' },
  { key: 'askFirst', title: 'Ask first', Icon: ClockIcon, tone: 'text-warning' },
  { key: 'prohibited', title: 'Not allowed', Icon: CircleXIcon, tone: 'text-error' },
] as const

// How to credit: a short credit line and the licence tab that holds the full terms, copied
// together, then the full credits and special thanks, which are too long to ask anyone to copy.
function HowToCredit({
  attribution,
  description,
  credits = [],
  specialThanks = [],
}: {
  attribution: CatalogAttribution
  description: string
  credits?: string[]
  specialThanks?: string[]
}) {
  const text = [attribution.line, attribution.qul].filter(Boolean).join('\n')
  return (
    <Section
      title="How to credit"
      description={description}
      action={<CopyButton text={() => text} label="Copy attribution" />}
    >
      <p className="rounded-lg border bg-muted/50 px-4 py-3 font-mono text-[13px] leading-relaxed break-words">
        {attribution.line && (
          <>
            {attribution.line}
            <br />
          </>
        )}
        <span className="text-muted-foreground">{attribution.qul}</span>
      </p>
      {credits.length > 0 && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <span className={LABEL}>Credits</span>
          {credits.map((html, index) => (
            <Rich key={`credit-${index}`} html={html} className="text-sm" />
          ))}
        </div>
      )}
      {specialThanks.length > 0 && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <span className={LABEL}>Special thanks</span>
          {specialThanks.map((html, index) => (
            <Rich key={`thanks-${index}`} html={html} className="text-sm" />
          ))}
        </div>
      )}
    </Section>
  )
}

type Fact = { label: string; value: React.ReactNode; note?: string }

function Ownership({ facts }: { facts: Fact[] }) {
  if (facts.length === 0) return null
  return (
    <section aria-label="Ownership" className="rounded-xl border bg-card p-5">
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {facts.map((fact) => (
          <div key={fact.label} className="flex min-w-0 flex-col gap-1">
            <dt className={LABEL}>{fact.label}</dt>
            <dd className="text-sm">{fact.value}</dd>
            {fact.note && <dd className="text-xs text-muted-foreground">{fact.note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

export type LicenceTabProps = {
  licence: CatalogLicenceTerms | null
  attribution: CatalogAttribution
  source: CatalogReference | null
  // Sanitized HTML: why the resource cannot be downloaded. Shown only without a licence; with one,
  // the tab shows the licence alone and the download panel says the resource is view-only.
  restriction: string | null
  issueUrl: string
}

// The notice at the foot of every Licence tab: QUL collects these resources, their owners keep
// the rights, and a rights holder can correct the licence through the issue form.
function LicenceNotice({ issueUrl }: { issueUrl: string }) {
  return (
    <footer className="flex flex-col gap-2 border-t pt-5 text-xs text-muted-foreground">
      <p>
        QUL collects, digitises, and makes Quranic resources accessible to the community. Many of these resources have
        been collected from publicly available sources over the years.
      </p>
      <p>
        All rights remain with their respective owners. Unless explicitly stated otherwise, QUL does not own these
        resources or grant any rights to them.
      </p>
      <p>
        We make every effort to provide accurate licensing information based on details obtained from original sources,
        publishers, and rights holders. However, this information is provided for reference only and may be incomplete,
        outdated, or inaccurate. It does not constitute legal advice.
      </p>
      <p>
        <strong className="font-medium text-foreground">
          Availability on QUL does not imply permission to redistribute, modify, or use a resource commercially.
        </strong>{' '}
        You are responsible for verifying the applicable terms with the rights holder before using a resource.
      </p>
      <p>
        If you are a rights holder or have additional information about a resource&apos;s licence, please{' '}
        <a href={issueUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          contact us
        </a>{' '}
        so we can update our records or remove the resource as appropriate.
      </p>
    </footer>
  )
}

// The Licence tab of a resource detail page: the full terms of its licence, how to credit it and
// who owns it. Every part is left out when the licence has nothing for it. Without a licence it
// says so, and gives the download restriction, the credit line and the source.
export function LicenceTab({ licence, attribution, source, restriction, issueUrl }: LicenceTabProps) {
  const restrictionNote = restriction && (
    <div
      className="rounded-lg bg-warning-subtle p-4 text-sm text-warning [&_a]:underline [&_h5]:font-medium"
      dangerouslySetInnerHTML={{ __html: restriction }}
    />
  )
  const ownership: Fact[] = [
    ...(licence?.copyrightHolders
      ? [{ label: 'Copyright holder', value: <Rich html={licence.copyrightHolders} /> }]
      : []),
    ...(licence?.contact
      ? [
          {
            label: 'Contact',
            value: <ReferenceLink reference={licence.contact} />,
            note: licence.askFirst ? 'For anything under Ask first.' : undefined,
          },
        ]
      : []),
    ...(source ? [{ label: 'Source', value: <ReferenceLink reference={source} /> }] : []),
  ]

  if (!licence) {
    return (
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className={LABEL}>Licence</span>
            <Badge variant="warning">Not yet confirmed</Badge>
          </div>
          <h2 className="text-xl font-medium">Licence not yet confirmed</h2>
          <p className="max-w-prose text-muted-foreground">
            We have not confirmed the licence of this resource yet. Until we do, treat it as all rights reserved and
            check its terms with the publisher before you use it.
          </p>
        </section>
        {restrictionNote}
        <HowToCredit attribution={attribution} description="Name the resource and link to this page." />
        <Ownership facts={ownership} />
        <Section
          title="Know the licence?"
          description="Send us the publisher's terms and we will add them to this page."
          action={
            <a href={issueUrl} target="_blank" rel="noopener" className="text-sm underline underline-offset-2">
              Tell us the licence
            </a>
          }
        >
          {null}
        </Section>
        <LicenceNotice issueUrl={issueUrl} />
      </div>
    )
  }

  const usage = USAGE.filter((item) => licence[item.key])
  const confidence = CONFIDENCE[licence.confidence]

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={LABEL}>Licence</span>
          {licence.shortName && <Badge variant="secondary">{licence.shortName}</Badge>}
          <Badge variant={confidence.variant}>{confidence.label}</Badge>
        </div>
        <h2 className="text-xl font-medium text-balance">{licence.title}</h2>
        {confidence.line && (
          <p className={cn('max-w-prose rounded-lg px-3 py-2 text-sm', confidence.tone)}>{confidence.line}</p>
        )}
        {licence.summary && <p className="max-w-prose text-pretty">{licence.summary}</p>}
        {licence.url && (
          <a
            href={licence.url}
            target="_blank"
            rel="noopener"
            className="inline-flex w-fit items-center gap-1.5 text-sm underline underline-offset-2"
          >
            Read the full licence
            <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </section>

      {usage.length > 0 && (
        <section aria-labelledby="licence-usage" className="flex flex-col gap-3">
          <h3 id="licence-usage" className="font-medium">
            {confidence.usage}
          </h3>
          <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
            {usage.map(({ key, title, Icon, tone }) => (
              <div key={key} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                <h4 className={cn('flex items-center gap-2 text-sm font-medium', tone)}>
                  <Icon className="size-4.5" aria-hidden="true" />
                  {title}
                </h4>
                <Rich html={licence[key] ?? ''} className="text-sm" />
                {key === 'askFirst' && licence.contact && (
                  <p className="mt-auto text-xs text-muted-foreground">
                    Ask: <ReferenceLink reference={licence.contact} />
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {licence.notes && (
        <Section title="About this resource">
          <Rich html={licence.notes} className="text-sm" />
        </Section>
      )}

      <HowToCredit
        attribution={attribution}
        description="Put this wherever you use or redistribute the resource."
        credits={licence.credits}
        specialThanks={licence.specialThanks}
      />

      {licence.terms && (
        <Section title="Terms and conditions">
          <Rich html={licence.terms} className="text-sm leading-relaxed" />
        </Section>
      )}

      <Ownership facts={ownership} />
      <LicenceNotice issueUrl={issueUrl} />
    </div>
  )
}
