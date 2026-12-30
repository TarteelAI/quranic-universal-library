import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_COLOR,
  drawInFrame,
  exportUrl,
  fileName,
  fontFailed,
  type Look,
  RANGE_LIMIT,
  rangeItems,
  saveZip,
  zipPictures,
} from './image-export'

const look: Look = {
  wordScript: 'code_v4',
  ayahScript: 'text_qpc_hafs',
  outlineFont: '',
  fontSize: 64,
  color: DEFAULT_COLOR,
  maxWidth: 800,
  padding: 0,
}

function query(url: string) {
  const parsed = new URL(url, 'http://localhost')
  return { path: parsed.pathname, params: Object.fromEntries(parsed.searchParams) }
}

describe('exportUrl', () => {
  it('loads the bare word page with its script and size', () => {
    expect(query(exportUrl({ kind: 'word', surah: 2, ayah: 255, word: 3 }, look))).toEqual({
      path: '/exports/word',
      params: { bare: '1', font_size: '64', word: '2:255:3', script: 'code_v4' },
    })
  })

  it('adds the colour, padding and max width of an ayah', () => {
    const url = exportUrl(
      { kind: 'ayah', surah: 1, ayah: 2 },
      { ...look, color: '#1E3A8A', padding: 12, maxWidth: 600 },
    )
    expect(query(url)).toEqual({
      path: '/exports/ayah',
      params: {
        bare: '1',
        color: '#1E3A8A',
        padding: '12',
        font_size: '64',
        ayah: '1:2',
        script: 'text_qpc_hafs',
        max_width: '600',
      },
    })
  })

  it('names the mushaf, the page and an outline font, and no size', () => {
    expect(
      query(exportUrl({ kind: 'mushaf_page', mushafId: 19, page: 3 }, { ...look, outlineFont: 'qpc-dotted' })),
    ).toEqual({
      path: '/exports/mushaf_page',
      params: { bare: '1', mushaf_id: '19', page_number: '3', font: 'qpc-dotted' },
    })
  })
})

describe('rangeItems', () => {
  it('counts the words of one ayah, either way', () => {
    expect(
      rangeItems({ kind: 'word', surah: 1, ayah: 1, word: 2 }, 4).map((item) => item.kind === 'word' && item.word),
    ).toEqual([2, 3, 4])
    expect(rangeItems({ kind: 'ayah', surah: 1, ayah: 3 }, 1).map((item) => item.kind === 'ayah' && item.ayah)).toEqual(
      [3, 2, 1],
    )
  })

  it('holds at most RANGE_LIMIT pages', () => {
    expect(rangeItems({ kind: 'mushaf_page', mushafId: 1, page: 1 }, 5000)).toHaveLength(RANGE_LIMIT)
  })
})

describe('fileName', () => {
  it('is one name for a single picture and a path inside a zip', () => {
    expect(fileName('ayah/code_v4/2/255', 'png', true)).toBe('ayah_code_v4_2_255.png')
    expect(fileName('ayah/code_v4/2/255', 'jpg', false)).toBe('ayah/code_v4/2/255.jpg')
    expect(fileName('', 'webp', true)).toBe('export.webp')
  })

  it('keeps every segment inside the zip', () => {
    expect(fileName('../../etc/passwd', 'png', false)).toBe('etc/passwd.png')
    expect(fileName('/ayah/./x\\..\\y', 'png', false)).toBe('ayah/x/y.png')
    expect(fileName('a:b/c*?"<>|d', 'png', true)).toBe('ab_cd.png')
    expect(fileName('../..', 'png', true)).toBe('export.png')
  })
})

// A frame that loads each address at once and holds no document: every page fails to open.
function emptyFrame() {
  const listeners = new Set<() => void>()
  const frame = {
    contentWindow: { location: { href: 'about:blank' } },
    contentDocument: null,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    set src(url: string) {
      frame.contentWindow.location.href = new URL(url, window.location.href).href
      setTimeout(() => listeners.forEach((listener) => listener()))
    },
  }
  return frame as unknown as HTMLIFrameElement
}

describe('drawInFrame', () => {
  afterEach(() => vi.useRealTimers())

  it('ignores a load of another page and times out from the start, loading included', async () => {
    vi.useFakeTimers()
    const listeners = new Set<() => void>()
    const frame = {
      contentWindow: { location: { href: 'http://localhost/old' } },
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      src: '',
    } as unknown as HTMLIFrameElement
    const drawn = drawInFrame(frame, '/exports/word?word=1:1:1', { timeout: 1000 })
    const failed = expect(drawn).rejects.toThrow('The page took too long to load.')
    listeners.forEach((listener) => listener())
    await vi.advanceTimersByTimeAsync(1000)

    await failed
    expect(listeners.size).toBe(0)
  })

  it('stops listening for the load when aborted', async () => {
    const listeners = new Set<() => void>()
    const frame = {
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      src: '',
    } as unknown as HTMLIFrameElement
    const controller = new AbortController()
    const drawn = drawInFrame(frame, '/exports/word?word=1:1:1', { signal: controller.signal })
    controller.abort(new Error('stopped'))

    await expect(drawn).rejects.toThrow('stopped')
    expect(listeners.size).toBe(0)
  })
})

describe('fontFailed', () => {
  const withFonts = (faces: { family: string; status: string }[]) => {
    const content = document.createElement('div')
    content.innerHTML = '<span style="font-family: p1-v4, serif">x</span>'
    document.body.append(content)
    Object.defineProperty(document, 'fonts', { configurable: true, value: new Set(faces) })
    return content
  }

  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts')
    document.body.replaceChildren()
  })

  it('is true when a font the drawing names did not load', () => {
    expect(fontFailed(withFonts([{ family: '"p1-v4"', status: 'error' }]))).toBe(true)
  })

  it('is false when every font loaded, or the failed one is not in the drawing', () => {
    expect(fontFailed(withFonts([{ family: 'p1-v4', status: 'loaded' }]))).toBe(false)
    expect(fontFailed(withFonts([{ family: 'Geist Mono Variable', status: 'error' }]))).toBe(false)
  })
})

describe('zipPictures and saveZip', () => {
  const items = rangeItems({ kind: 'ayah', surah: 1, ayah: 1 }, 2)
  const output = { format: 'png' as const, quality: 1, scale: 1, background: null }

  it('saves nothing when no picture could be drawn, and removes a picked file', async () => {
    const onProgress = vi.fn()
    const signal = new AbortController().signal
    const createObjectURL = vi.spyOn(URL, 'createObjectURL')

    const first = await zipPictures({ frame: emptyFrame(), items, look, output, signal, onProgress })
    await expect(saveZip(first.stream, { file: null, name: 'a.zip', signal })).rejects.toBeTruthy()
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(first.progress.failed.map((failure) => failure.reason)).toEqual([
      'The page could not be opened.',
      'The page could not be opened.',
    ])
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ done: 2, total: 2 }))

    const writes: Uint8Array[] = []
    const file = {
      createWritable: async () => new WritableStream<Uint8Array>({ write: (chunk) => void writes.push(chunk) }),
      remove: vi.fn(async () => {}),
    }
    const second = await zipPictures({ frame: emptyFrame(), items, look, output, signal, onProgress })
    await expect(saveZip(second.stream, { file, name: 'a.zip', signal })).rejects.toBeTruthy()
    expect(file.remove).toHaveBeenCalled()
  })

  it('stops the batch when aborted', async () => {
    const controller = new AbortController()
    const { stream, progress } = await zipPictures({
      frame: emptyFrame(),
      items,
      look,
      output,
      signal: controller.signal,
      onProgress: () => controller.abort(new Error('stopped')),
    })

    await expect(saveZip(stream, { file: null, name: 'a.zip', signal: controller.signal })).rejects.toBeTruthy()
    expect(progress.done).toBe(1)
  })
})
