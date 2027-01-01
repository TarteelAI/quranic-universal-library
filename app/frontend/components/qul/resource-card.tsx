import { ChevronRightIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { cardCategory } from '@/components/previews/card-preview'
import { cn } from '@/lib/utils'
import type { CatalogCategory } from '@/types/serializers'

import { BundleToggle } from './bundle'
import { ResourceIcon } from './icons'
import { NavAnchor } from './nav'

export interface ResourceCardProps {
  title: string
  /** The resource's detail page */
  href: string
  /** Whether a new page serves the detail page (the `catalog` group is on), so the card opens it with an in-app visit */
  inertia?: boolean
  /** The category of the resource's type, which picks the type icon */
  category: CatalogCategory['key']
  /** Short facts under the title, e.g. ["Translation", "Urdu", "Ayah by Ayah"] */
  facts?: string[]
  /** The type icon before the facts, where cards of several types are side by side */
  typeIcon?: boolean
  /** The one-line summary */
  summary?: string | null
  /** The versions of a card that holds several (VersionCard's pills) */
  versions?: ReactNode
  /** Status badges, and what sets this version apart, over the preview */
  status?: ReactNode
  /** Format labels, e.g. ["JSON", "SQLite"], where the formats tell the cards apart (the guided setup, the kits) */
  formats?: string[]
  /** A preview fitted to the type (CardPreview) */
  preview?: ReactNode
  /** Legacy and superseded resources: the preview is dimmed */
  muted?: boolean
  /** The resource's id: the card gets the bundle's add and remove toggle */
  bundleId?: number
  /** What the toggle says it adds, where the title does not name the resource itself (a card of several versions) */
  bundleName?: string
  /**
   * `compact` is a list row: the type icon, the title, the status and facts, and the formats; no preview or summary.
   * `media` is a small card whose preview is the point (fonts and layouts): the preview, then the title.
   */
  density?: 'default' | 'compact' | 'media'
  className?: string
}

// The browse unit for a downloadable resource. The title and its facts are on top, then the versions
// and what sets the one shown apart, then the preview at the foot, so the previews of a row of
// cards line up. Parts with no data take no space. The whole card is the link (the title link
// stretches over it); the bundle toggle, the versions and the preview's controls sit above it.
export function ResourceCard({
  title,
  href,
  inertia = true,
  category,
  facts = [],
  typeIcon = false,
  summary,
  versions,
  status,
  formats = [],
  preview,
  muted = false,
  bundleId,
  bundleName = title,
  density = 'default',
  className,
}: ResourceCardProps) {
  const toggle = bundleId !== undefined && <BundleToggle id={bundleId} name={bundleName} />
  const titleLink = (
    <NavAnchor
      link={{ href, inertia }}
      className="outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:underline"
    >
      {title}
    </NavAnchor>
  )
  const formatLine = formats.length > 0 && (
    <span className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">{formats.join(' · ')}</span>
  )
  // A preview wider than the card (a long line in a font) is cut at the card's edge.
  const well = preview && (
    <div className={cn('overflow-hidden', muted && 'opacity-70 grayscale-50')}>
      <cardCategory.Provider value={category}>{preview}</cardCategory.Provider>
    </div>
  )

  if (density === 'compact')
    return (
      <article
        className={cn(
          'group relative flex min-w-0 items-center gap-4 rounded-xl bg-card px-4 py-3 shadow-xs transition-shadow hover:shadow-md',
          className,
        )}
        data-testid="resource-card"
      >
        <ResourceIcon category={category} size="md" className={cn(muted && 'grayscale')} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] leading-snug font-medium">{titleLink}</h3>
          {(status || facts.length > 0) && (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {status}
              {facts.length > 0 && <span className="truncate">{facts.join(' · ')}</span>}
            </div>
          )}
        </div>
        {formatLine && <span className="hidden sm:inline">{formatLine}</span>}
        {toggle}
      </article>
    )

  if (density === 'media')
    return (
      <article
        className={cn(
          'group relative flex min-w-0 flex-col rounded-xl bg-card p-1.5 shadow-xs transition-shadow hover:shadow-md',
          className,
        )}
        data-testid="resource-card"
      >
        {well}
        <div className="flex flex-1 items-start gap-2 px-2 pt-2.5 pb-1.5">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm leading-snug font-medium text-pretty">{titleLink}</h3>
            {facts.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{facts.join(' · ')}</p>}
            {status && <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">{status}</div>}
          </div>
          {toggle}
        </div>
      </article>
    )

  return (
    <article
      className={cn(
        'group relative flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 shadow-xs transition-shadow hover:shadow-md has-[[data-playing=true]]:ring-2 has-[[data-playing=true]]:ring-brand sm:p-5',
        className,
      )}
      data-testid="resource-card"
    >
      <div className="flex items-start gap-3">
        {!preview && <ResourceIcon category={category} size="md" />}
        <div className="min-w-0 flex-1">
          <h3 className="text-base leading-snug font-medium tracking-tight">
            {titleLink}
            <ChevronRightIcon
              aria-hidden="true"
              className="ms-1 inline size-3.5 align-[-0.125em] text-muted-foreground transition-transform group-hover:translate-x-0.5"
            />
          </h3>
          {facts.length > 0 && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              {typeIcon && preview && <ResourceIcon category={category} variant="plain" className="[&_svg]:size-3.5" />}
              {facts.join(' · ')}
            </p>
          )}
        </div>
        {toggle}
      </div>
      {versions}
      {summary && <p className="line-clamp-2 text-sm text-muted-foreground">{summary}</p>}
      {(status || formatLine || well) && (
        <div className="mt-auto flex flex-col gap-3">
          {(status || formatLine) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {status}
              {formatLine}
            </div>
          )}
          {well}
        </div>
      )}
    </article>
  )
}
