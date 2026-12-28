import { exportsAyah, exportsMushafPage, exportsWord } from '@/routes'

// Pictures of the export pages (/exports/word, /exports/ayah, /exports/mushaf_page), drawn in the
// browser: each page is loaded in a same-origin frame with `bare=1`, and its `#content` is drawn
// onto a canvas by modern-screenshot, which inlines the fonts the drawing uses. The server only
// serves the pages, as it does for scripts/export.js; the picture is named after the page's
// `data-file-name`, as that script names it.

export type Kind = 'word' | 'ayah' | 'mushaf_page'
export type Format = 'png' | 'jpeg' | 'webp'

export const FORMATS: Record<Format, { mime: string; label: string; extension: string; transparent: boolean }> = {
  png: { mime: 'image/png', label: 'PNG', extension: 'png', transparent: true },
  jpeg: { mime: 'image/jpeg', label: 'JPEG', extension: 'jpg', transparent: false },
  webp: { mime: 'image/webp', label: 'WebP', extension: 'webp', transparent: true },
}

/** The most pictures one zip holds: a whole mushaf. */
export const RANGE_LIMIT = 1000

/** How the export page draws: the query string it is loaded with. */
export interface Look {
  wordScript: string
  ayahScript: string
  /** An outline font for a mushaf page, or '' for the mushaf's own */
  outlineFont: string
  fontSize: number
  color: string
  maxWidth: number
  padding: number
}

/** What the drawing is saved as. */
export interface Output {
  format: Format
  /** 0 to 1, for JPEG and WebP */
  quality: number
  scale: number
  /** null for a transparent background (JPEG has none: white) */
  background: string | null
}

/** One picture: the word, ayah or mushaf page an export page draws. */
export type Item =
  | { kind: 'word'; surah: number; ayah: number; word: number }
  | { kind: 'ayah'; surah: number; ayah: number }
  | { kind: 'mushaf_page'; mushafId: number; page: number }

export const DEFAULT_COLOR = '#000000'

/** The export page that draws the item, as `look` asks. */
export function exportUrl(item: Item, look: Look): string {
  const query: Record<string, string | number> = { bare: 1 }
  if (look.color.toLowerCase() !== DEFAULT_COLOR) query.color = look.color
  if (look.padding > 0) query.padding = look.padding

  if (item.kind === 'mushaf_page') {
    query.mushaf_id = item.mushafId
    query.page_number = item.page
    if (look.outlineFont) query.font = look.outlineFont
    return exportsMushafPage({ query }).url
  }
  query.font_size = look.fontSize
  if (item.kind === 'word') {
    query.word = `${item.surah}:${item.ayah}:${item.word}`
    query.script = look.wordScript
    return exportsWord({ query }).url
  }
  query.ayah = `${item.surah}:${item.ayah}`
  query.script = look.ayahScript
  query.max_width = look.maxWidth
  return exportsAyah({ query }).url
}

/** The item's word, ayah or page number: the part a range counts. */
export function itemNumber(item: Item): number {
  if (item.kind === 'word') return item.word
  if (item.kind === 'ayah') return item.ayah
  return item.page
}

/** The items from `from` to `to` (in either order): the words of one ayah, the ayahs of one surah, or pages. */
export function rangeItems(from: Item, to: number): Item[] {
  const first = itemNumber(from)
  const step = to >= first ? 1 : -1
  const count = Math.min(Math.abs(to - first) + 1, RANGE_LIMIT)
  return Array.from({ length: count }, (_, index): Item => {
    const number = first + index * step
    if (from.kind === 'word') return { ...from, word: number }
    if (from.kind === 'ayah') return { ...from, ayah: number }
    return { ...from, page: number }
  })
}

/** "ayah/code_v4/2/255" as a file: the path inside a zip, or one name for a single picture. */
export function fileName(dataFileName: string, extension: string, single: boolean): string {
  const path =
    dataFileName
      .split('/')
      .filter(Boolean)
      .join(single ? '_' : '/') || 'export'
  return `${path}.${extension}`
}

export class ExportError extends Error {}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}

/**
 * Loads the export page in the frame and resolves with its `#content` once it and every font
 * and picture it draws with have loaded. Fails when the page draws no `#content` (an error page:
 * no such word, ayah or page) or takes longer than `timeout`.
 */
export async function drawInFrame(
  frame: HTMLIFrameElement,
  url: string,
  { signal, timeout = 20_000 }: { signal?: AbortSignal; timeout?: number } = {},
): Promise<{ content: HTMLElement; fileName: string }> {
  signal?.throwIfAborted()
  await new Promise<void>((resolve, reject) => {
    const abort = () => reject(signal?.reason)
    frame.addEventListener(
      'load',
      () => {
        signal?.removeEventListener('abort', abort)
        resolve()
      },
      { once: true },
    )
    signal?.addEventListener('abort', abort, { once: true })
    frame.src = url
  })

  const doc = frame.contentDocument
  if (!doc) throw new ExportError('The page could not be opened.')
  const started = Date.now()
  let content = doc.querySelector<HTMLElement>('#content')
  while (!content) {
    // The app has drawn, but not an export: the error page.
    if (doc.getElementById('app')?.childElementCount) throw new ExportError('Not found: check the key or page number.')
    if (Date.now() - started > timeout) throw new ExportError('The page took too long to draw.')
    await wait(50, signal)
    content = doc.querySelector<HTMLElement>('#content')
  }

  await doc.fonts.ready
  await Promise.all(Array.from(content.querySelectorAll('img'), (img) => img.decode().catch(() => undefined)))
  signal?.throwIfAborted()
  return { content, fileName: content.dataset.fileName ?? '' }
}

export interface Picture {
  blob: Blob
  width: number
  height: number
  /** The format the browser wrote, which is PNG when it cannot write the one asked for */
  format: Format
}

/** `content` drawn as `output` asks. */
export async function capture(content: HTMLElement, output: Output): Promise<Picture> {
  const { domToBlob } = await import('modern-screenshot')
  const format = FORMATS[output.format]
  const background = output.background ?? (format.transparent ? null : '#ffffff')
  const blob = await domToBlob(content, {
    type: format.mime,
    quality: output.quality,
    scale: output.scale,
    backgroundColor: background,
  })
  const written = (Object.keys(FORMATS) as Format[]).find((key) => FORMATS[key].mime === blob.type) ?? 'png'
  return {
    blob,
    width: Math.round(content.offsetWidth * output.scale),
    height: Math.round(content.offsetHeight * output.scale),
    format: written,
  }
}

/** Saves the blob as a download named `name`. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export interface BatchProgress {
  done: number
  total: number
  failed: { url: string; reason: string }[]
}

/**
 * A zip of the items' pictures, drawn one after another in `frame`. An item that fails is left
 * out and listed in `failed`; aborting stops the batch.
 */
export async function zipPictures({
  frame,
  items,
  look,
  output,
  signal,
  onProgress,
}: {
  frame: HTMLIFrameElement
  items: Item[]
  look: Look
  output: Output
  signal: AbortSignal
  onProgress: (progress: BatchProgress) => void
}): Promise<{ zip: Blob; progress: BatchProgress }> {
  const { downloadZip } = await import('client-zip')
  const progress: BatchProgress = { done: 0, total: items.length, failed: [] }

  async function* pictures() {
    for (const item of items) {
      const url = exportUrl(item, look)
      try {
        const page = await drawInFrame(frame, url, { signal })
        const picture = await capture(page.content, output)
        yield { name: fileName(page.fileName, FORMATS[picture.format].extension, false), input: picture.blob }
      } catch (error) {
        if (signal.aborted) throw error
        progress.failed.push({ url, reason: error instanceof Error ? error.message : String(error) })
      }
      progress.done += 1
      onProgress({ ...progress, failed: [...progress.failed] })
    }
  }

  const zip = await downloadZip(pictures()).blob()
  return { zip, progress }
}
