import { AppIcon } from '@/components/qul/app-icon'
import { AddToBundle, BundleToggle } from '@/components/qul/bundle'
import { EmptyState } from '@/components/qul/catalog'
import { CopyButton } from '@/components/qul/copy-button'
import { SchemaTable } from '@/components/qul/data'
import { CodeBlock, DocBody, DocContents, Playground } from '@/components/qul/docs'
import { ResourceIcon } from '@/components/qul/icons'
import { PageHeader } from '@/components/qul/page-header'
import { RequestButton, RequestCard } from '@/components/qul/request-dialog'
import { ResourceCard, type ResourceCardProps } from '@/components/qul/resource-card'
import { GoalCard, GoalIcon, KitCard, ResultCard } from '@/components/qul/start'
import { StatusBadge } from '@/components/qul/status-badge'
import { ToolCard } from '@/components/qul/tool-card'
import { Button } from '@/components/ui/button'
import { catalogPageProps, resourcePageProps } from '@/test/catalog'
import { tutorialDoc } from '@/test/content'
import { nav, requestsNav } from '@/test/shell'
import { homePageProps } from '@/test/site'
import { kitCard } from '@/test/start'
import type { SiteNavLink } from '@/types/serializers'

import type { CanvasGroup } from '../types'

// One sample record per component, from the test fixtures (no production data). Links are
// plain (inertia false) where the component allows it, so hovering a card prefetches nothing.

// No `preview`: CardPreview fetches its URL, and LayoutThumbnail loads mushaf fonts from the CDN.
const resource: ResourceCardProps = {
  title: 'Sahih International',
  href: '/resources/translation/1',
  inertia: false,
  category: 'translation',
  facts: ['Translation', 'English', 'Ayah by ayah'],
  summary: 'English translation of the Quran, ayah by ayah.',
  formats: ['JSON', 'SQLite'],
}

// Tafsir Ibn Kathir has no preview kind, so the card fetches nothing.
const result = catalogPageProps.results[1]

const tool: SiteNavLink = {
  label: 'Ayah audio segments',
  href: '/segments/ayah',
  description: 'Word timestamps, ayah by ayah.',
  category: 'audio',
  icon: 'timer',
  external: false,
  inertia: false,
}

const goals = ['reader', 'audio', 'study', 'learning', 'research', 'print']

export const cardGroups: CanvasGroup[] = [
  {
    id: 'resource-card-density',
    title: 'ResourceCard · density',
    columns: 2,
    slotWidth: 340,
    components: ['ResourceCard'],
    examples: (['default', 'compact'] as const).map((density) => ({
      id: density,
      label: density,
      render: () => <ResourceCard {...resource} density={density} />,
    })),
  },
  {
    id: 'resource-card-parts',
    title: 'ResourceCard · parts',
    columns: 3,
    slotWidth: 340,
    components: ['ResourceCard'],
    examples: [
      { id: 'text', label: 'text and formats', render: () => <ResourceCard {...resource} /> },
      {
        id: 'status',
        label: 'status',
        render: () => <ResourceCard {...resource} status={<StatusBadge status="beta" label="Beta" />} />,
      },
      {
        // Pressing it writes the `qul-bundle` key in this browser's localStorage, nothing else.
        id: 'bundle',
        label: 'bundleId (bundle toggle)',
        render: () => <ResourceCard {...resource} bundleId={1} />,
      },
    ],
  },
  {
    id: 'resource-card-muted',
    title: 'ResourceCard · muted',
    columns: 2,
    slotWidth: 340,
    components: ['ResourceCard'],
    examples: [
      // Without a preview, `muted` shows only on the compact card's icon.
      { id: 'not-muted', label: 'compact', render: () => <ResourceCard {...resource} density="compact" /> },
      { id: 'muted', label: 'compact, muted', render: () => <ResourceCard {...resource} density="compact" muted /> },
    ],
  },
  {
    id: 'result-card-density',
    title: 'ResultCard · density',
    columns: 2,
    slotWidth: 340,
    components: ['ResultCard'],
    examples: (['default', 'compact'] as const).map((density) => ({
      id: density,
      label: density,
      render: () => (
        <ResultCard result={result} vocabularies={catalogPageProps.vocabularies} density={density} inertia={false} />
      ),
    })),
  },
  {
    id: 'kit-card',
    title: 'KitCard · default',
    columns: 1,
    slotWidth: 340,
    components: ['KitCard'],
    examples: [{ id: 'default', label: 'two resources', render: () => <KitCard kit={kitCard} /> }],
  },
  {
    id: 'goal-card-goal',
    title: 'GoalCard · goal',
    columns: 2,
    slotWidth: 300,
    components: ['GoalCard'],
    examples: homePageProps.goals.map((goal) => ({
      id: goal.key,
      label: goal.key,
      render: () => <GoalCard goal={goal} href={`/start?goal=${goal.key}`} />,
    })),
  },
  {
    id: 'goal-icon-goal',
    title: 'GoalIcon · goal',
    columns: 6,
    slotWidth: 120,
    components: ['GoalIcon'],
    examples: goals.map((goal) => ({ id: goal, label: goal, render: () => <GoalIcon goal={goal} /> })),
  },
  {
    id: 'tool-card-category',
    title: 'ToolCard · category',
    columns: 2,
    slotWidth: 340,
    components: ['ToolCard'],
    examples: [
      { id: 'category', label: 'category audio', render: () => <ToolCard tool={tool} /> },
      { id: 'none', label: 'no category', render: () => <ToolCard tool={{ ...tool, category: null }} /> },
    ],
  },
  {
    // Initials only: icon images are QUL paths (/app-icons/…) the canvas origin does not serve.
    id: 'app-icon-size',
    title: 'AppIcon · size',
    columns: 2,
    slotWidth: 120,
    components: ['AppIcon'],
    examples: (['sm', 'md'] as const).map((size) => ({
      id: size,
      label: size,
      render: () => <AppIcon app={homePageProps.showcase[3]} size={size} />,
    })),
  },
  {
    id: 'empty-state-content',
    title: 'EmptyState · content',
    columns: 3,
    slotWidth: 340,
    components: ['EmptyState'],
    examples: [
      { id: 'title', label: 'title', render: () => <EmptyState title="Nothing matches this search" /> },
      {
        id: 'description',
        label: 'title, description',
        render: () => (
          <EmptyState title="Nothing matches this search" description="Try fewer filters or another word." />
        ),
      },
      {
        id: 'action',
        label: 'title, description, action',
        render: () => (
          <EmptyState
            title="Nothing matches this search"
            description="Try fewer filters or another word."
            action={<Button variant="outline">Continue</Button>}
          />
        ),
      },
    ],
  },
  {
    id: 'page-header-parts',
    title: 'PageHeader · parts',
    columns: 2,
    slotWidth: 720,
    components: ['PageHeader'],
    examples: [
      { id: 'title', label: 'title', render: () => <PageHeader title="Translations" /> },
      {
        id: 'breadcrumb',
        label: 'breadcrumb, title',
        render: () => (
          <PageHeader
            breadcrumb={[{ label: 'Resources', href: '/resources' }, { label: 'Translations' }]}
            title="Translations"
          />
        ),
      },
      {
        id: 'icon-count-description',
        label: 'icon, count, description',
        render: () => (
          <PageHeader
            icon={<ResourceIcon category="translation" size="xl" />}
            title="Translations"
            count={12}
            description="Ayah by ayah and word by word translations in many languages."
          />
        ),
      },
      {
        id: 'actions',
        label: 'actions',
        render: () => (
          <PageHeader
            title="Translations"
            actions={
              <Button variant="outline" asChild>
                <a href="/docs/resource-translations">Continue</a>
              </Button>
            }
          />
        ),
      },
    ],
  },
  {
    id: 'request-card-link',
    title: 'RequestCard · link',
    columns: 2,
    slotWidth: 560,
    components: ['RequestCard'],
    examples: [
      { id: 'external', label: 'GitHub issue form', render: () => <RequestCard link={nav.request} /> },
      { id: 'in-app', label: 'in-app (requests group)', render: () => <RequestCard link={requestsNav.request} /> },
    ],
  },
  {
    id: 'request-button-variant',
    title: 'RequestButton · variant',
    columns: 2,
    slotWidth: 240,
    components: ['RequestButton'],
    examples: (['outline', 'default'] as const).map((variant) => ({
      id: variant,
      label: variant,
      render: () => <RequestButton link={nav.request} variant={variant} />,
    })),
  },
  {
    // Without the shell's request dialog, the in-app link is a plain Inertia link to /requests.
    id: 'request-button-link',
    title: 'RequestButton · link',
    columns: 2,
    slotWidth: 240,
    components: ['RequestButton'],
    examples: [
      { id: 'external', label: 'GitHub issue form', render: () => <RequestButton link={nav.request} /> },
      { id: 'in-app', label: 'in-app (requests group)', render: () => <RequestButton link={requestsNav.request} /> },
    ],
  },
  {
    // Writes only the `qul-bundle` key in this browser's localStorage.
    id: 'bundle-control',
    title: 'Bundle control · component',
    columns: 2,
    slotWidth: 240,
    components: ['BundleToggle', 'AddToBundle'],
    examples: [
      { id: 'toggle', label: 'BundleToggle', render: () => <BundleToggle id={1} name="Sahih International" /> },
      { id: 'add', label: 'AddToBundle', render: () => <AddToBundle ids={[1]} /> },
    ],
  },
  {
    // Pressing it writes to this browser's clipboard, then shows "Copied" for a moment.
    id: 'copy-button',
    title: 'CopyButton · default',
    columns: 1,
    slotWidth: 160,
    components: ['CopyButton'],
    examples: [{ id: 'default', label: 'idle', render: () => <CopyButton text={() => 'bin/rails server'} /> }],
  },
  {
    id: 'code-block-label',
    title: 'CodeBlock · label',
    columns: 2,
    slotWidth: 420,
    components: ['CodeBlock'],
    examples: [
      { id: 'label', label: 'label="Shell"', render: () => <CodeBlock label="Shell" code="bin/rails server" /> },
      { id: 'none', label: 'label={null}', render: () => <CodeBlock label={null} code="bin/rails server" /> },
    ],
  },
  {
    // visitLinks off: links in the body stay plain links for the canvas to handle.
    id: 'doc-body',
    title: 'DocBody · segments',
    columns: 1,
    slotWidth: 720,
    components: ['DocBody'],
    examples: [
      {
        id: 'tutorial',
        label: 'html, code and playground',
        render: () => <DocBody segments={tutorialDoc.segments} visitLinks={false} />,
      },
    ],
  },
  {
    // Runs the code in a sandboxed iframe (srcdoc, scripts only); the tutorial's sample code makes no request.
    id: 'playground',
    title: 'Playground · default',
    columns: 1,
    slotWidth: 720,
    components: ['Playground'],
    examples: [
      { id: 'default', label: 'editable code', render: () => <Playground code={tutorialDoc.segments[3].code ?? ''} /> },
    ],
  },
  {
    id: 'doc-contents',
    title: 'DocContents · default',
    columns: 1,
    slotWidth: 240,
    components: ['DocContents'],
    examples: [{ id: 'default', label: 'headings', render: () => <DocContents contents={tutorialDoc.contents} /> }],
  },
  {
    // No page uses SchemaTable yet.
    id: 'schema-table',
    title: 'SchemaTable · default',
    columns: 1,
    slotWidth: 720,
    components: ['SchemaTable'],
    examples: [
      { id: 'default', label: 'SQLite columns', render: () => <SchemaTable schema={resourcePageProps.schemas[0]} /> },
    ],
  },
]
