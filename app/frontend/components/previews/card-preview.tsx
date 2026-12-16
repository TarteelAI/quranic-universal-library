import { PauseIcon, PlayIcon } from 'lucide-react'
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
  PreviewsCardScript,
  PreviewsCardText,
} from '@/types/serializers'

import { FontFaces, type FontStatus, previewFonts, REVEAL, usePreviewFonts, type PreviewFonts } from './fonts'
import { MushafLine, pageFonts } from './mushaf-page'
import { AyahText } from './script-preview'
import { Html, localeClass, nastaliq } from './text-preview'

export type CardPreviewKind = NonNullable<CatalogSearchResult['previewKind']>
type CardPreviewData =
  | PreviewsCardLayout
  | PreviewsCardRecitation
  | PreviewsCardScript
  | PreviewsCardFont
  | PreviewsCardText

type State = { status: 'pending' | 'failed' } | { status: 'loaded'; data: CardPreviewData }

// The fonts a card's preview draws in (the recitation card's text is the interface's).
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
      return previewFonts([])
  }
}

// The well's height per kind, the same while loading and once loaded, so cards keep their size.
const HEIGHT: Record<CardPreviewKind, string> = {
  layout: 'h-40',
  recitation: 'h-14',
  script: 'h-14',
  font: 'h-14',
  text: 'h-28',
}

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
export function LayoutThumbnail({ preview, className }: { preview: PreviewsCardLayout; className?: string }) {
  const { page } = preview
  const v4 = page.textFont !== null && page.fontCode === 'v4-tajweed'
  const palette = usePaletteName()
  return (
    <div className="flex h-full justify-center overflow-hidden">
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
    </div>
  )
}

// A play button over the card's link. The <audio> element gets its source only when the
// listener presses play, so nothing is downloaded before that. An ayah-by-ayah recitation has
// one track per ayah, played one after the other.
function RecitationControl({ preview }: { preview: PreviewsCardRecitation }) {
  const audio = React.useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = React.useState(false)
  const track = React.useRef(0)

  function toggle() {
    const element = audio.current!
    if (playing) {
      element.pause()
    } else {
      if (!element.getAttribute('src')) element.src = preview.tracks[track.current]
      void element.play()
    }
  }

  function next() {
    const element = audio.current!
    track.current = (track.current + 1) % preview.tracks.length
    element.src = preview.tracks[track.current]
    if (track.current === 0) setPlaying(false)
    else void element.play()
  }

  return (
    <div className="flex h-full items-center gap-3">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause' : `Play Surah ${preview.surah.name}`}
        className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-transform hover:scale-105 [&_svg]:size-4 [&_svg]:fill-current"
      >
        {playing ? <PauseIcon /> : <PlayIcon className="ms-0.5" />}
      </button>
      <div className="min-w-0 text-sm">
        <p className="truncate font-medium">Surah {preview.surah.name}</p>
        <p className="text-xs text-muted-foreground">
          {preview.surah.versesCount} ayahs
          {preview.granularity === 'ayah' ? ' · one file per ayah' : preview.highlights && ' · ayah timings'}
        </p>
      </div>
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={next}
      />
    </div>
  )
}

function ScriptLine({ preview }: { preview: PreviewsCardScript }) {
  const v4 = preview.fontCode === 'v4-tajweed'
  const palette = usePaletteName()
  return (
    <>
      <FontFaces fonts={[]} palette={v4 ? preview.fonts : []} paletteName={palette} />
      <p
        dir="rtl"
        className={cn(
          'flex h-full items-center justify-center overflow-hidden text-2xl leading-loose whitespace-nowrap',
          preview.rendering === 'html' && 'tajweed',
          preview.rendering === 'image' && '[&_img]:h-7',
        )}
        style={{ fontPalette: v4 ? palette : undefined }}
      >
        <AyahText ayah={preview.ayah} rendering={preview.rendering} />
      </p>
    </>
  )
}

// A line in the font: the start of its sample, or a line of page 1 in a page font's file. A line
// longer than the card starts at its right edge and runs out of view.
function FontLine({ preview }: { preview: PreviewsCardFont }) {
  const { font } = preview
  const v4 = preview.fontCode === 'v4-tajweed'
  const palette = usePaletteName()
  return (
    <>
      <FontFaces fonts={[]} palette={v4 ? [font] : []} paletteName={palette} />
      <p
        dir="rtl"
        className="flex h-full items-center justify-center-safe overflow-hidden text-2xl leading-loose whitespace-nowrap"
        style={{ fontFamily: `'${font.family}'`, fontPalette: v4 ? palette : undefined }}
      >
        {preview.text}
      </p>
    </>
  )
}

function TextAyah({ preview }: { preview: PreviewsCardText }) {
  const { entry, locale } = preview
  // A Nastaliq line is taller, so two of them fill the well that three Naskh or Latin lines do.
  const textClass = cn('text-sm leading-snug', nastaliq(locale) ? 'line-clamp-2' : 'line-clamp-3')
  return (
    <div className="flex h-full flex-col gap-1.5 overflow-hidden">
      <p dir="rtl" lang="ar" className="truncate font-arabic text-lg leading-normal">
        {entry.ayahs.map((ayah) => ayah.text).join(' ')}
      </p>
      {preview.granularity === 'word' ? (
        <p lang={locale.code} dir={locale.direction} className={localeClass(locale, textClass)}>
          {entry.words.map((word) => word.text).join(' · ')}
        </p>
      ) : (
        entry.text !== null && <Html html={entry.text} locale={locale} className={textClass} />
      )}
    </div>
  )
}

function Body({ data }: { data: CardPreviewData }) {
  switch (data.kind) {
    case 'layout':
      return <LayoutThumbnail preview={data} />
    case 'recitation':
      return <RecitationControl preview={data} />
    case 'script':
      return <ScriptLine preview={data} />
    case 'font':
      return <FontLine preview={data} />
    case 'text':
      return <TextAyah preview={data} />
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
export function CardPreview({ kind, url }: { kind: CardPreviewKind; url: string }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const seen = useSeen(ref)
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
        'm-1.5 mb-0 overflow-hidden rounded-lg bg-surface p-4 contain-inline-size',
        (well === 'waiting' || well === 'loading') && 'motion-safe:animate-pulse',
      )}
      data-testid="card-preview"
      data-kind={kind}
      data-state={well}
      aria-busy={well === 'waiting' || well === 'loading'}
    >
      <div className={HEIGHT[kind]}>
        {well === 'empty' && <NoPreview />}
        {well === 'loaded' && data && (
          <div className={cn('h-full', REVEAL)}>
            <Body data={data} />
          </div>
        )}
      </div>
    </div>
  )
}
