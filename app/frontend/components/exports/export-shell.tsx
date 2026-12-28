import { router } from '@inertiajs/react'
import { useSyncExternalStore } from 'react'

import { FontFaces, V4_PALETTE } from '@/components/previews/fonts'
import { Label } from '@/components/ui/input'
import type { AyahsText } from '@/types/serializers'

// The class names and ids here are what scripts/export.js and the line scripts read.
export const EXPORT_CSS = `
html, body { margin: 0; padding: 0; width: 100%; background: transparent !important; }
.export-root { display: flex; flex-direction: column; align-items: center; min-height: 100vh; font-family: Arial, sans-serif; color: #000; }
#content { background-color: transparent; box-sizing: border-box; width: auto; height: auto; max-width: 800px; margin-block: auto; line-height: normal; }
#content * { background: none; background-color: transparent; }
#content.export-mushaf { max-width: none; }
.export-text { direction: rtl; }
.export-text.export-ayah { text-align: right; }
.page-wrapper { font-size: 29.9px; direction: rtl; line-height: 1.85; text-align: center; display: flex; align-content: center; justify-content: center; margin: auto; }
.page { text-align: justify; text-align-last: justify; }
.mushaf + .mushaf { margin-top: 2rem; }
.line { white-space: nowrap; }
.line--center { text-align: center; text-align-last: center; }
.ayah, .ayah-container { display: inline; }
.char a { color: inherit; text-decoration: none; }
.char-end, .char-number { color: blue; }
.char-pause { color: #2CC990; }
.custom-color .char-end, .custom-color .char-number, .custom-color .char-pause { color: inherit; }
.char img { display: inline-block; max-width: none; vertical-align: middle; }
.surah-name { display: flex; justify-content: center; align-items: center; margin: 10px auto 0; }
.surah-header { position: relative; display: flex; align-items: center; justify-content: center; font-size: 2.33em; line-height: 1.4; }
.surah-header .surah-icon { position: absolute; font-size: 0.72em; line-height: 1; }
.bismillah { font-size: 1.6em; }
.no-justify .page, .no-justify .line { text-align: right; text-align-last: right; }
.mushaf_page.tracing-mushaf { border: 1px solid #e5e7eb; }
.tracing-mushaf, .tracing-mushaf * { color: #90878F !important; }
.tracing-mushaf .line:not(.line--surah-name):not(.line--bismillah) { border-bottom: 1px solid #e5e7eb; }
.tracing-mushaf .line-container:last-child .line { border-bottom: none; }
.page-label { font: 14px Arial, sans-serif; color: #6b7280; text-align: center; margin: 1.5rem 0 0.5rem; direction: ltr; }
.line-flagged .line { outline: 2px solid #F04903; outline-offset: 2px; }
@media print { .export-toolbar { display: none !important; } #content { margin: 0; padding: 0; } }
`

export function ExportStyles() {
  return <style dangerouslySetInnerHTML={{ __html: EXPORT_CSS }} />
}

const subscribeNever = () => () => {}

// No toolbar for a script-driven browser (`navigator.webdriver`) or `?bare=1`, nor in the server HTML.
function toolbarSnapshot(): boolean {
  return !navigator.webdriver && new URLSearchParams(window.location.search).get('bare') !== '1'
}

export function useToolbarVisible(): boolean {
  return useSyncExternalStore(subscribeNever, toolbarSnapshot, () => false)
}

// The keys that move a range input: a slider commits on these, not on Tab.
export const SLIDER_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
])

// null removes a key.
export function visitExport(changes: Record<string, string | number | null>) {
  const query = new URLSearchParams(window.location.search)
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === '') query.delete(key)
    else query.set(key, String(value))
  }
  router.get(`${window.location.pathname}?${query.toString()}`, {}, { preserveScroll: false })
}

export function ExportToolbar({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="export-toolbar sticky top-0 z-10 mb-6 flex w-full flex-wrap items-end gap-3 border-b bg-background/95 px-4 py-3 font-sans text-sm backdrop-blur">
      <div className="me-auto flex flex-col">
        <span className="text-xs text-muted-foreground">Export</span>
        <span className="font-semibold">{title}</span>
      </div>
      {children}
    </div>
  )
}

export function ToolbarField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  )
}

export function QuranText({ text, fontSize, label }: { text: AyahsText; fontSize: number; label: string }) {
  const font = text.fonts[0]?.family
  return (
    <>
      <FontFaces fonts={text.fonts} palette={text.colourPalette ? text.fonts : []} />
      {text.rendering === 'glyph' &&
        text.glyphs.map((glyph, index) => (
          <span
            key={index}
            style={{
              fontFamily: glyph.font ? `'${glyph.font}'` : undefined,
              fontPalette: text.colourPalette ? V4_PALETTE : undefined,
            }}
          >
            {index > 0 && ' '}
            {glyph.text}
          </span>
        ))}
      {text.rendering === 'text' && <span style={font ? { fontFamily: `'${font}'` } : undefined}>{text.text}</span>}
      {text.rendering === 'html' && text.text && (
        <span
          className="tajweed"
          style={font ? { fontFamily: `'${font}'` } : undefined}
          dangerouslySetInnerHTML={{ __html: text.text }}
        />
      )}
      {text.rendering === 'image' && text.imageUrl && (
        <img src={text.imageUrl} alt={label} style={{ height: `${fontSize * 2}px` }} />
      )}
    </>
  )
}
