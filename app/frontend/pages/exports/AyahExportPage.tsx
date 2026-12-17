import { TextExport } from '@/components/exports/text-export'
import type { ExportsPagesAyah } from '@/types/serializers'

// /exports/ayah: one ayah in one script, for scripts/export.js (Exports::PagesController#ayah).
export default function AyahExportPage(props: ExportsPagesAyah) {
  return (
    <TextExport
      kind="ayah"
      title={`Ayah ${props.verseKey}`}
      keyLabel="Ayah"
      value={props.verseKey}
      previousKey={props.previousKey}
      nextKey={props.nextKey}
      fileName={props.fileName}
      fontSize={props.fontSize}
      color={props.color}
      maxWidth={props.maxWidth}
      padding={props.padding}
      cssClass={props.cssClass}
      script={props.script}
      scripts={props.scripts}
      text={props.text}
    />
  )
}
