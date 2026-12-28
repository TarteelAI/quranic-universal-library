import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useState } from 'react'

import { CopyButton } from '@/components/qul/copy-button'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import type { AyahsText } from '@/types/serializers'

import {
  ExportStyles,
  ExportToolbar,
  QuranText,
  SLIDER_KEYS,
  ToolbarField,
  useToolbarVisible,
  visitExport,
} from './export-shell'

export type TextExportProps = {
  kind: 'word' | 'ayah'
  title: string
  keyLabel: string
  value: string
  previousKey: string | null
  nextKey: string | null
  fileName: string
  fontSize: number
  color: string | null
  maxWidth: number
  padding: number
  cssClass: string
  script: string
  scripts: { value: string; label: string }[]
  text: AyahsText
}

export function TextExport(props: TextExportProps) {
  const toolbar = useToolbarVisible()
  return (
    <div className="export-root">
      <ExportStyles />
      {toolbar && <TextToolbar {...props} />}
      <div
        id="content"
        className={['export-text', `export-${props.kind}`, props.color && 'custom-color', props.cssClass]
          .filter(Boolean)
          .join(' ')}
        data-file-name={props.fileName}
        dir="rtl"
        lang="ar"
        style={{
          fontSize: `${props.fontSize}px`,
          color: props.color ?? undefined,
          maxWidth: `${props.maxWidth}px`,
          padding: props.padding ? `${props.padding}px` : undefined,
        }}
      >
        <QuranText text={props.text} fontSize={props.fontSize} label={props.title} />
      </div>
    </div>
  )
}

function TextToolbar(props: TextExportProps) {
  const [key, setKey] = useState(props.value)
  const [synced, setSynced] = useState(props.value)
  if (synced !== props.value) {
    setSynced(props.value)
    setKey(props.value)
  }

  return (
    <ExportToolbar title={props.title}>
      <form
        className="flex items-end gap-1"
        onSubmit={(event) => {
          event.preventDefault()
          if (key.trim()) visitExport({ [props.kind]: key.trim() })
        }}
      >
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Previous ${props.kind}`}
          disabled={!props.previousKey}
          onClick={() => props.previousKey && visitExport({ [props.kind]: props.previousKey })}
        >
          <ChevronLeftIcon />
        </Button>
        <ToolbarField id="export-key" label={props.keyLabel}>
          <Input id="export-key" className="w-28" value={key} onChange={(event) => setKey(event.target.value)} />
        </ToolbarField>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Next ${props.kind}`}
          disabled={!props.nextKey}
          onClick={() => props.nextKey && visitExport({ [props.kind]: props.nextKey })}
        >
          <ChevronRightIcon />
        </Button>
      </form>
      <ToolbarField id="export-script" label="Script">
        <Select
          id="export-script"
          value={props.script}
          onChange={(event) => visitExport({ script: event.target.value })}
        >
          {props.scripts.map((script) => (
            <option key={script.value} value={script.value}>
              {script.label}
            </option>
          ))}
        </Select>
      </ToolbarField>
      <SizeSlider value={props.fontSize} />
      <CopyButton text={() => props.fileName} label="Copy file name" />
    </ExportToolbar>
  )
}

// The label follows the thumb; the page reloads once the pointer or key lets go.
function SizeSlider({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  const [synced, setSynced] = useState(value)
  if (synced !== value) {
    setSynced(value)
    setShown(value)
  }
  const commit = (input: HTMLInputElement) => {
    if (Number(input.value) !== value) visitExport({ font_size: input.value })
  }
  return (
    <ToolbarField id="export-size" label={`Size (${shown}px)`}>
      <input
        id="export-size"
        type="range"
        min={8}
        max={200}
        value={shown}
        className="w-32"
        onChange={(event) => setShown(Number(event.target.value))}
        onPointerUp={(event) => commit(event.currentTarget)}
        onKeyUp={(event) => SLIDER_KEYS.has(event.key) && commit(event.currentTarget)}
      />
    </ToolbarField>
  )
}
