import * as React from 'react'

import { ResourceIcon } from '@/components/qul/icons'
import { cn } from '@/lib/utils'
import { catalogResourcePreview } from '@/routes'
import type {
  CatalogCategory,
  CatalogSearchResult,
  PreviewsCardFont,
  PreviewsCardLayout,
  PreviewsCardRecitation,
  PreviewsCardRecords,
  PreviewsCardScript,
  PreviewsCardText,
} from '@/types/serializers'

import { FontFaces, type FontStatus, previewFonts, REVEAL, usePreviewFonts, type PreviewFonts } from './fonts'
import { MushafLine, pageFonts } from './mushaf-page'
import { RecitationCard, type RecitationControls } from './recitation-card'
import { AyahText } from './script-preview'
import { Html, localeClass, nastaliq } from './text-preview'

export type CardPreviewKind = NonNullable<CatalogSearchResult['previewKind']>
type CardPreviewData =
  | PreviewsCardLayout
  | PreviewsCardRecitation
  | PreviewsCardScript
  | PreviewsCardFont
  | PreviewsCardText
  | PreviewsCardRecords

type State = { status: 'pending' | 'failed' } | { status: 'loaded'; data: CardPreviewData }

// The fonts a card's preview draws in.
function cardFonts(data: CardPreviewData): PreviewFonts {
  switch (data.kind) {
    case 'layout':
      return previewFonts(pageFonts(data.page))
    case 'script':
      return previewFonts(data.fonts)
    case 'font':
      return previewFonts([data.font])
    case 'text':
      return previewFonts([], data.entry.ayahs.map((ayah) => ayah.text).join(' '))
    case 'recitation':
      return previewFonts(data.hafs && data.font ? [data.font] : [])
    case 'records':
      return previewFonts(
        [],
        data.records
          .map((record) => record.arabic ?? '')
          .join(' ')
          .trim(),
      )
  }
}

// The well's height per kind, the same while loading and once loaded, so cards keep their size.
const HEIGHT: Record<CardPreviewKind, string> = {
  layout: 'h-56',
  recitation: 'h-42',
  script: 'h-22',
  font: 'h-15',
  text: 'h-32',
  records: 'h-28',
}
// In a row of the list, where the row names the version: the sample alone.
const ROW_HEIGHT: Partial<Record<CardPreviewKind, string>> = { script: 'h-11', text: 'h-11' }

// How far outside the viewport a card starts loading its preview.
const ROOT_MARGIN = '200px'

// True from the first time the element comes near the viewport. On the server and before
// hydration it is false, so the server renders the empty well.
function useSeen(ref: React.RefObject<HTMLElement | null>) {
  const [seen, setSeen] = React.useState(false)

  React.useEffect(() => {
    const element = ref.current
    if (!element || seen) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true)
      },
      { rootMargin: ROOT_MARGIN },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, seen])

  return seen
}

// Palette rules with the same name do not merge per family: the last one wins. Each card names
// its own palette, so V4 Tajweed cards on one page keep their colours.
function usePaletteName() {
  return `--qul-v4-card-${React.useId().replace(/[^\w-]/g, '')}`
}

// A layout's page. `className` sets the page's type size (and so its size) and colours.
export function LayoutThumbnail(props: { preview: PreviewsCardLayout; className?: string }) {
  return (
    <div className="flex h-full justify-center overflow-hidden">
      <LayoutPage {...props} />
    </div>
  )
}

function LayoutPage({ preview, className }: { preview: PreviewsCardLayout; className?: string }) {
  const { page } = preview
  const v4 = page.textFont !== null && page.fontCode === 'v4-tajweed'
  const palette = usePaletteName()
  return (
    <>
      <FontFaces fonts={[]} palette={v4 && page.textFont ? [page.textFont] : []} paletteName={palette} />
      <div
        dir="rtl"
        className={cn(
          'h-max w-max rounded-sm bg-white px-3 py-2 text-[9px] leading-[1.85] text-black shadow-xs',
          className,
        )}
        style={{
          fontFamily: page.textFont ? `'${page.textFont.family}'` : undefined,
          fontPalette: v4 ? palette : undefined,
        }}
      >
        {page.lines.map((line) => (
          <MushafLine key={line.number} line={line} fonts={page} />
        ))}
      </div>
    </>
  )
}

// Draws one thing of any size as large as the well allows, in its middle. The well shows only in the
// browser, once its fonts are in, so the measure is made before the first paint.
function Fit({ children }: { children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null)
  const content = React.useRef<HTMLDivElement>(null)

  React.useLayoutEffect(() => {
    const fit = () => {
      const { offsetWidth: width, offsetHeight: height } = content.current!
      if (!width || !height) return
      const scale = Math.min(box.current!.clientWidth / width, box.current!.clientHeight / height)
      content.current!.style.transform = `translate(-50%, -50%) scale(${scale})`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} className="relative h-full overflow-hidden">
      <div ref={content} className="absolute top-1/2 left-1/2 w-max">
        {children}
      </div>
    </div>
  )
}

// What the sample is, over it: the ayah, and whose version it is.
function Caption({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 h-4.5 truncate text-xs text-muted-foreground">{children}</p>
}

function ScriptLine({ preview, row }: { preview: PreviewsCardScript; row: boolean }) {
  const v4 = preview.fontCode === 'v4-tajweed'
  const palette = usePaletteName()
  return (
    <>
      <FontFaces fonts={[]} palette={v4 ? preview.fonts : []} paletteName={palette} />
      {!row && (
        <Caption>
          Ayah {preview.ayah.key}
          {preview.riwayah && ` in the ${preview.riwayah} numbering`}
        </Caption>
      )}
      <p
        dir="rtl"
        lang="ar"
        className={cn(
          'flex items-center overflow-hidden text-[28px] leading-[2] tracking-normal whitespace-pre',
          row ? 'h-11' : 'h-16',
          preview.rendering === 'html' && 'tajweed',
          preview.rendering === 'image' && '[&_img]:h-8 dark:[&_img]:invert',
        )}
        style={{ fontPalette: v4 ? palette : undefined }}
      >
        <AyahText ayah={preview.ayah} rendering={preview.rendering} />
      </p>
    </>
  )
}

// A line in the font, as large as the well allows: the start of its sample, or a line of page 1 in a page
// font's file. A glyph font draws some signs as ligatures, which letter spacing would break.
function FontLine({ preview }: { preview: PreviewsCardFont }) {
  const { font } = preview
  const v4 = preview.fontCode === 'v4-tajweed'
  const palette = usePaletteName()
  return (
    <>
      <FontFaces fonts={[]} palette={v4 ? [font] : []} paletteName={palette} />
      <Fit>
        <p
          dir="rtl"
          className="px-1 text-2xl leading-[1.8] tracking-normal whitespace-nowrap"
          style={{ fontFamily: `'${font.family}'`, fontPalette: v4 ? palette : undefined }}
        >
          {preview.text}
        </p>
      </Fit>
    </>
  )
}

// An ayah in a translation or transliteration under the Arabic it renders; a tafsir, which is longer,
// and a row of the list show the text alone.
function TextAyah({ preview, row }: { preview: PreviewsCardText; row: boolean }) {
  const { entry, locale } = preview
  const category = React.useContext(cardCategory)
  const alone = row || category === 'tafsir'
  const wordByWord = preview.granularity === 'word'
  const tall = nastaliq(locale)
  // A Nastaliq line is taller, so fewer of them fill the same space.
  const lines = row
    ? tall
      ? 'line-clamp-1'
      : 'line-clamp-2'
    : alone
      ? tall
        ? 'line-clamp-2'
        : 'line-clamp-4'
      : 'line-clamp-2'
  const textClass = cn('text-sm leading-[22px]', lines)
  return (
    <div className={cn('flex h-full flex-col overflow-hidden', row && 'justify-center')}>
      {!row && <Caption>Ayah {entry.ayahs.map((ayah) => ayah.key).join(', ')}</Caption>}
      {!alone && (
        <p dir="rtl" lang="ar" className="mb-1 h-10 shrink-0 truncate font-arabic text-xl leading-10 tracking-normal">
          {entry.ayahs.map((ayah) => ayah.text).join(' ')}
        </p>
      )}
      {wordByWord ? (
        <p lang={locale.code} dir={locale.direction} className={localeClass(locale, textClass)}>
          {entry.words.map((word) => word.text).join(' · ')}
        </p>
      ) : (
        entry.text !== null && <Html html={entry.text} locale={locale} className={textClass} />
      )}
    </div>
  )
}

// The first records of a dataset, one to a row: its key, then its Arabic and tag, or its text.
function RecordRows({ preview }: { preview: PreviewsCardRecords }) {
  const { records, locale } = preview
  return (
    <ul className="flex h-full flex-col divide-y overflow-hidden text-sm">
      {records.map((record) => (
        <li key={record.key} className="flex min-h-0 items-baseline gap-4 py-1.5 first:pt-0">
          <span className="max-w-2/5 shrink-0 truncate font-medium">{record.label}</span>
          {record.arabic ? (
            <span
              dir="rtl"
              lang="ar"
              className="min-w-0 flex-1 truncate font-arabic text-base leading-6 tracking-normal"
            >
              {record.arabic}
              {record.tag && <span className="ms-4 text-muted-foreground">{record.tag}</span>}
            </span>
          ) : (
            <span
              lang={locale.code}
              dir={locale.direction}
              className={cn('min-w-0 flex-1 text-muted-foreground', records.length === 1 ? 'line-clamp-4' : 'truncate')}
            >
              {record.text ?? record.tag}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function Body({ data, row, controls }: { data: CardPreviewData; row: boolean; controls?: RecitationControls }) {
  switch (data.kind) {
    case 'layout':
      return (
        <Fit>
          <LayoutPage preview={data} className="text-[16px]" />
        </Fit>
      )
    case 'recitation':
      return <RecitationCard preview={data} controls={controls} />
    case 'script':
      return <ScriptLine preview={data} row={row} />
    case 'font':
      return <FontLine preview={data} />
    case 'text':
      return <TextAyah preview={data} row={row} />
    case 'records':
      return <RecordRows preview={data} />
  }
}

// The category of the card around a preview (ResourceCard), for the type icon of NoPreview.
export const cardCategory = React.createContext<CatalogCategory['key'] | null>(null)

// What the well shows: waiting (not near the viewport yet), loading (the preview or its fonts),
// loaded, or empty (no preview).
function wellState(state: State, fonts: FontStatus, seen: boolean) {
  if (state.status === 'failed' || fonts === 'failed') return 'empty'
  if (state.status === 'loaded' && fonts === 'loaded') return 'loaded'
  return seen ? 'loading' : 'waiting'
}

// Stands in for a preview that cannot be shown, in the well's place and size, so the card lines
// up with the cards beside it.
function NoPreview() {
  const category = React.useContext(cardCategory)
  return (
    <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
      {category && <ResourceIcon category={category} variant="plain" />}
      No preview
    </div>
  )
}

// The URL a card fetches its preview from. Its `v` (Previews::Card.version) changes with the
// resource, its content row and the build, so a shared cache may keep the answer.
export function cardPreviewUrl(card: { type: string; toParam: string; previewVersion: string | null }) {
  return catalogResourcePreview({ type: card.type, slug: card.toParam }, { query: { v: card.previewVersion } }).url
}

// A resource card's preview (Previews::Card), fetched from `url` once the card comes near the
// viewport, so the catalog's first response, and the fonts and audio of cards never scrolled to,
// cost nothing. The fonts it draws in load as soon as it arrives. Until they have all loaded the
// well is a skeleton of its final size; then the whole preview shows at once. When the preview or
// one of its fonts cannot be loaded the well says so, at the same size. The well's width comes
// from the card, never from its content (`contain-inline-size`): a line that does not wrap (an
// ayah run, a font line, a page) is cut at the edge instead of widening the card's grid track and
// the page.
export function CardPreview({
  kind,
  url,
  row = false,
  controls,
  className,
}: {
  kind: CardPreviewKind
  url: string
  /** In a row of the list: a low well with the sample alone */
  row?: boolean
  /** For a recitation whose play buttons are outside the well */
  controls?: RecitationControls
  className?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  // A press that asks to play does not wait for the well to come on screen.
  const seen = useSeen(ref) || Boolean(controls?.autoPlay)
  const [state, setState] = React.useState<State>({ status: 'pending' })
  const data = state.status === 'loaded' ? state.data : null
  const fonts = usePreviewFonts(React.useMemo(() => data && cardFonts(data), [data]))

  React.useEffect(() => {
    if (!seen) return
    const controller = new AbortController()
    fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Preview ${response.status}`)
        return response.json() as Promise<CardPreviewData>
      })
      .then((data) => setState(data.kind === kind ? { status: 'loaded', data } : { status: 'failed' }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'failed' })
      })
    return () => controller.abort()
  }, [seen, url, kind])

  const well = wellState(state, fonts, seen)

  return (
    <div
      ref={ref}
      className={cn(
        'overflow-hidden rounded-lg bg-surface contain-inline-size',
        kind === 'layout' ? 'p-2' : row ? 'px-3.5 py-1.5' : 'px-3.5 py-3',
        (well === 'waiting' || well === 'loading') && 'motion-safe:animate-pulse',
        className,
      )}
      data-testid="card-preview"
      data-kind={kind}
      data-state={well}
      aria-busy={well === 'waiting' || well === 'loading'}
    >
      <div className={(row && ROW_HEIGHT[kind]) || HEIGHT[kind]}>
        {well === 'empty' && <NoPreview />}
        {well === 'loaded' && data && (
          <div className={cn('h-full', REVEAL)}>
            <Body data={data} row={row} controls={controls} />
          </div>
        )}
      </div>
    </div>
  )
}
