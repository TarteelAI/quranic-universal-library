import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useState } from 'react'

import { CopyButton } from '@/components/qul/copy-button'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import type { ExportsMushafPages } from '@/types/serializers'

import { ToolbarField, visitExport } from './export-shell'

const TRACING = 'tracing-mushaf'

// What both mushaf exports let a person change: the mushaf, the tracing look (grey text on ruled
// lines) and the outline font.
export function MushafControls({
  pages,
  cssClass,
  outlineFont,
}: {
  pages: ExportsMushafPages
  cssClass: string
  outlineFont: string | null
}) {
  const classes = cssClass.split(' ').filter(Boolean)
  const tracing = classes.includes(TRACING)
  return (
    <>
      <ToolbarField id="export-mushaf" label="Mushaf">
        <Select
          id="export-mushaf"
          className="max-w-56"
          value={pages.mushaf.id}
          onChange={(event) => visitExport({ mushaf_id: event.target.value, page_number: null, page: null })}
        >
          {pages.mushafs.map((mushaf) => (
            <option key={mushaf.id} value={mushaf.id}>
              {mushaf.name}
            </option>
          ))}
        </Select>
      </ToolbarField>
      <ToolbarField id="export-font" label="Font">
        <Select
          id="export-font"
          value={outlineFont ?? ''}
          disabled={pages.rendering === 'image'}
          onChange={(event) => visitExport({ font: event.target.value || null })}
        >
          <option value="">The mushaf&apos;s own</option>
          <option value="qpc-dotted">Dotted</option>
          <option value="qpc-outline">Outline</option>
        </Select>
      </ToolbarField>
      <label className="flex h-10 items-center gap-2">
        <input
          type="checkbox"
          checked={tracing}
          onChange={() =>
            visitExport({
              css_class: (tracing ? classes.filter((name) => name !== TRACING) : [...classes, TRACING]).join(' '),
            })
          }
        />
        Tracing lines
      </label>
    </>
  )
}

// Previous and next, and a number to go to: pages of a mushaf, or pages of pages.
export function Pager({ label, param, value, last }: { label: string; param: string; value: number; last: number }) {
  const [typed, setTyped] = useState(String(value))
  const [synced, setSynced] = useState(value)
  if (synced !== value) {
    setSynced(value)
    setTyped(String(value))
  }

  return (
    <form
      className="flex items-end gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        const number = Number.parseInt(typed, 10)
        if (number >= 1 && number <= last) visitExport({ [param]: number })
      }}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={`Previous ${label.toLowerCase()}`}
        disabled={value <= 1}
        onClick={() => visitExport({ [param]: value - 1 })}
      >
        <ChevronRightIcon className="rotate-180" />
      </Button>
      <ToolbarField id={`export-${param}`} label={`${label} (of ${last})`}>
        <Input
          id={`export-${param}`}
          className="w-20"
          inputMode="numeric"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </ToolbarField>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={`Next ${label.toLowerCase()}`}
        disabled={value >= last}
        onClick={() => visitExport({ [param]: value + 1 })}
      >
        <ChevronLeftIcon className="rotate-180" />
      </Button>
    </form>
  )
}

export function FileNameCopy({ fileName }: { fileName: string }) {
  return <CopyButton text={() => fileName} label="Copy file name" />
}
