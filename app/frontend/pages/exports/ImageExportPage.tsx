import {
  BookOpenIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileArchiveIcon,
  FileTextIcon,
  LoaderCircleIcon,
  WholeWordIcon,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import { Container, SiteShell } from '@/components/layout'
import { PageHeader } from '@/components/qul/page-header'
import { Button } from '@/components/ui/button'
import { Input, Label, Select } from '@/components/ui/input'
import { formatBytes } from '@/lib/format'
import {
  type BatchProgress,
  capture,
  DEFAULT_COLOR,
  drawInFrame,
  exportUrl,
  fileName,
  type Format,
  FORMATS,
  type Item,
  itemNumber,
  type Kind,
  type Look,
  type Output,
  type Picture,
  RANGE_LIMIT,
  rangeItems,
  saveBlob,
  saveZip,
  zipPictures,
} from '@/lib/image-export'
import { SLIDER_KEYS } from '@/components/exports/export-shell'
import { pickZipFile } from '@/lib/zip-download'
import { exportsIndex } from '@/routes'
import type { ExportsPagesImages } from '@/types/serializers'

const KINDS: { value: Kind; label: string; icon: React.ReactNode }[] = [
  { value: 'word', label: 'Word', icon: <WholeWordIcon /> },
  { value: 'ayah', label: 'Ayah', icon: <FileTextIcon /> },
  { value: 'mushaf_page', label: 'Mushaf page', icon: <BookOpenIcon /> },
]
const OUTLINE_FONT_LABELS: Record<string, string> = { 'qpc-dotted': 'Dotted', 'qpc-outline': 'Outline' }
const SCALES = [1, 2, 3, 4]
const PREFERRED_SCRIPT = 'code_v4'

type Where = { surah: number; ayah: number; word: number; mushafId: number; page: number }

type Preview =
  | { state: 'drawing'; picture: Picture | null; url: string | null; fileName: string }
  | { state: 'ready'; picture: Picture; url: string; fileName: string }
  | { state: 'failed'; message: string }

function preferredScript(scripts: { value: string }[]) {
  return scripts.find((script) => script.value === PREFERRED_SCRIPT)?.value ?? scripts[0]?.value ?? 'code_v1'
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

export default function ImageExportPage(props: ExportsPagesImages) {
  const { surahs, mushafs } = props
  const [kind, setKind] = useState<Kind>(props.kind)
  const [where, setWhere] = useState<Where>({ surah: 1, ayah: 1, word: 1, mushafId: mushafs[0]?.id ?? 1, page: 1 })
  const [look, setLook] = useState<Look>({
    wordScript: preferredScript(props.wordScripts),
    ayahScript: preferredScript(props.ayahScripts),
    outlineFont: '',
    fontSize: 64,
    color: DEFAULT_COLOR,
    maxWidth: 800,
    padding: 16,
  })
  const [output, setOutput] = useState<Output>({ format: 'png', quality: 0.92, scale: 2, background: null })

  const surah = surahs.find((entry) => entry.id === where.surah) ?? surahs[0]
  const ayahCount = surah?.words.length ?? 1
  const wordCount = surah?.words[where.ayah - 1] ?? 1
  const mushaf = mushafs.find((entry) => entry.id === where.mushafId) ?? mushafs[0]
  const pageCount = mushaf?.pagesCount || 1

  const item: Item =
    kind === 'word'
      ? { kind, surah: where.surah, ayah: where.ayah, word: where.word }
      : kind === 'ayah'
        ? { kind, surah: where.surah, ayah: where.ayah }
        : { kind, mushafId: where.mushafId, page: where.page }
  const last = kind === 'word' ? wordCount : kind === 'ayah' ? ayahCount : pageCount
  const url = exportUrl(item, look)
  const frameWidth = Math.max(1200, look.maxWidth + look.padding * 2 + 48)

  const change = (next: Partial<Where>) => {
    setWhere((current) => {
      const merged = { ...current, ...next }
      const entry = surahs.find((candidate) => candidate.id === merged.surah)
      merged.ayah = clamp(merged.ayah, 1, entry?.words.length ?? 1)
      merged.word = clamp(merged.word, 1, entry?.words[merged.ayah - 1] ?? 1)
      const book = mushafs.find((candidate) => candidate.id === merged.mushafId)
      merged.page = clamp(merged.page, 1, book?.pagesCount || 1)
      return merged
    })
  }
  const step = (by: number) => {
    const number = itemNumber(item) + by
    if (kind === 'word') change({ word: number })
    else if (kind === 'ayah') change({ ayah: number })
    else change({ page: number })
  }

  const [preview, previewFrame] = usePreview(url, output)

  return (
    <SiteShell>
      <Container className="pt-12 pb-2">
        <PageHeader
          title="Save Quran images"
          description="Save a word, an ayah or a mushaf page as a picture, in any script, colour and size. Your browser draws each picture: one at a time, or a whole range in a zip."
        />
      </Container>
      <Container className="grid gap-6 py-10 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6 rounded-xl border bg-card p-5">
          <Segmented label="What to save" value={kind} options={KINDS} onChange={(value) => setKind(value)} />

          <Section title={kind === 'mushaf_page' ? 'Page' : kind === 'word' ? 'Word' : 'Ayah'}>
            {kind === 'mushaf_page' ? (
              <>
                <Field label="Mushaf">
                  {(id) => (
                    <Select
                      className="w-full"
                      id={id}
                      value={where.mushafId}
                      onChange={(event) => change({ mushafId: Number(event.target.value) })}
                    >
                      {mushafs.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Stepper
                  label={`Page (1 to ${pageCount})`}
                  value={where.page}
                  max={pageCount}
                  onChange={(page) => change({ page })}
                  onStep={step}
                />
              </>
            ) : (
              <>
                <Field label="Surah">
                  {(id) => (
                    <Select
                      className="w-full"
                      id={id}
                      value={where.surah}
                      onChange={(event) => change({ surah: Number(event.target.value), ayah: 1, word: 1 })}
                    >
                      {surahs.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.id}. {entry.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {kind === 'ayah' ? (
                  <Stepper
                    label={`Ayah (1 to ${ayahCount})`}
                    value={where.ayah}
                    max={ayahCount}
                    onChange={(ayah) => change({ ayah })}
                    onStep={step}
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={`Ayah (1 to ${ayahCount})`}>
                      {(id) => (
                        <NumberInput
                          id={id}
                          max={ayahCount}
                          value={where.ayah}
                          onChange={(ayah) => change({ ayah, word: 1 })}
                        />
                      )}
                    </Field>
                    <Stepper
                      label={`Word (1 to ${wordCount})`}
                      value={where.word}
                      max={wordCount}
                      onChange={(word) => change({ word })}
                      onStep={step}
                    />
                  </div>
                )}
              </>
            )}
          </Section>

          <Section title="Look">
            {kind === 'mushaf_page' ? (
              <Field label="Font">
                {(id) => (
                  <Select
                    className="w-full"
                    id={id}
                    value={look.outlineFont}
                    onChange={(event) => setLook({ ...look, outlineFont: event.target.value })}
                  >
                    <option value="">The mushaf&apos;s own</option>
                    {props.outlineFonts.map((font) => (
                      <option key={font} value={font}>
                        {OUTLINE_FONT_LABELS[font] ?? font}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <>
                <Field label="Script">
                  {(id) => {
                    const scripts = kind === 'word' ? props.wordScripts : props.ayahScripts
                    const key = kind === 'word' ? 'wordScript' : 'ayahScript'
                    return (
                      <Select
                        className="w-full"
                        id={id}
                        value={look[key]}
                        onChange={(event) => setLook({ ...look, [key]: event.target.value })}
                      >
                        {scripts.map((script) => (
                          <option key={script.value} value={script.value}>
                            {script.label}
                          </option>
                        ))}
                      </Select>
                    )
                  }}
                </Field>
                <Slider
                  label="Font size"
                  unit="px"
                  min={16}
                  max={200}
                  value={look.fontSize}
                  onChange={(fontSize) => setLook({ ...look, fontSize })}
                />
                {kind === 'ayah' && (
                  <Slider
                    label="Max width"
                    unit="px"
                    min={200}
                    max={2400}
                    step={20}
                    value={look.maxWidth}
                    onChange={(maxWidth) => setLook({ ...look, maxWidth })}
                  />
                )}
              </>
            )}
            <ColorField
              label="Text colour"
              value={look.color}
              onChange={(color) => setLook({ ...look, color })}
              reset={look.color === DEFAULT_COLOR ? null : () => setLook({ ...look, color: DEFAULT_COLOR })}
            />
            <Slider
              label="Padding"
              unit="px"
              min={0}
              max={120}
              value={look.padding}
              onChange={(padding) => setLook({ ...look, padding })}
            />
          </Section>

          <Section title="File">
            <Segmented
              label="Format"
              value={output.format}
              options={(Object.keys(FORMATS) as Format[]).map((format) => ({
                value: format,
                label: FORMATS[format].label,
              }))}
              onChange={(format) => setOutput({ ...output, format })}
            />
            {output.format !== 'png' && (
              <Slider
                label="Quality"
                unit="%"
                min={50}
                max={100}
                value={Math.round(output.quality * 100)}
                onChange={(quality) => setOutput({ ...output, quality: quality / 100 })}
              />
            )}
            <Segmented
              label="Scale"
              value={String(output.scale)}
              options={SCALES.map((scale) => ({ value: String(scale), label: `${scale}×` }))}
              onChange={(scale) => setOutput({ ...output, scale: Number(scale) })}
            />
            <BackgroundField
              transparentAllowed={FORMATS[output.format].transparent}
              value={output.background}
              onChange={(background) => setOutput({ ...output, background })}
            />
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <PreviewPanel preview={preview} output={output} />
          <RangePanel
            key={rangeKey(kind, where)}
            item={item}
            last={last}
            look={look}
            output={output}
            frameWidth={frameWidth}
          />
          <p className="text-sm text-muted-foreground">
            Each picture is the export page drawn alone.{' '}
            <a className="underline underline-offset-4" href={withToolbar(url)}>
              Open this one
            </a>{' '}
            to check it, or see{' '}
            <a className="underline underline-offset-4" href={exportsIndex().url}>
              all the export pages
            </a>
            .
          </p>
        </div>
      </Container>
      <iframe
        ref={previewFrame}
        title="Picture being drawn"
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none fixed top-0 h-[1600px] border-0"
        style={{ left: '-20000px', width: `${frameWidth}px` }}
      />
    </SiteShell>
  )
}

// A change of output alone draws the page already loaded again, without loading it.
function usePreview(url: string, output: Output) {
  const frame = useRef<HTMLIFrameElement>(null)
  const loaded = useRef<{ url: string; content: HTMLElement; fileName: string } | null>(null)
  const [preview, setPreview] = useState<Preview>({ state: 'drawing', picture: null, url: null, fileName: '' })

  useEffect(() => {
    const element = frame.current
    if (!element) return
    const controller = new AbortController()
    setPreview((current) =>
      current.state === 'failed'
        ? { state: 'drawing', picture: null, url: null, fileName: '' }
        : { ...current, state: 'drawing' },
    )
    const timer = setTimeout(async () => {
      try {
        if (loaded.current?.url !== url || !loaded.current.content.isConnected) {
          loaded.current = null
          const page = await drawInFrame(element, url, { signal: controller.signal })
          loaded.current = { url, ...page }
        }
        const picture = await capture(loaded.current.content, output)
        if (controller.signal.aborted) return
        setPreview({
          state: 'ready',
          picture,
          url: URL.createObjectURL(picture.blob),
          fileName: loaded.current.fileName,
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setPreview({ state: 'failed', message: error instanceof Error ? error.message : 'The picture failed.' })
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [url, output])

  const objectUrl = preview.state === 'failed' ? null : preview.url
  useEffect(() => (objectUrl ? () => URL.revokeObjectURL(objectUrl) : undefined), [objectUrl])

  return [preview, frame] as const
}

function PreviewPanel({ preview, output }: { preview: Preview; output: Output }) {
  const transparent = output.background === null && FORMATS[output.format].transparent
  const picture = preview.state === 'failed' ? null : preview.picture
  const name =
    picture && preview.state !== 'failed' ? fileName(preview.fileName, FORMATS[picture.format].extension, true) : ''

  return (
    <section aria-labelledby="preview-title" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3">
        <h2 id="preview-title" className="me-auto font-semibold">
          Preview
        </h2>
        {picture && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {picture.width} × {picture.height} px · {FORMATS[picture.format].label} · {formatBytes(picture.blob.size)}
          </span>
        )}
        <Button
          disabled={!picture || preview.state !== 'ready'}
          onClick={() => picture && saveBlob(picture.blob, name)}
        >
          <DownloadIcon />
          Download
        </Button>
      </div>
      <div
        className="relative flex min-h-72 items-center justify-center p-6"
        style={
          transparent
            ? {
                backgroundImage:
                  'repeating-conic-gradient(color-mix(in oklab, currentColor 8%, transparent) 0 25%, transparent 0 50%)',
                backgroundSize: '20px 20px',
              }
            : undefined
        }
      >
        {preview.state === 'failed' && (
          <p role="alert" className="text-sm text-destructive">
            {preview.message}
          </p>
        )}
        {picture && preview.state !== 'failed' && preview.url && (
          <img
            src={preview.url}
            alt={`Preview of ${name}`}
            className="max-h-[70vh] max-w-full object-contain"
            style={{ width: picture.width / picture.scale }}
          />
        )}
        {preview.state === 'drawing' && (
          <span className="absolute end-4 top-4 flex items-center gap-2 rounded-full bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm">
            <LoaderCircleIcon className="size-3.5 animate-spin" />
            Drawing
          </span>
        )}
      </div>
      {picture && output.format === 'webp' && picture.format !== 'webp' && (
        <p className="border-t px-5 py-3 text-sm text-muted-foreground">
          This browser cannot write WebP, so the picture is a PNG.
        </p>
      )}
    </section>
  )
}

function RangePanel({
  item,
  last,
  look,
  output,
  frameWidth,
}: {
  item: Item
  last: number
  look: Look
  output: Output
  frameWidth: number
}) {
  const id = useId()
  const frame = useRef<HTMLIFrameElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [to, setTo] = useState(last)
  const [progress, setProgress] = useState<BatchProgress | null>(null)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const from = itemNumber(item)
  const end = clamp(to, 1, last)
  const items = rangeItems(item, end)
  const noun = item.kind === 'word' ? 'word' : item.kind === 'ayah' ? 'ayah' : 'page'
  const scope = item.kind === 'word' ? 'of this ayah' : item.kind === 'ayah' ? 'of this surah' : 'of this mushaf'

  useEffect(() => () => controller.current?.abort(), [])

  const start = async () => {
    if (!frame.current || controller.current) return
    const abort = new AbortController()
    controller.current = abort
    const name = `${zipBase(item)}-${Math.min(from, end)}-${Math.max(from, end)}.zip`
    setRunning(true)
    setMessage(null)
    let total = items.length
    let failed = 0
    try {
      // The save dialog first: it needs the click that started it.
      const file = await pickZipFile(name)
      setProgress({ done: 0, total, failed: [] })
      const { stream, progress } = await zipPictures({
        frame: frame.current,
        items,
        look,
        output,
        signal: abort.signal,
        onProgress: setProgress,
      })
      await saveZip(stream, { file, name, signal: abort.signal }).finally(() => {
        total = progress.total
        failed = progress.failed.length
      })
      setMessage(
        failed ? `Saved ${total - failed} pictures; ${failed} could not be drawn.` : `Saved ${total} pictures.`,
      )
    } catch (error) {
      if (abort.signal.aborted) setMessage('Stopped.')
      else if (error instanceof DOMException && error.name === 'AbortError') setProgress(null)
      else if (total > 0 && failed === total) setMessage('No picture could be drawn, so nothing was saved.')
      else setMessage(error instanceof Error ? error.message : 'The zip failed.')
    } finally {
      if (controller.current === abort) controller.current = null
      setRunning(false)
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border bg-card p-5">
      <h2 id={`${id}-title`} className="font-semibold">
        Save a range
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every {noun} from this one to another {scope}, in one zip, with the look and file settings above.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-to`}>
            From {noun} {from} to
          </Label>
          <NumberInput id={`${id}-to`} className="w-28" max={last} value={to} disabled={running} onChange={setTo} />
        </div>
        {running ? (
          <Button variant="outline" onClick={() => controller.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button variant="secondary" onClick={start}>
            <FileArchiveIcon />
            Download zip ({items.length} {items.length === 1 ? 'picture' : 'pictures'})
          </Button>
        )}
      </div>
      {items.length >= RANGE_LIMIT && (
        <p className="mt-2 text-sm text-muted-foreground">A zip holds at most {RANGE_LIMIT} pictures.</p>
      )}
      {progress && (running || progress.done > 0) && (
        <div className="mt-4">
          <progress
            className="h-2 w-full overflow-hidden rounded-full accent-foreground"
            max={progress.total}
            value={progress.done}
            aria-label="Pictures drawn"
          />
          <p className="mt-1 text-sm text-muted-foreground tabular-nums" aria-live="polite">
            {running ? `Drawing ${progress.done} of ${progress.total}` : message}
          </p>
        </div>
      )}
      {!progress && message && <p className="mt-3 text-sm text-muted-foreground">{message}</p>}
      {progress && !running && progress.failed.length > 0 && (
        <ul className="mt-2 list-disc ps-5 text-sm text-muted-foreground">
          {progress.failed.slice(0, 5).map((failure) => (
            <li key={failure.url} className="break-all">
              {failure.url}: {failure.reason}
            </li>
          ))}
        </ul>
      )}
      <iframe
        ref={frame}
        title="Range being drawn"
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none fixed top-0 h-[1600px] border-0"
        style={{ left: '-20000px', width: `${frameWidth}px` }}
      />
    </section>
  )
}

// The range starts again only when what it counts changes: the ayah's words, the surah's ayahs or the mushaf's pages.
function rangeKey(kind: Kind, where: Where) {
  if (kind === 'word') return `word-${where.surah}-${where.ayah}`
  if (kind === 'ayah') return `ayah-${where.surah}`
  return `mushaf_page-${where.mushafId}`
}

function withToolbar(url: string) {
  const parsed = new URL(url, 'http://localhost')
  parsed.searchParams.delete('bare')
  return `${parsed.pathname}${parsed.search}`
}

function zipBase(item: Item) {
  if (item.kind === 'word') return `words-${item.surah}-${item.ayah}`
  if (item.kind === 'ayah') return `ayahs-${item.surah}`
  return `mushaf-${item.mushafId}-pages`
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</legend>
      {children}
    </fieldset>
  )
}

function Field({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; icon?: React.ReactNode }[]
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-sm font-medium">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex rounded-lg border bg-muted/40 p-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            onClick={() => onChange(option.value)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm [&_svg]:size-4"
          >
            {option.icon}
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Stepper({
  label,
  value,
  max,
  onChange,
  onStep,
}: {
  label: string
  value: number
  max: number
  onChange: (value: number) => void
  onStep: (by: number) => void
}) {
  return (
    <Field label={label}>
      {(id) => (
        <div className="flex gap-1">
          <Button variant="outline" size="icon" aria-label="Previous" disabled={value <= 1} onClick={() => onStep(-1)}>
            <ChevronLeftIcon />
          </Button>
          <NumberInput id={id} className="min-w-0 flex-1 text-center" max={max} value={value} onChange={onChange} />
          <Button variant="outline" size="icon" aria-label="Next" disabled={value >= max} onClick={() => onStep(1)}>
            <ChevronRightIcon />
          </Button>
        </div>
      )}
    </Field>
  )
}

// A number field that can be emptied while typing: it sets a value only for a whole number of 1 or
// more, and shows the value again when it loses focus.
function NumberInput({
  value,
  onChange,
  ...props
}: {
  id: string
  max: number
  value: number
  onChange: (value: number) => void
  className?: string
  disabled?: boolean
}) {
  const [text, setText] = useState(String(value))
  const [synced, setSynced] = useState(value)
  if (synced !== value) {
    setSynced(value)
    setText(String(value))
  }
  return (
    <Input
      {...props}
      type="number"
      min={1}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
        const number = Number(event.target.value)
        if (event.target.value !== '' && Number.isInteger(number) && number >= 1) onChange(number)
      }}
      onBlur={() => setText(String(value))}
    />
  )
}

// Sets its value once the pointer or key lets go, so the picture is drawn once.
function Slider({
  label,
  unit,
  min,
  max,
  step = 1,
  value,
  onChange,
}: {
  label: string
  unit: string
  min: number
  max: number
  step?: number
  value: number
  onChange: (value: number) => void
}) {
  const [shown, setShown] = useState(value)
  const [synced, setSynced] = useState(value)
  if (synced !== value) {
    setSynced(value)
    setShown(value)
  }
  return (
    <Field label={`${label}: ${shown}${unit}`}>
      {(id) => (
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={shown}
          className="w-full accent-foreground"
          onChange={(event) => setShown(Number(event.target.value))}
          onPointerUp={() => onChange(shown)}
          onKeyUp={(event) => SLIDER_KEYS.has(event.key) && shown !== value && onChange(shown)}
          onBlur={() => shown !== value && onChange(shown)}
        />
      )}
    </Field>
  )
}

function ColorField({
  label,
  value,
  onChange,
  reset,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  reset: (() => void) | null
}) {
  return (
    <Field label={label}>
      {(id) => (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="h-10 w-14 cursor-pointer rounded-lg border bg-card p-1"
          />
          <span className="font-mono text-sm text-muted-foreground">{value}</span>
          {reset && (
            <Button variant="ghost" size="sm" onClick={reset}>
              Reset
            </Button>
          )}
        </div>
      )}
    </Field>
  )
}

function BackgroundField({
  transparentAllowed,
  value,
  onChange,
}: {
  transparentAllowed: boolean
  value: string | null
  onChange: (value: string | null) => void
}) {
  const id = useId()
  const transparent = value === null && transparentAllowed
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Background</span>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-foreground"
            checked={transparent}
            disabled={!transparentAllowed}
            onChange={(event) => onChange(event.target.checked ? null : '#ffffff')}
          />
          Transparent
        </label>
        {!transparent && (
          <>
            <input
              id={id}
              type="color"
              aria-label="Background colour"
              value={value ?? '#ffffff'}
              onChange={(event) => onChange(event.target.value)}
              className="h-9 w-12 cursor-pointer rounded-lg border bg-card p-1"
            />
            <span className="font-mono text-sm text-muted-foreground">{value ?? '#ffffff'}</span>
          </>
        )}
      </div>
      {!transparentAllowed && <span className="text-xs text-muted-foreground">JPEG has no transparency.</span>}
    </div>
  )
}
