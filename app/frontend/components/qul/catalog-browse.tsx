import { Link, type InertiaLinkProps } from '@inertiajs/react'
import { ChevronLeftIcon, ChevronRightIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react'
import * as React from 'react'

import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { catalogResources, catalogType } from '@/routes'
import type { CatalogPhrase, CatalogSection } from '@/types/serializers'

import { FacetGroup, type FacetGroupProps } from './catalog'
import { SearchInput } from './chrome'
import { NavAnchor } from './nav'

// The parts of the catalog page and the type pages around the cards: the search field, the tabs, the
// filters (a rail beside the cards, a drawer below its breakpoint), the chips of what is applied, the
// view switch and the page links.

/** `1 result`, `2 results` */
function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

/** A facet's values as a URL holds them: one value alone, so links with one value stay as they were. */
export function facetQuery(values: string[]) {
  return values.length > 1 ? values : (values[0] ?? null)
}

/** The values with one more, or one fewer. */
export function toggled<Value extends string>(values: Value[], value: Value) {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]
}

const TYPING_DEBOUNCE_MS = 300

/**
 * The text of a search field that searches once the typing pauses. `flush` gives the text typed so
 * far to a filter change, which then searches it, so the pause does not search it again.
 */
export function useTypedQuery(q: string, search: (q: string) => void) {
  const [query, setQuery] = React.useState(q)
  // The query of the last search this page asked for.
  const [sent, setSent] = React.useState(q)
  const onPause = React.useEffectEvent((typed: string) => {
    setSent(typed)
    search(typed)
  })

  React.useEffect(() => {
    const typed = query.trim()
    if (typed === sent) return
    const timer = window.setTimeout(() => onPause(typed), TYPING_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query, sent])

  return {
    query,
    setQuery,
    flush: () => {
      setSent(query.trim())
      return query.trim()
    },
    /** Sets the text a control asked for, which that control searches itself. */
    replace: (next: string) => {
      setQuery(next)
      setSent(next)
    },
  }
}

/* ---------------- Search field ---------------- */

// Searches that show what the field understands: a name with a timing, a riwayah, a unit, a work.
const SUGGESTIONS = ['husary word timing', 'doori', 'english word by word', 'ibn kathir']

/** The catalog's search field. Empty and in use, it suggests a few searches under it. */
export function CatalogSearch({
  label,
  placeholder = 'Search by reciter, language or timing',
  suggestions = SUGGESTIONS,
  query,
  onChange,
}: {
  label: string
  placeholder?: string
  suggestions?: string[]
  query: string
  onChange: (query: string) => void
}) {
  return (
    <div className="group/search relative w-full max-w-xl">
      <SearchInput
        aria-label={label}
        placeholder={placeholder}
        className="h-12 w-full px-4 text-base sm:h-11 sm:text-sm"
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
      {query === '' && suggestions.length > 0 && (
        <div
          role="group"
          aria-label="Try searching"
          className="absolute inset-x-0 top-full z-20 mt-1.5 hidden flex-wrap items-center gap-2 rounded-lg border bg-popover p-3 text-sm shadow-md group-focus-within/search:flex"
        >
          <span className="text-muted-foreground">Try</span>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              // The field keeps the focus, so the suggestions are not hidden before the press lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChange(suggestion)}
              className="inline-flex min-h-11 items-center rounded-full border px-3 outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-7 sm:text-xs"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------- Tabs ---------------- */

/** The catalog's tabs: everything, then each section with the resources the query matches in it. */
export function CategoryTabs({
  sections,
  current,
  q,
}: {
  sections: CatalogSection[]
  /** The section shown, or null for everything */
  current: CatalogSection['key'] | null
  /** The query, which a tab keeps */
  q: string
}) {
  const row = React.useRef<HTMLDivElement>(null)
  const [edges, setEdges] = React.useState({ start: false, end: false })
  const query = { q: q || null }
  const tabs = [
    {
      key: null,
      label: 'All',
      count: sections.reduce((sum, section) => sum + section.count, 0),
      href: catalogResources.index({ query }).url,
    },
    ...sections.map(({ key, label, count, type }) => ({
      key,
      label,
      count,
      href: type ? catalogType(type, { query }).url : catalogResources.index({ query: { ...query, section: key } }).url,
    })),
  ]

  React.useEffect(() => {
    const element = row.current!
    const measure = () =>
      setEdges({
        start: element.scrollLeft > 4,
        end: element.scrollLeft + element.clientWidth < element.scrollWidth - 4,
      })
    // The tab shown is in view, without moving the page.
    const active = element.querySelector<HTMLElement>('[aria-current]')
    if (active) element.scrollLeft = active.offsetLeft - (element.clientWidth - active.offsetWidth) / 2
    measure()
    element.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      element.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [current])

  const arrow = (direction: -1 | 1) => (
    // The tabs are links, which a keyboard reaches without these.
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onClick={() => row.current?.scrollBy({ left: direction * row.current.clientWidth * 0.7, behavior: 'smooth' })}
      className={cn(
        'absolute inset-y-0 z-10 flex w-11 items-center from-background from-60% to-transparent',
        direction === 1 ? 'right-0 justify-end bg-linear-to-l' : 'left-0 justify-start bg-linear-to-r',
      )}
    >
      {direction === 1 ? <ChevronRightIcon className="size-4" /> : <ChevronLeftIcon className="size-4" />}
    </button>
  )

  return (
    <nav aria-label="Resource categories" className="relative border-b">
      {edges.start && arrow(-1)}
      <div ref={row} className="relative -mb-px flex [scrollbar-width:none] gap-6 overflow-x-auto">
        {tabs.map((tab) => (
          <NavAnchor
            key={tab.key ?? 'all'}
            link={{ href: tab.href, inertia: true }}
            aria-current={tab.key === current ? 'page' : undefined}
            className={cn(
              'inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline',
              tab.key === current && 'border-foreground font-medium text-foreground',
            )}
          >
            {tab.label}
            <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">{tab.count}</span>
          </NavAnchor>
        ))}
      </div>
      {edges.end && arrow(1)}
    </nav>
  )
}

/* ---------------- Filters ---------------- */

export type Facet = FacetGroupProps & { key: string }

/** The filters beside the cards, from the breakpoint where there is room for them. */
export function FilterRail({ facets }: { facets: Facet[] }) {
  return (
    <aside aria-label="Filters" className="hidden flex-col gap-7 lg:flex">
      {facets.map(({ key, ...facet }) => (
        <FacetGroup key={key} {...facet} />
      ))}
    </aside>
  )
}

/** The same filters in a bottom drawer, below that breakpoint. */
export function FilterDrawer({
  facets,
  applied,
  total,
  onClear,
}: {
  facets: Facet[]
  /** How many filters are applied */
  applied: number
  total: number
  onClear: () => void
}) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="outline" className="h-11 lg:hidden">
          <SlidersHorizontalIcon /> Filters{applied > 0 && ` · ${applied}`}
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Filters</DrawerTitle>
          <DrawerDescription className="sr-only">Narrow the resource list</DrawerDescription>
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 pb-5">
          {facets.map(({ key, ...facet }) => (
            <FacetGroup key={key} {...facet} />
          ))}
        </div>
        <DrawerFooter>
          {applied > 0 && (
            <Button variant="outline" className="h-11" onClick={onClear}>
              Clear all
            </Button>
          )}
          <DrawerClose asChild>
            <Button className="h-11 flex-1">Show {plural(total, 'result')}</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}

/* ---------------- Chips ---------------- */

export interface Chip {
  label: string
  remove: () => void
}

/** The chips of the phrases a query was read as; removing one takes its words out of the query. */
export function phraseChips(phrases: CatalogPhrase[], onQuery: (q: string) => void): Chip[] {
  return phrases.map(({ label, rest }) => ({ label, remove: () => onQuery(rest) }))
}

export function ActiveFilters({ chips, onClear }: { chips: Chip[]; onClear: () => void }) {
  if (chips.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Active filters" role="group">
      {chips.map((chip) => (
        // The whole chip removes its filter, so the target is the chip, not only its x.
        <button
          key={chip.label}
          type="button"
          onClick={chip.remove}
          aria-label={`Remove ${chip.label}`}
          className="group inline-flex h-11 items-center gap-1 rounded-full border bg-card ps-3 pe-2 text-xs outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-7"
        >
          {chip.label}
          <XIcon className="size-3.5 text-foreground/60 group-hover:text-foreground" />
        </button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="h-11 px-1 text-xs underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground sm:h-auto"
      >
        Clear all
      </button>
    </div>
  )
}

/* ---------------- Segmented control ---------------- */

/** One of a few choices: the view, or the script of the mushaf layouts. */
export function Segmented<Value extends string>({
  label,
  options,
  value,
  onSelect,
  className,
}: {
  label: string
  options: { value: Value; label: string; count?: number }[]
  value: Value
  onSelect: (value: Value) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex rounded-lg bg-foreground/5 p-0.5', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onSelect(option.value)}
          className={cn(
            'h-10 flex-1 rounded-[10px] px-2.5 sm:px-3.5 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-8',
            option.value === value && 'bg-card font-medium text-foreground shadow-xs dark:bg-input',
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="ms-1.5 font-normal text-muted-foreground tabular-nums">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

/** The sort on the filters' row: on a phone its icon alone, so the filters and the view fit beside it. */
export const sortSize = 'h-11 field-sizing-content max-sm:w-14 max-sm:text-transparent sm:h-9'

/* ---------------- Pages ---------------- */

export function Pages({
  page,
  pages,
  link,
}: {
  page: number
  pages: number
  link: (page: number) => InertiaLinkProps
}) {
  if (pages <= 1) return null
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
      {page > 1 ? (
        <Button variant="outline" size="sm" className="max-sm:h-11" asChild>
          <Link {...link(page - 1)} rel="prev">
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
        <Button variant="outline" size="sm" className="max-sm:h-11" asChild>
          <Link {...link(page + 1)} rel="next">
            Next <ChevronRightIcon />
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  )
}
