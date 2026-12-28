import { exportsAyah, exportsMushafPage, exportsWord } from '@/routes'

import { type SavedFile } from './zip-download'

// Each export page is loaded in a same-origin frame with `bare=1` and its `#content` drawn by
// modern-screenshot; the picture is named after `data-file-name`, as scripts/export.js names it.

export type Kind = 'word' | 'ayah' | 'mushaf_page'
export type Format = 'png' | 'jpeg' | 'webp'

export const FORMATS: Record<Format, { mime: string; label: string; extension: string; transparent: boolean }> = {
  png: { mime: 'image/png', label: 'PNG', extension: 'png', transparent: true },
  jpeg: { mime: 'image/jpeg', label: 'JPEG', extension: 'jpg', transparent: false },
  webp: { mime: 'image/webp', label: 'WebP', extension: 'webp', transparent: true },
}

/** The most pictures one zip holds: a whole mushaf. */
export const RANGE_LIMIT = 1000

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

export interface Output {
  format: Format
  /** 0 to 1, for JPEG and WebP */
  quality: number
  scale: number
  /** null for a transparent background (JPEG has none: white) */
  background: string | null
}

export type Item =
  | { kind: 'word'; surah: number; ayah: number; word: number }
  | { kind: 'ayah'; surah: number; ayah: number }
  | { kind: 'mushaf_page'; mushafId: number; page: number }

export const DEFAULT_COLOR = '#000000'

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
  // The name comes from the page: no segment may climb out of the zip's folder or be absolute.
  const path =
    dataFileName
      .split(/[/\\]/)
      .map((segment) => segment.replace(/[\p{Cc}:*?"<>|]/gu, '').trim())
      .filter((segment) => segment !== '' && segment !== '.' && segment !== '..')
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

function frameShows(frame: HTMLIFrameElement, url: string) {
  try {
    return frame.contentWindow?.location.href === new URL(url, window.location.href).href
  } catch {
    return false
  }
}

/**
 * Whether a font the drawing names failed to load. `fonts.ready` resolves then too, and the text
 * would be drawn in a fallback font: for a page font, as other letters.
 */
export function fontFailed(content: HTMLElement): boolean {
  const doc = content.ownerDocument
  const failed = Array.from(doc.fonts ?? [], (face) => face)
    .filter((face) => face.status === 'error')
    .map((face) => face.family.replace(/^["']|["']$/g, '').toLowerCase())
  if (failed.length === 0) return false

  const view = doc.defaultView
  if (!view) return false
  return [content, ...content.querySelectorAll<HTMLElement>('*')].some((element) =>
    view
      .getComputedStyle(element)
      .fontFamily.split(',')
      .some((family) =>
        failed.includes(
          family
            .trim()
            .replace(/^["']|["']$/g, '')
            .toLowerCase(),
        ),
      ),
  )
}

/**
 * Loads the export page in the frame and resolves with its `#content` once it and every font
 * and picture it draws with have loaded. Fails when the page draws no `#content` (an error page,
 * or a mushaf that cannot be drawn) or takes longer than `timeout`, loading included.
 */
export async function drawInFrame(
  frame: HTMLIFrameElement,
  url: string,
  { signal, timeout = 20_000 }: { signal?: AbortSignal; timeout?: number } = {},
): Promise<{ content: HTMLElement; fileName: string }> {
  signal?.throwIfAborted()
  const started = Date.now()
  await new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(timer)
      frame.removeEventListener('load', loaded)
      signal?.removeEventListener('abort', abort)
    }
    const loaded = () => {
      // A load the frame was already busy with, of the page before this one.
      if (!frameShows(frame, url)) return
      done()
      resolve()
    }
    const abort = () => {
      done()
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      done()
      reject(new ExportError('The page took too long to load.'))
    }, timeout)
    frame.addEventListener('load', loaded)
    signal?.addEventListener('abort', abort, { once: true })
    frame.src = url
  })

  const doc = frame.contentDocument
  if (!doc) throw new ExportError('The page could not be opened.')
  let content = doc.querySelector<HTMLElement>('#content')
  while (!content) {
    // The app has drawn, but not an export: the error page or a mushaf it cannot draw.
    if (doc.getElementById('app')?.childElementCount)
      throw new ExportError('Nothing to draw: check the key or page number, or try another mushaf.')
    if (Date.now() - started > timeout) throw new ExportError('The page took too long to draw.')
    await wait(50, signal)
    content = doc.querySelector<HTMLElement>('#content')
  }

  await doc.fonts.ready
  if (fontFailed(content)) throw new ExportError('A font could not be loaded. Check the connection and try again.')
  await Promise.all(Array.from(content.querySelectorAll('img'), (img) => img.decode().catch(() => undefined)))
  signal?.throwIfAborted()
  return { content, fileName: content.dataset.fileName ?? '' }
}

export interface Picture {
  blob: Blob
  width: number
  height: number
  /** The scale it was drawn at: its size on screen is width / scale */
  scale: number
  /** The format the browser wrote, which is PNG when it cannot write the one asked for */
  format: Format
}

// A modern-screenshot context (createContext) is bound to one node in one document, and each item
// loads a new document in the frame, so a batch cannot share one: each capture makes its own.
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
    scale: output.scale,
    format: written,
  }
}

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
 * A zip of the items' pictures, drawn one after another in `frame`, as a stream. An item that
 * fails is left out and listed in `failed`; aborting stops the batch, and the stream errors when
 * no item could be drawn, so no empty zip is saved.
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
}): Promise<{ stream: ReadableStream<Uint8Array>; progress: BatchProgress }> {
  const { makeZip } = await import('client-zip')
  const progress: BatchProgress = { done: 0, total: items.length, failed: [] }

  async function* pictures() {
    for (const item of items) {
      signal.throwIfAborted()
      const url = exportUrl(item, look)
      try {
        const page = await drawInFrame(frame, url, { signal })
        const picture = await capture(page.content, output)
        signal.throwIfAborted()
        yield { name: fileName(page.fileName, FORMATS[picture.format].extension, false), input: picture.blob }
      } catch (error) {
        if (signal.aborted) throw error
        progress.failed.push({ url, reason: error instanceof Error ? error.message : String(error) })
      }
      progress.done += 1
      onProgress({ ...progress, failed: [...progress.failed] })
    }
    if (progress.failed.length === progress.total) throw new ExportError('No picture could be drawn.')
  }

  return { stream: makeZip(pictures()), progress }
}

/**
 * Writes the zip to `file` (picked with pickZipFile) as it is built, or else holds it in memory
 * and saves it as `name`. Nothing is saved when the batch stops or fails; a picked file is removed.
 */
export async function saveZip(
  stream: ReadableStream<Uint8Array>,
  { file, name, signal }: { file: SavedFile | null; name: string; signal: AbortSignal },
) {
  if (!file) {
    const blob = await new Response(stream).blob()
    signal.throwIfAborted()
    saveBlob(blob, name)
    return
  }
  try {
    await stream.pipeTo(await file.createWritable(), { signal })
  } catch (error) {
    await file.remove?.().catch(() => {})
    throw error
  }
}
