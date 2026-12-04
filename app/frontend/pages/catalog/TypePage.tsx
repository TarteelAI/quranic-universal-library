import { Link, router, usePage } from '@inertiajs/react'
import { ArrowDownUpIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import * as React from 'react'

import { Container, SiteShell } from '@/components/layout'
import { EmptyState, FilterChip } from '@/components/qul/catalog'
import { NavAnchor } from '@/components/qul/nav'
import { RequestCard } from '@/components/qul/request-dialog'
import { SearchInput } from '@/components/qul/chrome'
import { ResourceIcon } from '@/components/qul/icons'
import { PageHeader } from '@/components/qul/page-header'
import { CardPreview, cardPreviewUrl } from '@/components/previews/card-preview'
import { ResourceCard } from '@/components/qul/resource-card'
import { StatusBadge } from '@/components/qul/status-badge'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/misc'
import { cn } from '@/lib/utils'
import { catalogType, detailResources, resources as catalog } from '@/routes'
import type {
  CatalogComparison,
  CatalogComparisonColumn,
  CatalogComparisonRow,
  CatalogOption,
  CatalogResourceCard,
  CatalogResourceRef,
  CatalogType,
  CatalogTypeFilter,
  CatalogTypeSearch,
  CatalogTypesShow,
} from '@/types/serializers'

const SEARCH_PROPS = ['resources', 'search']

// The start and finish of a visit that reloads the results, so the page can fade the old ones.
type LoadingEvents = { onStart: () => void; onFinish: () => void }
const TYPING_DEBOUNCE_MS = 300
// A filter with this many values or fewer over the whole type shows them as pills, which fit one
// row on a desktop and a short swipe on a phone; a longer list (languages) is a dropdown. The count is the type's, not the search's, so typing never swaps one for the other.
const PILL_LIMIT = 6
// 44 px tall on a phone, the chip's own size from sm.
const PILL_SIZE = 'h-11 px-4 sm:h-8 sm:px-3'
const ALL_OF: Record<CatalogTypeFilter['key'], string> = {
  language: 'All languages',
  script: 'All scripts',
  format: 'All formats',
  granularity: 'All granularities',
}

type FilterValues = Partial<Record<CatalogTypeFilter['key'], string | null>>
type SearchState = Pick<CatalogTypeSearch, 'q' | 'sort' | 'page'> & { values: FilterValues }

function stateOf(search: CatalogTypeSearch): SearchState {
  return {
    q: search.q,
    sort: search.sort,
    page: search.page,
    values: Object.fromEntries(search.filters.map((filter) => [filter.key, filter.value])),
  }
}

function detailHref(resource: CatalogResourceRef) {
  return detailResources({ type: resource.type, id: resource.toParam }).url
}

function labelOf(options: CatalogOption[], key: string) {
  return options.find((option) => option.key === key)?.label ?? key
}

function isOlder(resource: CatalogResourceCard) {
  return resource.status === 'legacy' || resource.status === 'superseded'
}

function cardFacts(type: CatalogType, resource: CatalogResourceCard) {
  return [type.label, resource.language, resource.granularity, resource.scriptFamily].filter((fact): fact is string =>
    Boolean(fact),
  )
}

function Cards({
  label,
  type,
  resources,
  statuses,
  formats,
}: {
  label: string
  type: CatalogType
  resources: CatalogResourceCard[]
  statuses: CatalogOption[]
  formats: CatalogOption[]
}) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label={label}>
      {resources.map((resource) => {
        const badges = [
          resource.status !== 'stable' && (
            <StatusBadge
              key="status"
              status={resource.status}
              label={labelOf(statuses, resource.status)}
              supersededBy={
                resource.supersededBy && { name: resource.supersededBy.name, href: detailHref(resource.supersededBy) }
              }
            />
          ),
        ].filter(Boolean)

        return (
          <li key={resource.id} className="flex">
            <ResourceCard
              className="flex-1"
              title={resource.name}
              bundleId={resource.id}
              href={detailHref(resource)}
              category={type.category.key}
              facts={cardFacts(type, resource)}
              summary={resource.summary}
              status={badges.length > 0 ? badges : undefined}
              formats={resource.formats.map((format) => labelOf(formats, format))}
              muted={isOlder(resource)}
              preview={
                resource.previewKind && <CardPreview kind={resource.previewKind} url={cardPreviewUrl(resource)} />
              }
            />
          </li>
        )
      })}
    </ul>
  )
}

function ComparisonCell({
  column,
  row,
  statuses,
}: {
  column: CatalogComparisonColumn
  row: CatalogComparisonRow
  statuses: CatalogOption[]
}) {
  switch (column.key) {
    case 'script_family':
      return <TableCell>{row.scriptFamily ?? '–'}</TableCell>
    case 'pages':
      return <TableCell className="text-right tabular-nums">{row.pages ?? '–'}</TableCell>
    case 'lines_per_page':
      return <TableCell className="text-right tabular-nums">{row.linesPerPage ?? '–'}</TableCell>
    case 'rendering':
      return <TableCell className="text-muted-foreground">{row.rendering ?? '–'}</TableCell>
    case 'font':
      return (
        <TableCell>
          {row.font ? (
            <NavAnchor link={{ href: detailHref(row.font), inertia: true }} className="hover:underline">
              {row.font.name}
            </NavAnchor>
          ) : (
            '–'
          )}
        </TableCell>
      )
    case 'status':
      return (
        <TableCell>
          <StatusBadge status={row.status} label={labelOf(statuses, row.status)} />
        </TableCell>
      )
  }
}

// The name column stays in view while the rest of the table scrolls under it; the inset shadow
// is its edge (a border on a sticky cell scrolls away with border-collapse).
const FIRST_COLUMN = 'sticky left-0 z-10 bg-card shadow-[inset_-1px_0_0_var(--color-border)]'

function ComparisonTable({
  type,
  comparison,
  statuses,
}: {
  type: CatalogType
  comparison: CatalogComparison
  statuses: CatalogOption[]
}) {
  return (
    <section aria-labelledby="comparison" className="flex flex-col gap-4">
      <h2 id="comparison" className="text-lg font-medium tracking-tight">
        Comparison
      </h2>
      {/* On a phone the table scrolls sideways inside its container, with the names kept in view. */}
      <div className="overflow-hidden rounded-xl bg-card shadow-xs">
        <Table aria-labelledby="comparison">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(FIRST_COLUMN, 'px-5')}>{type.label}</TableHead>
              {comparison.columns.map((column) => (
                <TableHead
                  key={column.key}
                  className={cn(column.key === 'pages' || column.key === 'lines_per_page' ? 'text-right' : undefined)}
                >
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {comparison.rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell
                  className={cn(
                    FIRST_COLUMN,
                    'min-w-36 px-5 font-medium [tr:hover>&]:bg-accent whitespace-normal sm:min-w-40',
                  )}
                >
                  <NavAnchor link={{ href: detailHref(row), inertia: true }} className="hover:underline">
                    {row.name}
                  </NavAnchor>
                </TableCell>
                {comparison.columns.map((column) => (
                  <ComparisonCell key={column.key} column={column} row={row} statuses={statuses} />
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

// The query string of a type page search, without the values that are the defaults.
function searchUrl(type: CatalogType, { q, sort, page, values }: SearchState) {
  return catalogType(type.key, {
    query: { q: q || null, ...values, sort: sort === 'name' ? null : sort, page: page > 1 ? page : null },
  }).url
}

// Search, the filters that fit the type, the sort and the pages of a searched type. As on the
// catalog, the state is in the query string: a filter or sort change adds a history entry,
// typing (and clearing the field) replaces it. A change shows on the controls at once (Inertia's
// optimistic update of the search prop) while the server finds the resources; a failed visit puts
// the controls back.
function TypeSearch({
  type,
  search,
  sorts,
  loadingEvents,
}: {
  type: CatalogType
  search: CatalogTypeSearch
  sorts: CatalogOption[]
  loadingEvents: LoadingEvents
}) {
  const [query, setQuery] = React.useState(search.q)
  const [sent, setSent] = React.useState(search.q)
  const visit = (next: SearchState, replace = false) =>
    router.get(
      searchUrl(type, next),
      {},
      {
        only: SEARCH_PROPS,
        preserveState: true,
        preserveScroll: true,
        replace,
        optimistic: (props) => {
          const current = props.search as CatalogTypeSearch
          return {
            search: {
              ...current,
              q: next.q,
              sort: next.sort,
              page: next.page,
              filters: current.filters.map((filter) => ({ ...filter, value: next.values[filter.key] ?? null })),
            },
          }
        },
        ...loadingEvents,
      },
    )
  const apply = (patch: Partial<SearchState>) => {
    const q = query.trim()
    setSent(q)
    visit({ ...stateOf(search), q, page: 1, ...patch })
  }

  React.useEffect(() => {
    const q = query.trim()
    if (q === sent) return
    const timer = window.setTimeout(() => {
      setSent(q)
      visit({ ...stateOf(search), q, page: 1 }, true)
    }, TYPING_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  })

  const setFilter = (key: CatalogTypeFilter['key'], value: string | null) =>
    apply({ values: { ...stateOf(search).values, [key]: value } })
  const pills = search.filters.filter((filter) => filter.choices <= PILL_LIMIT)
  const menus = search.filters.filter((filter) => filter.choices > PILL_LIMIT)

  // A phone gets 44 px targets; a pointer on a wider screen gets the denser desktop sizes.
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          aria-label={`Search ${type.title.toLowerCase()}`}
          placeholder="Search"
          className="h-11 min-w-0 flex-1 basis-40 sm:h-9 sm:basis-56"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {menus.map((filter) => (
          // Below sm a long list gets its own full-width row, under the search and the sort.
          <div key={filter.key} className="grid max-sm:order-last max-sm:basis-full">
            <Select
              aria-label={filter.label}
              value={filter.value ?? ''}
              onChange={(event) => setFilter(filter.key, event.target.value || null)}
              className="h-11 w-full sm:h-9 sm:max-w-56"
            >
              <option value="">{ALL_OF[filter.key]}</option>
              {filter.options.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.name} ({option.count})
                </option>
              ))}
            </Select>
          </div>
        ))}
        <Select
          aria-label="Sort"
          icon={ArrowDownUpIcon}
          value={search.sort}
          onChange={(event) => apply({ sort: event.target.value as CatalogTypeSearch['sort'] })}
          className="h-11 field-sizing-content sm:h-9"
        >
          {sorts.map((sort) => (
            <option key={sort.key} value={sort.key}>
              {sort.label}
            </option>
          ))}
        </Select>
      </div>
      {pills.map((filter) => (
        // Each pill toggles its value on and off, so no row needs an "All" or a visible label: the
        // values name the filter. On a phone a row too long for the screen scrolls sideways, edge
        // to edge; wider, it wraps.
        <div
          key={filter.key}
          role="group"
          aria-label={filter.label}
          className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0"
        >
          {filter.options.map((option) => (
            <FilterChip
              key={option.key}
              option={{ key: option.key, label: option.name }}
              count={option.count}
              selected={filter.value === option.key}
              onClick={() => setFilter(filter.key, filter.value === option.key ? null : option.key)}
              className={PILL_SIZE}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

function Pages({
  type,
  search,
  loadingEvents,
}: {
  type: CatalogType
  search: CatalogTypeSearch
  loadingEvents: LoadingEvents
}) {
  const link = (page: number) => ({
    href: searchUrl(type, { ...stateOf(search), page }),
    only: SEARCH_PROPS,
    preserveState: true,
    ...loadingEvents,
  })

  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
      {search.page > 1 ? (
        <Button variant="outline" size="sm" asChild>
          <Link {...link(search.page - 1)} rel="prev">
            <ChevronLeftIcon /> Previous
          </Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground tabular-nums">
        Page {search.page} of {search.pages}
      </span>
      {search.page < search.pages ? (
        <Button variant="outline" size="sm" asChild>
          <Link {...link(search.page + 1)} rel="next">
            Next <ChevronRightIcon />
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  )
}

// /resources/:type: the type's description and a link to its format docs; where the type has
// status data, which one to pick, with older versions collapsed;
// the comparison table for layouts, scripts and fonts; a card for each published resource (with
// search, the filters that fit the type and a sort, and pages when it has many); and the request card.
export default function TypePage({
  type,
  types,
  resources,
  total,
  search,
  statuses,
  formats,
  sorts,
  pick,
  guidePath,
  comparison,
}: CatalogTypesShow) {
  const { nav } = usePage().props
  const older = pick ? resources.filter(isOlder) : []
  const current = resources.filter((resource) => !older.includes(resource))
  const [loading, setLoading] = React.useState(false)
  // A new visit cancels the one in flight, whose finish can come after the new one starts.
  const inFlight = React.useRef(0)
  const loadingEvents: LoadingEvents = {
    onStart: () => setLoading(++inFlight.current > 0),
    onFinish: () => setLoading(--inFlight.current > 0),
  }

  return (
    <SiteShell>
      <Container className="pt-10 pb-2 sm:pt-12">
        <PageHeader
          breadcrumb={[{ label: 'Resources', href: catalog.index().url }, { label: type.title }]}
          icon={<ResourceIcon category={type.category.key} size="xl" />}
          eyebrow={type.category.label === type.title ? undefined : type.category.label}
          title={type.title}
          count={total}
          description={type.description}
          actions={
            guidePath && (
              // The guide is an old docs page, so a plain link.
              <Button variant="outline" asChild>
                <a href={guidePath}>{type.label} format docs</a>
              </Button>
            )
          }
        />
      </Container>

      <Container className="flex flex-col gap-12 py-10">
        {pick && (
          <section aria-labelledby="pick" className="flex flex-col gap-4">
            <div>
              <h2 id="pick" className="text-lg font-medium tracking-tight">
                Which one should I pick?
              </h2>
              <p className="mt-2 max-w-2xl text-muted-foreground">{pick}</p>
            </div>
          </section>
        )}

        {comparison && <ComparisonTable type={type} comparison={comparison} statuses={statuses} />}

        {search && <TypeSearch type={type} search={search} sorts={sorts} loadingEvents={loadingEvents} />}

        {/* While a search loads, the old results fade, after a short delay so a fast answer does not flash. */}
        <div
          aria-busy={loading}
          className={cn('flex flex-col gap-12 transition-opacity', loading && 'opacity-50 delay-150')}
        >
          {total === 0 && <p className="text-muted-foreground">No resources of this type are published yet.</p>}
          {search && resources.length === 0 && (
            <EmptyState title="Nothing matches this search" description="Try another word or filter." />
          )}

          {current.length > 0 && (
            <section aria-labelledby={pick ? 'current' : undefined} className="flex flex-col gap-4">
              {pick && (
                <h2 id="current" className="flex items-baseline gap-3 text-lg font-medium tracking-tight">
                  Current versions
                  <span className="font-mono text-xs font-normal text-muted-foreground">{current.length}</span>
                </h2>
              )}
              <Cards label={type.title} type={type} resources={current} statuses={statuses} formats={formats} />
            </section>
          )}

          {older.length > 0 && (
            <details className="group flex flex-col gap-4">
              <summary className="flex w-fit cursor-pointer list-none items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                Older versions ({older.length}), kept for apps that already use them
              </summary>
              <div className="pt-4">
                <Cards label="Older versions" type={type} resources={older} statuses={statuses} formats={formats} />
              </div>
            </details>
          )}

          {search && search.pages > 1 && <Pages type={type} search={search} loadingEvents={loadingEvents} />}
        </div>

        <RequestCard link={nav.request} />
      </Container>

      <Container className="pb-12">
        <nav aria-labelledby="other-types" className="flex flex-col gap-3">
          <h2 id="other-types" className="text-lg font-medium tracking-tight">
            Other resource types
          </h2>
          <ul className="flex flex-wrap gap-2">
            {types.map((other) => (
              <li key={other.key}>
                <NavAnchor
                  link={{ href: catalogType(other.key).url, inertia: true }}
                  aria-current={other.key === type.key ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-8 items-center rounded-md border bg-card px-3 text-sm hover:bg-accent',
                    other.key === type.key && 'border-foreground font-medium',
                  )}
                >
                  {other.title}
                </NavAnchor>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </SiteShell>
  )
}
