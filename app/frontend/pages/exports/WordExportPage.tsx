import { TextExport } from '@/components/exports/text-export'
import type { ExportsPagesWord } from '@/types/serializers'

export default function WordExportPage(props: ExportsPagesWord) {
  return (
    <TextExport
      kind="word"
      title={`Word ${props.location}`}
      keyLabel="Word"
      value={props.location}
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
