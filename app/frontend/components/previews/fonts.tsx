import * as React from 'react'

import type { FontFiles } from '@/types/serializers'

// The light palette the old preview applies to the V4 Tajweed page fonts.
const V4_LIGHT_COLORS = [
  '#000000',
  '#A5A5A5',
  '#A5A5A5',
  '#B50000',
  '#FF7B00',
  '#CE9E00',
  '#09B000',
  '#3F48E6',
  '#2FADFF',
  '#F40000',
  '#2CA4AB',
  '#FF0080',
  '#D8E9D8',
  '#000000',
  '#000000',
  '#A5A5A5',
  '#CC9E00',
  '#00B000',
]

export const V4_PALETTE = '--qul-v4-light'

// Family names and URLs come from Fonts::UrlResolver, which keeps only path characters.
function fontSrc(font: FontFiles): string {
  return font.sources.map((source) => `url('${source.url}') format('${source.format}')`).join(', ')
}

// Glyph fonts draw private-use code points, so their text must not show in a fallback font.
function fontFace(font: FontFiles): string {
  return `@font-face{font-family:'${font.family}';src:${fontSrc(font)};font-display:${font.perPage ? 'block' : 'swap'};}`
}

// The faces this page has added to document.fonts, by family and files. A font that several
// previews draw in (the surah-name and common fonts, a page font) is added, and downloaded, once.
// A face that fails to load is taken out again, so the next preview that needs it tries again.
const added = new Set<string>()

function addFontFace(font: FontFiles) {
  const src = fontSrc(font)
  const key = `${font.family} ${src}`
  if (added.has(key)) return
  added.add(key)
  const face = new FontFace(font.family, src, { display: font.perPage ? 'block' : 'swap' })
  document.fonts.add(face)
  face.loaded.catch(() => {
    document.fonts.delete(face)
    added.delete(key)
  })
}

// One rule for every family: a later rule with the same name would replace it.
function v4Palette(fonts: FontFiles[], name: string): string {
  const families = fonts.map((font) => `'${font.family}'`).join(',')
  const colors = V4_LIGHT_COLORS.map((color, index) => `${index} ${color}`).join(',')
  return `@font-palette-values ${name}{font-family:${families};base-palette:0;override-colors:${colors};}`
}

// The @font-face rules of the fonts a preview shows, and nothing else. The element is
// re-rendered with the next page's rules when the preview pages, so rules never pile up, and
// the browser only downloads the files of the fonts the page uses. It renders the same on the
// server. React escapes quotes in <style> text children, hence the inner HTML. `palette` lists
// the V4 Tajweed fonts, which get the light colour palette, named `paletteName` (V4_PALETTE
// unless several previews share the page).
export function FontFaces({
  fonts,
  palette = [],
  paletteName = V4_PALETTE,
}: {
  fonts: FontFiles[]
  palette?: FontFiles[]
  paletteName?: string
}) {
  const css = [...fonts.map(fontFace), ...(palette.length > 0 ? [v4Palette(palette, paletteName)] : [])].join('\n')
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}

export type FontStatus = 'loading' | 'loaded' | 'failed'

export type FontSample = { family: string; text: string }

// Whether every font face from FontFaces, or from `fonts` (added to the page here, once per page),
// has loaded, for the text it is asked to draw, and the families that failed. Loading starts in the
// browser after the first render; on the server the status stays 'loading'. No fonts at all
// counts as failed.
export function useFontsStatus(
  samples: FontSample[],
  fonts: FontFiles[] = [],
): { status: FontStatus; failed: string[] } {
  const key = JSON.stringify([samples, fonts])
  const [state, setState] = React.useState<{ key: string; status: FontStatus; failed: string[] }>({
    key: '',
    status: 'loading',
    failed: [],
  })

  React.useEffect(() => {
    const [list, faces] = JSON.parse(key) as [FontSample[], FontFiles[]]
    if (list.length === 0) return
    faces.forEach(addFontFace)
    let current = true
    Promise.all(
      list.map(({ family, text }) =>
        document.fonts.load(`40px '${family}'`, text || undefined).then(
          (faces) => faces.length > 0,
          () => false,
        ),
      ),
    ).then((loaded) => {
      if (!current) return
      const failed = list.filter((_, index) => !loaded[index]).map((sample) => sample.family)
      setState({ key, status: failed.length > 0 ? 'failed' : 'loaded', failed })
    })
    return () => {
      current = false
    }
  }, [key])

  if (samples.length === 0) return { status: 'failed', failed: [] }
  return state.key === key ? state : { status: 'loading', failed: [] }
}

export function useFontStatus(family: string | null, text: string): FontStatus {
  return useFontsStatus(family ? [{ family, text }] : []).status
}

// The interface's Arabic font (--font-arabic), which previews set Arabic text in beside the Quran
// fonts. It is split by script, so a sample of Arabic text loads the part the preview needs.
const ARABIC_FAMILY = 'Noto Naskh Arabic Variable'

// The fonts a preview draws in: the Quran fonts to add to the page, and what to wait for.
export type PreviewFonts = { fonts: FontFiles[]; samples: FontSample[] }

// `arabic`: a sample of the Arabic text the preview sets in the interface's Arabic font, if any.
export function previewFonts(fonts: FontFiles[], arabic = ''): PreviewFonts {
  const samples = fonts.map((font) => ({ family: font.family, text: '' }))
  return { fonts, samples: arabic ? [...samples, { family: ARABIC_FAMILY, text: arabic }] : samples }
}

// Whether a preview can be shown: every font it draws in has loaded ('loaded'; at once when it
// needs none), one cannot be loaded ('failed'), or they are still loading. Null fonts (the
// preview itself is not in yet) are loading.
export function usePreviewFonts(fonts: PreviewFonts | null): FontStatus {
  const { status } = useFontsStatus(fonts?.samples ?? [], fonts?.fonts ?? [])
  if (!fonts) return 'loading'
  return fonts.samples.length === 0 ? 'loaded' : status
}

// Classes that show a preview whose fonts have just loaded: a short fade, none when the reader
// asks for less motion.
export const REVEAL = 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300'

export function FontFailed({ font }: { font: FontFiles }) {
  return (
    <p role="status" className="rounded-lg bg-warning-subtle p-3 text-sm text-warning">
      The font {font.family} could not be loaded from {font.sources.map((source) => source.url).join(' or ')}, so this
      text is not shown in it.
    </p>
  )
}
