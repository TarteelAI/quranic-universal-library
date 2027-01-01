import { ChevronRightIcon } from 'lucide-react'
import * as React from 'react'

import { CardPreview, cardPreviewUrl } from '@/components/previews/card-preview'
import { PlayButton, type RecitationHandle } from '@/components/previews/recitation-card'
import { cn } from '@/lib/utils'
import type { CatalogCard } from '@/types/serializers'

import { BundleToggle } from './bundle'
import { NavAnchor } from './nav'
import {
  type CardLabels,
  type CardVersion,
  detailHref,
  Hours,
  labelOf,
  Timing,
  versionsOf,
  VersionStatus,
} from './version-card'

// A group longer than FOLD shows its first SHOWN rows and a button for the rest.
const FOLD = 7
const SHOWN = 5

const older = (version: CardVersion) => version.status === 'legacy' || version.status === 'superseded'

/**
 * The cards as a list: each group's title, then a row for each of its versions, so they can be
 * compared. A reciter's recordings share one well, which plays the row that was pressed.
 */
export function VersionList({
  label,
  cards,
  versions,
  labels,
}: {
  label: string
  cards: CatalogCard[]
  versions: CardVersion[]
  labels: CardLabels
}) {
  return (
    <ul aria-label={label} className="flex flex-col border-t">
      {cards.map((card) => {
        const Group = card.type === 'recitation' ? RecitationGroup : SampleGroup
        return (
          <li key={card.key} className="border-b py-5" data-testid="version-group">
            <Group card={card} versions={versionsOf(card, versions)} labels={labels} />
          </li>
        )
      })}
    </ul>
  )
}

interface GroupProps {
  card: CatalogCard
  versions: CardVersion[]
  labels: CardLabels
}

function GroupTitle({ card, version, labels }: { card: CatalogCard; version: CardVersion; labels: CardLabels }) {
  return (
    <div className="min-w-0">
      <h3 className="text-base leading-snug font-medium tracking-tight sm:text-lg">
        <NavAnchor
          link={{ href: detailHref(version), inertia: true }}
          className="group/title outline-none focus-visible:underline"
        >
          {card.title}
          <ChevronRightIcon
            aria-hidden="true"
            className="ms-1 inline size-4 align-[-0.125em] text-muted-foreground transition-transform group-hover/title:translate-x-0.5"
          />
        </NavAnchor>
      </h3>
      {labels.types && <p className="mt-0.5 text-xs text-muted-foreground">{labelOf(labels.types, card.type)}</p>}
    </div>
  )
}

function Rows({
  versions,
  className,
  children,
}: {
  versions: CardVersion[]
  className?: string
  children: (version: CardVersion) => React.ReactNode
}) {
  const [all, setAll] = React.useState(false)
  const folds = versions.length > FOLD
  return (
    <div className="min-w-0">
      <ul className={cn('flex flex-col', className)}>
        {(folds && !all ? versions.slice(0, SHOWN) : versions).map((version) => (
          <li key={version.id} data-testid="version-row">
            {children(version)}
          </li>
        ))}
      </ul>
      {folds && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="mt-2 min-h-11 text-sm text-muted-foreground underline decoration-foreground/30 underline-offset-4 hover:text-foreground sm:min-h-0"
        >
          {all ? 'Show fewer' : `Show all ${versions.length}`}
        </button>
      )}
    </div>
  )
}

function RowTitle({ card, version, labels }: { card: CatalogCard; version: CardVersion; labels: CardLabels }) {
  return (
    <div className="min-w-0">
      <NavAnchor
        link={{ href: detailHref(version), inertia: true }}
        className="text-sm font-medium outline-none hover:underline focus-visible:underline"
      >
        {/* A language's rows are works in it, so the language does not tell them apart. */}
        {card.key.startsWith('language:') ? version.name : version.version || card.title}
      </NavAnchor>
      <VersionStatus version={version} labels={labels} />
    </div>
  )
}

// A language, tafsir or script: each version's own sample beside its name.
function SampleGroup({ card, versions, labels }: GroupProps) {
  return (
    <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[160px_minmax(0,1fr)]">
      <GroupTitle card={card} version={versions[0]} labels={labels} />
      <Rows versions={versions} className="gap-3">
        {(version) => (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto]">
            <div className="self-center">
              <RowTitle card={card} version={version} labels={labels} />
            </div>
            <div className="max-sm:order-last max-sm:col-span-2">
              {version.previewKind === 'text' || version.previewKind === 'script' ? (
                <CardPreview row kind={version.previewKind} url={cardPreviewUrl(version)} />
              ) : (
                <p className="py-1.5 text-sm text-muted-foreground">{version.facts.join(' · ')}</p>
              )}
            </div>
            <BundleToggle id={version.id} name={version.name} />
          </div>
        )}
      </Rows>
    </div>
  )
}

// A reciter: the recordings, each with its play button, and the words of the one chosen.
function RecitationGroup({ card, versions, labels }: GroupProps) {
  const player = React.useRef<RecitationHandle>(null)
  const [chosen, setChosen] = React.useState({ id: versions[0].id, autoPlay: false })
  const [playing, setPlaying] = React.useState(false)
  const version = versions.find((entry) => entry.id === chosen.id) ?? versions[0]

  function press(row: CardVersion) {
    if (row.id === version.id && player.current) return player.current.toggle()
    setPlaying(false)
    setChosen({ id: row.id, autoPlay: true })
  }

  return (
    <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[240px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <GroupTitle card={card} version={version} labels={labels} />
        {version.previewKind && (
          <div className={cn(older(version) && 'opacity-70 grayscale-50')}>
            <CardPreview
              // A press on another row starts the well again, playing.
              key={`${version.id}:${chosen.autoPlay}`}
              kind={version.previewKind}
              url={cardPreviewUrl(version)}
              controls={{ rows: true, autoPlay: chosen.autoPlay, onPlaying: setPlaying, ref: player }}
            />
          </div>
        )}
      </div>
      <Rows versions={versions}>
        {(row) => {
          const on = row.id === version.id && playing
          return (
            <div className="flex items-center gap-3 py-1.5">
              <PlayButton
                playing={on}
                label={`${on ? 'Pause' : 'Play'} ${row.version}${row.audioFiles ? `, ${row.audioFiles.toLowerCase()}` : ''}`}
                onClick={() => press(row)}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-x-4 sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_6.5rem_3.5rem] sm:items-center">
                <RowTitle card={card} version={row} labels={labels} />
                <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground sm:contents">
                  <span>{row.audioFiles}</span>
                  <span>{row.timing && <Timing timing={row.timing} labels={labels} />}</span>
                  <span className="sm:text-end">{row.hours !== null && <Hours hours={row.hours} />}</span>
                </div>
              </div>
              <BundleToggle id={row.id} name={row.name} />
            </div>
          )
        }}
      </Rows>
    </div>
  )
}
