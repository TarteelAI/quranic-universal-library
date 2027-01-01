import { router, usePage } from '@inertiajs/react'
import { ArrowDownUpIcon } from 'lucide-react'
import * as React from 'react'

import { Container, SiteShell } from '@/components/layout'
import { EmptyState, type FacetOption } from '@/components/qul/catalog'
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
import { PageHeader } from '@/components/qul/page-header'
import { RequestCard } from '@/components/qul/request-dialog'
import { CardGrid, type CardVersion, labelOf, SeeAll } from '@/components/qul/version-card'
import { VersionList } from '@/components/qul/version-list'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/input'
import { catalogResources, catalogType } from '@/routes'
import type {
  CatalogCard,
  CatalogOption,
  CatalogResourcesIndex,
  CatalogSearchFilters,
  CatalogVocabularies,
} from '@/types/serializers'

type Filters = CatalogSearchFilters

// The props a search changes. The vocabularies arrive once, with the first page load.
const SEARCH_PROPS = [
  'filters',
  'results',
  'cards',
  'overview',
  'phrases',
  'sections',
  'groups',
  'facets',
  'total',
  'page',
  'pages',
]

// The facets with checkboxes, in the order of the rail. Those marked `own` fit one type only, and show
// when that type is chosen (Catalog::Taxonomy.filters).
const FACETS = [
  { key: 'type', title: 'Type' },
  { key: 'timing', title: 'Timing data' },
  { key: 'language', title: 'Language' },
  { key: 'work', title: 'Work', own: true },
  { key: 'use', title: 'Used for', own: true },
  { key: 'lines', title: 'Lines per page', own: true },
  { key: 'script', title: 'Script' },
  { key: 'rendering', title: 'Rendering', own: true },
  { key: 'granularity', title: 'Granularity' },
  { key: 'style', title: 'Style', own: true },
  { key: 'riwayah', title: 'Riwayah', own: true },
  { key: 'format', title: 'Format' },
  { key: 'status', title: 'Status' },
] as const
type FacetKey = (typeof FACETS)[number]['key']

// The names of a facet's values: of a vocabulary, which also orders them, or of the values themselves.
function optionsOf(key: FacetKey, vocabularies: CatalogVocabularies): CatalogOption[] | null {
  switch (key) {
    case 'type':
      return vocabularies.types
    case 'timing':
      return vocabularies.timings
    case 'script':
      return vocabularies.scriptFamilies
    case 'rendering':
      return vocabularies.renderings
    case 'granularity':
      return vocabularies.granularities
    case 'use':
      return vocabularies.fontUses
    case 'format':
      return vocabularies.formats
    case 'status':
      return vocabularies.statuses
    default:
      return null
  }
}

function nameOf(key: FacetKey, value: string, vocabularies: CatalogVocabularies) {
  switch (key) {
    case 'language':
      return vocabularies.languages.find((language) => language.key === value)?.name ?? value
    case 'work':
      return labelOf(vocabularies.works, value)
    case 'style':
      return labelOf(vocabularies.styles, value)
    case 'riwayah':
      return labelOf(vocabularies.riwayat, value)
    case 'lines':
      return `${value} lines`
    default:
      return labelOf(optionsOf(key, vocabularies) ?? [], value)
  }
}

// The query string of a search, without the values that are the defaults. A facet with one value holds
// it alone; the scripts were always a list.
function searchUrl(filters: Filters) {
  return catalogResources.index({
    query: {
      q: filters.q || null,
      category: filters.category,
      section: filters.section,
      ...Object.fromEntries(
        FACETS.map(({ key }) => [
          key,
          key === 'script' ? (filters.script.length > 0 ? filters.script : null) : facetQuery(filters[key]),
        ]),
      ),
      sort: filters.sort,
      page: filters.page > 1 ? filters.page : null,
      view: filters.view === 'grid' ? null : filters.view,
    },
  }).url
}

// Filter changes add a history entry, so Back undoes them; typing replaces the current entry.
function search(filters: Filters, { replace = false } = {}) {
  router.get(searchUrl(filters), {}, { only: SEARCH_PROPS, preserveState: true, preserveScroll: true, replace })
}

// /resources: the catalog. With nothing searched it is the overview, a few cards of each category;
// otherwise the cards of the search (Catalog::SearchQuery), a page at a time. Every filter, the query, the
// sort, the page and the view are in the query string, so each view is a link; the server searches and
// this page shows the cards, the facet counts and the controls.
export default function CatalogPage(props: CatalogResourcesIndex) {
  const { filters, results, cards, overview, phrases, sections, facets, total, page, pages, vocabularies } = props
  const { nav } = usePage().props
  const typed = useTypedQuery(filters.q, (q) => search({ ...filters, q, page: 1 }, { replace: true }))

  const apply = (patch: Partial<Filters>) => search({ ...filters, q: typed.flush(), page: 1, ...patch })
  const applyQuery = (q: string) => {
    typed.replace(q)
    apply({ q })
  }
  const toggle = (key: FacetKey, value: string) => apply({ [key]: toggled<string>(filters[key], value) })
  const clearAll = () => {
    typed.replace('')
    const none = Object.fromEntries(FACETS.map(({ key }) => [key, []]))
    search({ ...filters, q: '', category: null, section: null, ...none, page: 1 })
  }

  // With one type chosen, only the filters that fit it, and only those that still split the results; a
  // filter in use stays so it can be cleared.
  const chosenType =
    filters.type.length === 1 ? vocabularies.types.find(({ key }) => key === filters.type[0]) : undefined
  const railFacets: Facet[] = FACETS.flatMap((facet) => {
    const { key, title } = facet
    const chosen: string[] = filters[key]
    const counts = new Map(facets[key].map(({ value, count }) => [value, count]))
    // Values in vocabulary order, so checkboxes stay put as counts change; the others by count.
    const values = optionsOf(key, vocabularies)?.map((option) => option.key) ?? facets[key].map(({ value }) => value)
    const options: FacetOption[] = values
      .map((value) => ({
        value,
        label: nameOf(key, value, vocabularies),
        count: counts.get(value) ?? 0,
        checked: chosen.includes(value),
        category: key === 'type' ? vocabularies.types.find((type) => type.key === value)?.category.key : undefined,
      }))
      .filter((option) => option.count > 0 || option.checked)
    const fits = chosenType
      ? key === 'type' || (chosenType.filters as string[]).includes(key)
      : !('own' in facet && facet.own)
    if (chosen.length === 0 && (!fits || options.length <= (chosenType ? 1 : 0))) return []
    return [{ key, title, options, onToggle: (value: string) => toggle(key, value) }]
  })

  // The order without a sort of the page's own, which stands in the list for the sort of that name: for
  // recitations the finest timing first, within another type and for a search the most downloaded first.
  const defaultSort = filters.q ? 'popular' : chosenType && (chosenType.key === 'recitation' ? 'timing' : 'popular')
  const sortLabel = (key: string) => labelOf(vocabularies.sorts, key)

  const category = vocabularies.types.find((type) => type.category.key === filters.category)?.category
  const chips: Chip[] = [
    ...phraseChips(phrases, applyQuery),
    ...(filters.q && phrases.length === 0 ? [{ label: `“${filters.q}”`, remove: () => applyQuery('') }] : []),
    ...(category ? [{ label: category.label, remove: () => apply({ category: null }) }] : []),
    ...FACETS.flatMap(({ key }) =>
      (filters[key] as string[]).map((value) => ({
        label: nameOf(key, value, vocabularies),
        remove: () => toggle(key, value),
      })),
    ),
  ]

  // Cards of one type, or of the data tab, whose titles are their kinds, do not name their type.
  const oneType = filters.type.length === 1 || filters.section !== null
  const versions: CardVersion[] = results.map((result) => ({
    ...result,
    granularity: result.granularity && labelOf(vocabularies.granularities, result.granularity),
  }))
  const cardProps = {
    versions,
    labels: {
      statuses: vocabularies.statuses,
      timings: vocabularies.timings,
      types: oneType ? undefined : vocabularies.types,
    },
  }

  return (
    <SiteShell>
      <Container className="pt-6 sm:pt-12">
        <PageHeader
          title="Resources"
          count={total}
          description="Quran data for your app: audio, text, translations, fonts and more."
        />
        <div className="mt-4 mb-2 sm:mt-6 sm:mb-4">
          <CatalogSearch label="Search resources" query={typed.query} onChange={typed.setQuery} />
        </div>
        <CategoryTabs
          sections={sections}
          q={filters.q}
          current={filters.section ?? sections.find(({ type }) => type && type === chosenType?.key)?.key ?? null}
        />
      </Container>

      <Container className="grid gap-x-10 gap-y-4 pt-4 pb-10 sm:pt-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <FilterRail facets={railFacets} />

        <div className="flex min-w-0 flex-col gap-5">
          {/* A phone gets 44 px targets; from lg the filters are in the rail. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FilterDrawer facets={railFacets} applied={chips.length} total={total} onClear={clearAll} />
            <Select
              aria-label="Sort"
              icon={ArrowDownUpIcon}
              value={filters.sort === defaultSort ? '' : (filters.sort ?? '')}
              onChange={(event) => apply({ sort: (event.target.value || null) as Filters['sort'] })}
              className={sortSize}
            >
              <option value="">{defaultSort ? sortLabel(defaultSort) : 'Category'}</option>
              {vocabularies.sorts
                .filter(({ key }) => key !== defaultSort)
                .filter(({ key }) => key !== 'timing' || chosenType?.key === 'recitation' || filters.sort === key)
                .map((sort) => (
                  <option key={sort.key} value={sort.key}>
                    {sort.label}
                  </option>
                ))}
            </Select>
            {!overview && filters.section !== 'data' && (
              <Segmented
                label="View"
                className="ms-auto"
                value={filters.view}
                options={[
                  { value: 'list', label: 'List' },
                  { value: 'grid', label: 'Cards' },
                ]}
                onSelect={(view) => search({ ...filters, view })}
              />
            )}
          </div>

          <ActiveFilters chips={chips} onClear={clearAll} />

          {cards.length === 0 && (
            <EmptyState
              title="Nothing matches this search"
              description="Try fewer filters or another word, or tell us what you were looking for."
              action={
                chips.length > 0 && (
                  <Button variant="outline" onClick={clearAll}>
                    Clear all filters
                  </Button>
                )
              }
            />
          )}
          {overview ? (
            <Overview {...props} overview={overview} {...cardProps} />
          ) : (
            <Results {...props} {...cardProps} />
          )}

          <Pages
            page={page}
            pages={pages}
            link={(target) => ({
              href: searchUrl({ ...filters, page: target }),
              only: SEARCH_PROPS,
              preserveState: true,
            })}
          />

          <RequestCard link={nav.request} />
        </div>
      </Container>
    </SiteShell>
  )
}

type CardProps = Pick<React.ComponentProps<typeof CardGrid>, 'versions' | 'labels'>

// The few most downloaded cards of each category, under a heading that opens all of them.
function Overview({
  overview,
  sections,
  cards,
  ...cardProps
}: CatalogResourcesIndex & CardProps & { overview: NonNullable<CatalogResourcesIndex['overview']> }) {
  // A section's cards all have its type, so they need not name it.
  const labels = { ...cardProps.labels, types: undefined }
  return (
    <div className="flex flex-col gap-10">
      {overview.map((part, index) => {
        const section = sections.find(({ key }) => key === part.key)!
        const start = overview.slice(0, index).reduce((sum, { cards }) => sum + cards, 0)
        const picks: CatalogCard[] = cards.slice(start, start + part.cards)
        const href = section.type
          ? catalogType(section.type).url
          : catalogResources.index({ query: { section: section.key } }).url
        return (
          <section key={part.key} aria-labelledby={`section-${part.key}`} className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <ResourceIcon category={section.category} size="sm" />
              <h2 id={`section-${part.key}`} className="flex-1 text-lg font-medium tracking-tight">
                {section.label}
              </h2>
              <SeeAll href={href} count={part.total} label={section.label.toLowerCase()} />
            </div>
            <CardGrid overview label={section.label} cards={picks} versions={cardProps.versions} labels={labels} />
          </section>
        )
      })}
    </div>
  )
}

// A page of cards, under a heading for each category where no sort or query orders them.
function Results({ cards, groups, filters, ...cardProps }: CatalogResourcesIndex & CardProps) {
  const List = filters.view === 'list' ? VersionList : CardGrid
  const { versions, labels } = cardProps
  if (cards.length === 0) return null
  // The tabs already divide by category.
  if (!groups || filters.section) return <List label="Resources" cards={cards} versions={versions} labels={labels} />
  return groups.map(({ category, total }) => (
    <section key={category.key} className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <ResourceIcon category={category.key} variant="plain" size="sm" />
        <h2 className="text-lg font-medium tracking-tight">{category.label}</h2>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{total}</span>
      </div>
      <List
        label={category.label}
        cards={cards.filter((card) => card.category === category.key)}
        versions={versions}
        labels={labels}
      />
    </section>
  ))
}
