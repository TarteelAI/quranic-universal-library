import { router, usePage } from '@inertiajs/react'
import { ArrowDownUpIcon, ChevronDownIcon } from 'lucide-react'
import * as React from 'react'

import { Container, SiteShell } from '@/components/layout'
import { EmptyState } from '@/components/qul/catalog'
import {
  ActiveFilters,
  CatalogSearch,
  CategoryTabs,
  type Chip,
  type Facet,
  facetQuery,
  FilterDrawer,
  FilterRail,
  Pages,
  phraseChips,
  Segmented,
  sortSize,
  toggled,
  useTypedQuery,
} from '@/components/qul/catalog-browse'
import { ResourceIcon } from '@/components/qul/icons'
import { NavAnchor } from '@/components/qul/nav'
import { PageHeader } from '@/components/qul/page-header'
import { RequestCard } from '@/components/qul/request-dialog'
import { StatusBadge } from '@/components/qul/status-badge'
import { CardGrid, detailHref, labelOf, versionsOf } from '@/components/qul/version-card'
import { VersionList } from '@/components/qul/version-list'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/misc'
import { cn } from '@/lib/utils'
import { catalogResources, catalogType } from '@/routes'
import type {
  CatalogCard,
  CatalogComparison,
  CatalogComparisonColumn,
  CatalogComparisonRow,
  CatalogOption,
  CatalogType,
  CatalogTypeFilter,
  CatalogTypeSearch,
  CatalogTypesShow,
} from '@/types/serializers'

const SEARCH_PROPS = ['resources', 'cards', 'sections', 'view', 'search']

type View = CatalogTypesShow['view']
type FilterKey = CatalogTypeFilter['key']
type SearchState = Pick<CatalogTypeSearch, 'q' | 'sort' | 'page'> & {
  values: Partial<Record<FilterKey, string[]>>
  view: View
}

// The first of the page's sorts is the default.
function stateOf(search: CatalogTypeSearch | null, view: View, sorts: CatalogOption[]): SearchState {
  if (!search) return { q: '', sort: sorts[0].key as SearchState['sort'], page: 1, values: {}, view }
  const { q, sort, page, filters } = search
  return { q, sort, page, values: Object.fromEntries(filters.map(({ key, values }) => [key, values])), view }
}

// The views of a type whose versions can be compared in rows. A tafsir page's list is by language,
// since its cards are already a work in every language.
function viewsOf(type: CatalogType): { value: View; label: string }[] | null {
  switch (type.key) {
    case 'tafsir':
      return [
        { value: 'grid', label: 'By tafsir' },
        { value: 'list', label: 'By language' },
      ]
    case 'recitation':
    case 'translation':
    case 'transliteration':
    case 'quran-script':
      return [
        { value: 'list', label: 'List' },
        { value: 'grid', label: 'Cards' },
      ]
    default:
      return null
  }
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
function searchUrl(type: CatalogType, sorts: CatalogOption[], { q, sort, page, values, view }: SearchState) {
  return catalogType(type.key, {
    query: {
      q: q || null,
      ...Object.fromEntries(Object.entries(values).map(([key, chosen]) => [key, facetQuery(chosen)])),
      sort: sort === sorts[0].key ? null : sort,
      page: page > 1 ? page : null,
      view: view === 'grid' ? null : view,
    },
  }).url
}

// Runs the searches of a type page. As on the catalog, the state is in the query string: a filter,
// sort or view change adds a history entry, typing (and clearing the field) replaces it. A change shows on the
// controls at once (Inertia's optimistic update of the search prop) while the server finds the
// resources; a failed visit puts the controls back.
function useTypeSearch({ type, search, view, sorts }: CatalogTypesShow) {
  const [loading, setLoading] = React.useState(false)
  // A new visit cancels the one in flight, whose finish can come after the new one starts.
  const inFlight = React.useRef(0)
  const loadingEvents = {
    onStart: () => setLoading(++inFlight.current > 0),
    onFinish: () => setLoading(--inFlight.current > 0),
  }
  const state = stateOf(search, view, sorts)

  const visit = (next: SearchState, replace = false) =>
    router.get(
      searchUrl(type, sorts, next),
      {},
      {
        only: SEARCH_PROPS,
        preserveState: true,
        preserveScroll: true,
        replace,
        optimistic: (props) => {
          const current = props.search as CatalogTypeSearch | null
          return {
            view: next.view,
            search: current && {
              ...current,
              q: next.q,
              sort: next.sort,
              page: next.page,
              filters: current.filters.map((filter) => ({ ...filter, values: next.values[filter.key] ?? [] })),
            },
          }
        },
        ...loadingEvents,
      },
    )
  const typed = useTypedQuery(state.q, (q) => visit({ ...state, q, page: 1 }, true))
  const apply = (patch: Partial<SearchState>) => visit({ ...state, q: typed.flush(), page: 1, ...patch })

  return {
    state,
    typed,
    loading,
    apply,
    applyQuery: (q: string) => {
      typed.replace(q)
      apply({ q })
    },
    setFilter: (key: FilterKey, values: string[]) => apply({ values: { ...state.values, [key]: values } }),
    clear: () => {
      typed.replace('')
      apply({ q: '', values: {} })
    },
    pageLink: (page: number) => ({
      href: searchUrl(type, sorts, { ...state, page }),
      only: SEARCH_PROPS,
      preserveState: true,
      ...loadingEvents,
    }),
  }
}

// The cards in runs of one heading: fonts have one for each use, the other types none.
function runsOf(cards: CatalogCard[]) {
  const runs: { heading: string | null; cards: CatalogCard[] }[] = []
  for (const card of cards) {
    const last = runs.at(-1)
    if (last && last.heading === card.heading) last.cards.push(card)
    else runs.push({ heading: card.heading, cards: [card] })
  }
  return runs
}

// /resources/:type: the type's resources as cards, the versions of one reciter, language, tafsir or
// script on one card, or as a list of them, with search, the filters that fit the type and a sort, most
// downloaded first (recitations: best timing first). Older versions are collapsed after them. Under the cards, where the type has status data, which one
// to pick, and the comparison table for layouts, scripts and fonts.
export default function TypePage(props: CatalogTypesShow) {
  const { type, types, resources, cards, sections, view, total, search, statuses, timings, sorts, pick, comparison } =
    props
  const { nav } = usePage().props
  const { state, typed, loading, apply, applyQuery, setFilter, clear, pageLink } = useTypeSearch(props)

  const isOlder = (card: CatalogCard) =>
    versionsOf(card, resources).every(({ status }) => status === 'legacy' || status === 'superseded')
  const older = pick ? cards.filter(isOlder) : []
  const current = cards.filter((card) => !older.includes(card))

  // The layouts' two scripts are a control over the cards, not a list of checkboxes.
  const script = type.key === 'mushaf-layout' ? search?.filters.find(({ key }) => key === 'script') : undefined
  const facets: Facet[] = (search?.filters ?? [])
    .filter((filter) => filter !== script)
    .map(({ key, label, values, options }) => ({
      key,
      title: label,
      options: options.map((option) => ({
        value: option.key,
        label: option.name,
        count: option.count,
        checked: values.includes(option.key),
      })),
      onToggle: (value) => setFilter(key, toggled(values, value)),
    }))
  const chips: Chip[] = search
    ? [
        ...phraseChips(search.phrases, applyQuery),
        ...(search.q && search.phrases.length === 0 ? [{ label: `“${search.q}”`, remove: () => applyQuery('') }] : []),
        ...search.filters
          .filter((filter) => filter !== script)
          .flatMap(({ key, values, options }) =>
            values.map((value) => ({
              label: options.find((option) => option.key === value)?.name ?? value,
              remove: () => setFilter(key, toggled(values, value)),
            })),
          ),
      ]
    : []
  const views = viewsOf(type)
  const cardProps = { versions: resources, labels: { statuses, timings } }

  return (
    <SiteShell>
      <Container className="pt-5 sm:pt-10">
        <PageHeader
          className="gap-3 sm:gap-4"
          breadcrumb={[{ label: 'Resources', href: catalogResources.index().url }, { label: type.title }]}
          icon={<ResourceIcon category={type.category.key} size="xl" className="max-sm:hidden" />}
          title={type.title}
          count={total}
          description={<span className="max-sm:line-clamp-2 max-sm:text-sm">{type.description}</span>}
          actions={
            props.guidePath && (
              // The guide is an old docs page, so a plain link.
              <Button variant="outline" asChild>
                <a href={props.guidePath}>{type.label} format docs</a>
              </Button>
            )
          }
        />
        {search && (
          <div className="mt-3 mb-1 sm:mt-6 sm:mb-4">
            <CatalogSearch
              label={`Search ${type.title.toLowerCase()}`}
              placeholder={`Search ${type.title.toLowerCase()}`}
              suggestions={[]}
              query={typed.query}
              onChange={typed.setQuery}
            />
          </div>
        )}
        <div className={cn(!search && 'mt-4')}>
          <CategoryTabs
            sections={sections}
            q={state.q}
            current={sections.find((section) => section.type === type.key)?.key ?? 'data'}
          />
        </div>
      </Container>

      <Container
        className={cn(
          'grid gap-x-10 gap-y-4 pt-3 pb-10 sm:pt-6',
          facets.length > 0 && 'lg:grid-cols-[200px_minmax(0,1fr)]',
        )}
      >
        {facets.length > 0 && <FilterRail facets={facets} />}

        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          {(search || views) && (
            <div className="flex flex-wrap items-center gap-2">
              {script && (
                <Segmented
                  label={script.label}
                  className="max-sm:w-full"
                  value={script.values.length === 1 ? script.values[0] : ''}
                  options={[
                    { value: '', label: 'All' },
                    ...script.options.map(({ key, name, count }) => ({ value: key, label: name, count })),
                  ]}
                  onSelect={(value) => setFilter('script', value ? [value] : [])}
                />
              )}
              {facets.length > 0 && (
                <FilterDrawer facets={facets} applied={chips.length} total={search?.matches ?? total} onClear={clear} />
              )}
              {search && (
                <Select
                  aria-label="Sort"
                  icon={ArrowDownUpIcon}
                  value={search.sort}
                  onChange={(event) => apply({ sort: event.target.value as SearchState['sort'] })}
                  className={sortSize}
                >
                  {sorts.map((sort) => (
                    <option key={sort.key} value={sort.key}>
                      {sort.label}
                    </option>
                  ))}
                </Select>
              )}
              {views && (
                <Segmented
                  label="View"
                  className="ms-auto"
                  value={view}
                  options={views}
                  onSelect={(next) => apply({ view: next })}
                />
              )}
            </div>
          )}
          <ActiveFilters chips={chips} onClear={clear} />

          {/* While a search loads, the old results fade, after a short delay so a fast answer does not flash. */}
          <div
            aria-busy={loading}
            className={cn('flex flex-col gap-8 transition-opacity', loading && 'opacity-50 delay-150')}
          >
            {total === 0 && <p className="text-muted-foreground">No resources of this type are published yet.</p>}
            {search && cards.length === 0 && (
              <EmptyState
                title="Nothing matches this search"
                description="Try another word or filter."
                action={
                  chips.length > 0 && (
                    <Button variant="outline" onClick={clear}>
                      Clear all filters
                    </Button>
                  )
                }
              />
            )}

            {views && view === 'list'
              ? current.length > 0 && <VersionList label={type.title} cards={current} {...cardProps} />
              : runsOf(current).map((run) =>
                  run.heading ? (
                    <section key={run.heading} className="flex flex-col gap-3">
                      <h2 className="text-lg font-medium tracking-tight">{run.heading}</h2>
                      <CardGrid label={run.heading} cards={run.cards} {...cardProps} />
                    </section>
                  ) : (
                    <CardGrid key="all" label={type.title} cards={run.cards} {...cardProps} />
                  ),
                )}

            {older.length > 0 && (
              <details className="group">
                <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:min-h-0 [&::-webkit-details-marker]:hidden">
                  <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                  Older versions ({older.length}), kept for apps that already use them
                </summary>
                <div className="pt-4">
                  <CardGrid label="Older versions" cards={older} {...cardProps} />
                </div>
              </details>
            )}

            {search && <Pages page={search.page} pages={search.pages} link={pageLink} />}
          </div>

          {(pick || comparison) && (
            <div className="mt-6 flex flex-col gap-8">
              {pick && (
                <section aria-labelledby="pick">
                  <h2 id="pick" className="text-lg font-medium tracking-tight">
                    Which one should I pick?
                  </h2>
                  <p className="mt-2 max-w-2xl text-muted-foreground">{pick}</p>
                </section>
              )}
              {comparison && <ComparisonTable type={type} comparison={comparison} statuses={statuses} />}
            </div>
          )}

          <RequestCard link={nav.request} />
        </div>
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
