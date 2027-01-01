import { Deferred, Link, router, usePage } from '@inertiajs/react'
import { FlagIcon } from 'lucide-react'
import * as React from 'react'
import { toast } from 'sonner'

import { Container, SiteShell } from '@/components/layout'
import type { PreviewNavigation, PreviewQuery } from '@/components/previews/navigation'
import { Preview } from '@/components/previews/preview'
import { BundleToggle } from '@/components/qul/bundle'
import { CodeBlock, DocBody } from '@/components/qul/docs'
import { AgentPrompt } from '@/components/qul/agent-prompt'
import { DownloadPanel, WorksWith } from '@/components/qul/download-panel'
import { ResourceIcon } from '@/components/qul/icons'
import { LicenceTab } from '@/components/qul/licence'
import { PageHeader } from '@/components/qul/page-header'
import { StatusBadge } from '@/components/qul/status-badge'
import { Skeleton } from '@/components/ui/misc'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { catalogDownload, catalogResource, catalogType, newUserSession, catalogResources } from '@/routes'
import type { CatalogResourcesShow } from '@/types/serializers'

type Tab = CatalogResourcesShow['tab']

const TAB_LABELS: Record<Tab, string> = {
  data: 'Data',
  docs: 'Docs',
  licence: 'Licence',
  changelog: 'Changelog',
}

// The notice the old pages showed with translations and tafsirs (resources/_content_notice).
const CONTENT_NOTICES: Partial<Record<string, string>> = {
  translation:
    "No translation of the Qur'an can fully capture its deeper meanings, and translations may have limitations based on the translator's understanding. Please use these translations as references, not definitive interpretations.",
  tafsir:
    "No tafsir can fully capture the Qur'an's deeper meanings, and each one is limited by its author's understanding. Please use this tafsir as a reference, not a definitive interpretation.",
}

function ContentNotice({ type, issueUrl }: { type: string; issueUrl: string }) {
  const notice = CONTENT_NOTICES[type]
  if (!notice) return null

  return (
    <aside
      aria-label="Important notice"
      className="flex max-w-prose flex-col gap-2 rounded-xl bg-secondary p-4 text-sm"
    >
      <p className="font-medium">Important notice</p>
      <p>
        The information on this page comes from external sources and may contain errors. While we aim for accuracy, we
        cannot guarantee all content is complete or correct. {notice}
      </p>
      <p>
        If you find a problem with this resource,{' '}
        <a href={issueUrl} target="_blank" rel="noopener" className="font-medium underline underline-offset-2">
          please report it to us
        </a>
        . Your feedback helps us improve the quality and accuracy of the Quranic content.
      </p>
    </aside>
  )
}

// The preview's keys in the query string (Previews::QUERY_KEYS).
const PREVIEW_KEYS = ['page', 'surah', 'from', 'to', 'view'] as const

function previewQuery(url: string): PreviewQuery {
  const params = new URL(url, 'http://localhost').searchParams
  return Object.fromEntries(PREVIEW_KEYS.flatMap((key) => (params.has(key) ? [[key, params.get(key) ?? '']] : [])))
}

// The URL of the page with a tab open (Data, the default, has no `?tab=`) and the preview's own keys.
function pageUrl(resource: CatalogResourcesShow['resource'], tab: Tab, query: PreviewQuery) {
  return catalogResource(
    { type: resource.type, slug: resource.toParam },
    { query: tab === 'data' ? query : { tab, ...query } },
  ).url
}

// The top of the Data tab: the facts, then the fields the format doc lists (names only; the Docs
// tab describes them), or its first example when it lists none.
function DataOverview({
  props,
  openDocs,
}: {
  props: Pick<CatalogResourcesShow, 'facts' | 'schemas' | 'codeSample' | 'formatGuide' | 'guidePath' | 'type'>
  openDocs: () => void
}) {
  const { facts, schemas, codeSample, formatGuide, guidePath, type } = props

  return (
    <section aria-label="Overview" className="flex flex-col gap-4 rounded-xl bg-card p-5 text-sm shadow-xs">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="break-words">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {schemas.length > 0 ? (
        <dl aria-label="Fields" className="flex flex-col gap-2 border-t pt-4">
          {schemas.map((schema, index) => (
            <div key={index} className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{schema.name ?? 'Fields'}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {schema.columns.map((column, at) => (
                  <code key={at} className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[13px]">
                    {column.name}
                  </code>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        codeSample && (
          <section aria-label="Example" className="flex flex-col gap-2 border-t pt-4 [&_pre]:max-h-72">
            <h2 className="text-muted-foreground">Example</h2>
            <CodeBlock label={codeSample.label} code={codeSample.code ?? ''} />
          </section>
        )
      )}
      <p className="border-t pt-4">
        {formatGuide ? (
          <>
            The{' '}
            <button type="button" onClick={openDocs} className="underline underline-offset-2">
              Docs tab
            </button>{' '}
            describes every field, with examples.
          </>
        ) : (
          <span className="text-muted-foreground">There is no format guide for this resource yet.</span>
        )}
        {guidePath && (
          <>
            {' '}
            How the files are laid out and how to use them:{' '}
            <a href={guidePath} className="underline underline-offset-2">
              the {type.label.toLowerCase()} guide
            </a>
            .
          </>
        )}
      </p>
    </section>
  )
}

// The other form of a recitation: under a gapless one its ayah by ayah clips, and on a page of clips the
// gapless recording they are of.
function RecitationForms({ clips, gapless }: Pick<CatalogResourcesShow, 'clips' | 'gapless'>) {
  const href = ({ type, toParam }: { type: string; toParam: string }) => catalogResource({ type, slug: toParam }).url
  if (gapless)
    return (
      <p className="text-sm text-muted-foreground">
        These are the ayah by ayah clips of{' '}
        <Link href={href(gapless)} className="text-foreground underline underline-offset-2">
          {gapless.name}
        </Link>
        , the gapless recording, which has the current timings.
      </p>
    )
  if (clips.length === 0) return null

  return (
    <section aria-labelledby="clips" className="flex flex-col gap-2 border-t pt-5 text-sm">
      <h2 id="clips" className="font-medium">
        Ayah by ayah clips
      </h2>
      <p className="max-w-prose text-muted-foreground">
        For repeating one ayah or cutting a clip, this recitation also comes as one file for each ayah. Those files keep
        their own legacy timings, with no letters.
      </p>
      <ul className="flex flex-col">
        {clips.map((clip) => (
          <li key={clip.id} className="flex items-center justify-between gap-3 py-1">
            <Link href={href(clip)} className="min-w-0 underline underline-offset-2">
              {clip.name}
            </Link>
            <BundleToggle id={clip.id} name={clip.name} />
          </li>
        ))}
      </ul>
    </section>
  )
}

// /resources/:type/:slug: one resource with its files and download control, what it works with,
// and the Data, Docs, Licence and Changelog tabs. The open tab is `?tab=` (none for Data, the
// overview and preview). Docs is the type's format doc; without one there is no Docs tab.
export default function ResourcePage(props: CatalogResourcesShow) {
  const { resource, type, statuses, files, worksWith, changelog, licence, release, formatGuide, tab } = props
  const { url, props: shared } = usePage()

  const tabs: Tab[] = [
    'data',
    ...(formatGuide ? (['docs'] as const) : []),
    'licence',
    ...(changelog.length > 0 ? (['changelog'] as const) : []),
  ]
  const statusLabel = statuses.find((status) => status.key === resource.status)?.label ?? resource.status

  // The download sign-in returned for (`?download=<file id>`) runs in a hidden frame, so the
  // page stays. The frame lives in state for as long as the page stays mounted; the parameter
  // leaves the URL and the props (so the history entry), so neither a reload nor Back after
  // leaving the page downloads again.
  const [started] = React.useState(props.download)
  const startedFile = started === null ? undefined : files.find((file) => file.id === started)
  React.useEffect(() => {
    if (props.download === null) return
    router.replace({
      url: pageUrl(resource, tab, previewQuery(url)),
      props: (current) => ({ ...current, download: null }),
      preserveState: true,
      preserveScroll: true,
    })
  }, [props.download, resource, tab, url])
  const startedName = startedFile?.name
  React.useEffect(() => {
    if (startedName) toast.success(`Your download of ${startedName} has started.`, { id: 'download-started' })
  }, [startedName])
  const signInHref = shared.auth.user ? null : newUserSession({ query: { user_return_to: url } }).url

  function selectTab(value: string) {
    const next = value as Tab
    router.push({
      url: pageUrl(resource, next, previewQuery(url)),
      props: (current) => ({ ...current, tab: next }),
      preserveState: true,
      preserveScroll: true,
    })
  }

  // Preview pages and ranges reload the preview prop alone; the URL holds the page shown.
  const [previewLoading, setPreviewLoading] = React.useState(false)
  const navigation: PreviewNavigation = {
    navigate(query) {
      router.get(
        pageUrl(resource, 'data', query),
        {},
        {
          only: ['preview'],
          preserveState: true,
          preserveScroll: true,
          onStart: () => setPreviewLoading(true),
          onFinish: () => setPreviewLoading(false),
        },
      )
    },
    showView(view, query) {
      router.push({
        url: pageUrl(resource, 'data', query),
        props: (current) => ({
          ...current,
          preview: props.preview?.kind === 'font' ? { ...props.preview, view } : props.preview,
        }),
        preserveState: true,
        preserveScroll: true,
      })
    },
    loading: previewLoading,
  }

  return (
    <SiteShell>
      <Container className="pt-10 pb-2 sm:pt-12">
        <PageHeader
          breadcrumb={[
            { label: 'Resources', href: catalogResources.index().url },
            { label: type.title, href: catalogType(type.key).url },
          ]}
          // No leading icon: the eyebrow shows the type's icon, and the title takes the full width.
          eyebrow={
            <>
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <ResourceIcon category={type.category.key} size="sm" />
                {type.label}
              </span>
              <span className="inline-flex items-center gap-1">
                <StatusBadge
                  status={resource.status}
                  label={statusLabel}
                  supersededBy={
                    resource.supersededBy && {
                      name: resource.supersededBy.name,
                      href: catalogResource({ type: resource.supersededBy.type, slug: resource.supersededBy.toParam })
                        .url,
                    }
                  }
                />
              </span>
              {resource.scriptFamily && <span>{resource.scriptFamily}</span>}
              {!props.canDownload && <span className="text-warning">View only</span>}
            </>
          }
          title={resource.name}
          description={resource.summary}
        />
      </Container>

      <Container className="grid gap-10 py-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Tabs value={tab} onValueChange={selectTab} className="min-w-0">
          {/* No overflow on the list: the triggers' underline overlaps its bottom border by a pixel,
              which a scroll container shows as a scroll bar. Four short tabs fit at 320px. */}
          <TabsList variant="line">
            {tabs.map((key) => (
              <TabsTrigger key={key} value={key}>
                {TAB_LABELS[key]}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="data" className="flex flex-col gap-6 pt-6">
            {resource.info && (
              <div
                className="max-w-prose text-pretty [&_a]:underline [&_li]:ms-5 [&_ol]:list-decimal [&_p]:mb-3 [&_ul]:list-disc"
                dangerouslySetInnerHTML={{ __html: resource.info }}
              />
            )}
            {props.gapless && <RecitationForms clips={[]} gapless={props.gapless} />}
            <DataOverview props={props} openDocs={() => selectTab('docs')} />
            <Deferred data="preview" fallback={<Skeleton className="h-64 rounded-xl" />}>
              <Preview preview={props.preview} navigation={navigation} />
            </Deferred>
            {!props.gapless && <RecitationForms clips={props.clips} gapless={null} />}
            <ContentNotice type={resource.type} issueUrl={props.issueUrl} />
          </TabsContent>

          {formatGuide && (
            <TabsContent value="docs" className="pt-6">
              <DocBody segments={formatGuide} />
            </TabsContent>
          )}

          <TabsContent value="licence" className="pt-6">
            <LicenceTab
              licence={licence}
              attribution={props.attribution}
              source={props.source}
              restriction={props.restriction}
              issueUrl={props.issueUrl}
            />
          </TabsContent>

          {changelog.length > 0 && (
            <TabsContent value="changelog" className="pt-6">
              <ol aria-label="Changelog" className="flex flex-col gap-5 border-s ps-5 text-sm">
                {changelog.map((change) => (
                  <li key={change.id} className="flex flex-col gap-1">
                    <span className="text-muted-foreground">{change.date}</span>
                    <a href={change.path} className="font-medium hover:underline">
                      {change.title}
                    </a>
                    <p className="text-muted-foreground">{change.excerpt}</p>
                  </li>
                ))}
              </ol>
            </TabsContent>
          )}
        </Tabs>

        <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
          {startedFile && (
            <iframe
              hidden
              title={`Download of ${startedFile.name}`}
              src={catalogDownload({ type: resource.type, slug: resource.toParam, fileId: startedFile.id }).url}
            />
          )}
          <DownloadPanel
            id={resource.id}
            type={resource.type}
            slug={resource.toParam}
            files={files}
            canDownload={props.canDownload}
            restriction={props.restriction}
            downloadMode={props.downloadMode}
            signInHref={signInHref}
            facts={[
              { label: 'Licence', value: licence ? licence.name : 'Not yet confirmed' },
              ...(release.version ? [{ label: 'Version', value: release.version }] : []),
              ...(release.updatedOn ? [{ label: 'Updated', value: release.updatedOn }] : []),
            ]}
          />
          {/* A restricted resource, or one with no files, cannot be downloaded, so no agent or CLI is pointed at it. */}
          {!props.restriction && files.length > 0 && (
            <AgentPrompt
              task={`add the QUL resource ${resource.name} (${resource.toParam}) to this project.`}
              command={`qul add ${resource.toParam}`}
            />
          )}
          <WorksWith groups={worksWith} />
          <a
            href={props.issueUrl}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 self-center text-xs text-muted-foreground hover:text-foreground"
          >
            <FlagIcon className="size-3.5" aria-hidden="true" /> Report an issue with this resource
          </a>
        </div>
      </Container>
    </SiteShell>
  )
}
