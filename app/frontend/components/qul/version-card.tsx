import { ArrowRightIcon } from 'lucide-react'
import * as React from 'react'

import { CardPreview, cardPreviewUrl } from '@/components/previews/card-preview'
import { cn } from '@/lib/utils'
import { catalogResource } from '@/routes'
import type { CatalogCard, CatalogOption, CatalogResourceCard, CatalogSearchResult } from '@/types/serializers'

import { NavAnchor } from './nav'
import { ResourceCard } from './resource-card'
import { StatusBadge } from './status-badge'

/** One version on a card: what the search results and a type page's resources have in common. */
export type CardVersion = Omit<CatalogSearchResult, 'granularity'> &
  Pick<CatalogResourceCard, 'granularity'> & { supersededBy?: CatalogResourceCard['supersededBy'] }

/** The labels a card needs, from the page's vocabularies. */
export interface CardLabels {
  statuses: CatalogOption[]
  timings: CatalogOption[]
  /** The type labels, for a page that mixes types; without them a card does not name its type */
  types?: CatalogOption[]
}

/** The versions of each card, by id (the page's `results` or `resources`). */
export function versionsOf(card: CatalogCard, versions: CardVersion[]) {
  const byId = new Map(versions.map((version) => [version.id, version]))
  return card.ids.flatMap((id) => byId.get(id) ?? [])
}

export function detailHref(resource: { type: string; toParam: string }) {
  return catalogResource({ type: resource.type, slug: resource.toParam }).url
}

export function labelOf(options: CatalogOption[], key: string) {
  return options.find((option) => option.key === key)?.label ?? key
}

/** A recitation's timing level: word timings, which light each word, stand out. */
export function Timing({ timing, labels }: { timing: NonNullable<CardVersion['timing']>; labels: CardLabels }) {
  return (
    <span
      data-timing={timing}
      className={cn(
        timing === 'word' && 'font-medium text-success',
        timing === 'ayah' && 'text-foreground',
        timing === 'none' && 'text-muted-foreground',
      )}
    >
      {labelOf(labels.timings, timing)}
    </span>
  )
}

export function Hours({ hours }: { hours: number }) {
  return (
    <span className="tabular-nums">
      <span aria-hidden="true">~{hours} h</span>
      <span className="sr-only">about {hours} hours</span>
    </span>
  )
}

// A status other than stable, with a link to the version that replaces it.
export function VersionStatus({ version, labels }: { version: CardVersion; labels: CardLabels }) {
  if (version.status === 'stable') return null
  return (
    <StatusBadge
      status={version.status}
      label={labelOf(labels.statuses, version.status)}
      supersededBy={
        version.supersededBy ? { name: version.supersededBy.name, href: detailHref(version.supersededBy) } : undefined
      }
    />
  )
}

/**
 * A pill: one thing to hear or read, in one or more packagings (`versions`; the first is the one shown).
 * `key` is the recording's or else the version's id, which no filter changes.
 */
interface Pill {
  key: string
  label: string
  versions: CardVersion[]
}

// Two packagings of one recording (a file per surah and a file per ayah) are one pill.
function pillsOf(versions: CardVersion[]): Pill[] {
  const pills = new Map<string, Pill>()
  for (const version of versions) {
    const key = version.recording ?? String(version.id)
    const pill = pills.get(key)
    if (pill) pill.versions.push(version)
    else pills.set(key, { key, label: version.version, versions: [version] })
  }
  return [...pills.values()]
}

const MAX_PILLS = 5
// Labels this short leave room for a few more, so one or two are never hidden.
const MAX_SHORT_PILLS = 8
const SHORT = 14

function Pills({
  title,
  pills,
  selected,
  onSelect,
}: {
  title: string
  pills: Pill[]
  selected: Pill
  onSelect: (key: string) => void
}) {
  const [expanded, setExpanded] = React.useState(false)
  const limit = pills.every((pill) => pill.label.length <= SHORT) ? MAX_SHORT_PILLS : MAX_PILLS
  const collapses = pills.length > limit
  // A filter can move the version shown behind the button: it stays on screen.
  const shown = pills.filter((entry, index) => !collapses || expanded || index < MAX_PILLS || entry === selected)
  const pill =
    "relative inline-flex min-h-9 max-w-full items-center rounded-full border px-3.5 py-1 text-start text-[13px] leading-snug outline-none transition-colors after:absolute after:-inset-1 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-7 sm:px-3 sm:text-xs"

  return (
    <div role="group" aria-label={`Versions of ${title}`} className="relative z-10 flex flex-wrap gap-2 sm:gap-1.5">
      {shown.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === selected.key}
          onClick={() => onSelect(key)}
          className={cn(
            pill,
            key === selected.key
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-card font-medium hover:border-foreground/35',
          )}
        >
          {label}
        </button>
      ))}
      {collapses && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            // The version shown stays one of the pills on screen.
            if (expanded && pills.indexOf(selected) >= MAX_PILLS) onSelect(pills[0].key)
            setExpanded(!expanded)
          }}
          className={cn(pill, 'border-dashed border-input text-muted-foreground hover:text-foreground')}
        >
          {expanded ? 'Show fewer' : `${pills.length - shown.length} more`}
        </button>
      )}
    </div>
  )
}

// What sets a recitation apart: its timing, its files and its length, which both of its packagings share.
function RecitationFacts({ pill, labels }: { pill: Pill; labels: CardLabels }) {
  const [version] = pill.versions
  const files = new Set(pill.versions.map((entry) => entry.audioFiles))
  const hours = pill.versions.find((entry) => entry.hours !== null)?.hours
  const facts = [
    version.timing && <Timing key="timing" timing={version.timing} labels={labels} />,
    version.audioFiles && <span key="files">{files.size > 1 ? 'Surah and ayah files' : version.audioFiles}</span>,
    hours && <Hours key="hours" hours={hours} />,
  ].filter(Boolean)
  return (
    <span className="text-muted-foreground" data-testid="version-facts">
      {facts.map((fact, index) => (
        <React.Fragment key={index}>
          {index > 0 && <span aria-hidden="true"> · </span>}
          {fact}
        </React.Fragment>
      ))}
    </span>
  )
}

const MEDIA_TYPES = ['font', 'mushaf-layout']
// The types whose cards are groups with a name of their own (Catalog::Grouping), so a lone version adds to it.
const GROUPED_TYPES = ['recitation', 'translation', 'transliteration', 'tafsir', 'quran-script']

/**
 * A card of the catalog (Catalog::Cards): one resource, or the versions of one reciter, language,
 * tafsir, script or kind of data. A pill changes the version shown in place: the preview, the facts
 * and the page the title opens. The server renders the first.
 */
export function VersionCard({
  card,
  versions,
  labels,
  className,
}: {
  card: CatalogCard
  versions: CardVersion[]
  labels: CardLabels
  className?: string
}) {
  // The key of the pill chosen, not its place: a filter changes which versions the card has and keeps this
  // state. The first is shown until one is chosen, and while the chosen one is filtered out.
  const [selected, setSelected] = React.useState<string | null>(null)
  const pills = pillsOf(versions)
  const pill = pills.find(({ key }) => key === selected) ?? pills[0]
  const [version] = pill.versions
  const media = MEDIA_TYPES.includes(card.type)
  const typeLabel = labels.types && labelOf(labels.types, card.type)
  // A group of one names its version, since no pill does; a kind of data is its own name.
  const only =
    pills.length === 1 &&
    GROUPED_TYPES.includes(card.type) &&
    !card.key.startsWith('resource:') &&
    pill.label !== card.title
      ? pill.label
      : null

  return (
    <ResourceCard
      className={className}
      density={media ? 'media' : 'default'}
      title={card.title}
      href={detailHref(version)}
      category={card.category}
      bundleId={version.id}
      bundleName={version.name}
      typeIcon={Boolean(typeLabel)}
      facts={[typeLabel, card.count ?? only, ...version.facts].filter((fact): fact is string => Boolean(fact))}
      versions={pills.length > 1 && <Pills title={card.title} pills={pills} selected={pill} onSelect={setSelected} />}
      status={
        (version.status !== 'stable' || card.type === 'recitation') && (
          <>
            <VersionStatus version={version} labels={labels} />
            {card.type === 'recitation' && <RecitationFacts pill={pill} labels={labels} />}
          </>
        )
      }
      muted={version.status === 'legacy' || version.status === 'superseded'}
      preview={
        version.previewKind && (
          // A well per version: changing it starts again, which stops the recording that played.
          <CardPreview key={version.id} kind={version.previewKind} url={cardPreviewUrl(version)} />
        )
      }
    />
  )
}

/** Cards in a grid: two or three to a row, and the small ones (fonts and layouts) up to four. */
export function CardGrid({
  label,
  cards,
  versions,
  labels,
  overview = false,
}: {
  label: string
  cards: CatalogCard[]
  versions: CardVersion[]
  labels: CardLabels
  /** A section's few picks, which fill one row */
  overview?: boolean
}) {
  const media = cards.every((card) => MEDIA_TYPES.includes(card.type))
  const four = overview || cards.every((card) => card.type === 'font')
  return (
    <ul
      className={cn(
        'grid gap-3',
        media
          ? cn('grid-cols-2', four ? 'md:grid-cols-4' : 'sm:grid-cols-3')
          : cn('grid-cols-1 md:grid-cols-2', overview && 'xl:grid-cols-3'),
      )}
      aria-label={label}
    >
      {cards.map((card) => (
        <li key={card.key} className="flex min-w-0">
          <VersionCard className="flex-1" card={card} versions={versionsOf(card, versions)} labels={labels} />
        </li>
      ))}
    </ul>
  )
}

/** A heading over a run of cards, with a link to all of them. */
export function SeeAll({ href, count, label }: { href: string; count: number; label: string }) {
  return (
    <NavAnchor
      link={{ href, inertia: true }}
      aria-label={`See all ${count} ${label}`}
      className="inline-flex min-h-11 items-center gap-1 text-sm underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground sm:min-h-0"
    >
      See all {count} <ArrowRightIcon className="size-3.5" aria-hidden="true" />
    </NavAnchor>
  )
}
