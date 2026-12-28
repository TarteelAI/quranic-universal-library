import { ExportStyles, ExportToolbar, useToolbarVisible } from '@/components/exports/export-shell'
import { MushafFonts, MushafPage, MushafUnavailable } from '@/components/exports/mushaf-page'
import { FileNameCopy, MushafControls, Pager } from '@/components/exports/mushaf-toolbar'
import type { ExportsPagesMushafPage } from '@/types/serializers'

export default function MushafPageExportPage(props: ExportsPagesMushafPage) {
  const { pages } = props
  const toolbar = useToolbarVisible()
  const page = pages.pages[0]
  return (
    <div className="export-root">
      <ExportStyles />
      <MushafFonts pages={pages} />
      {toolbar && (
        <ExportToolbar title={`${pages.mushaf.name}, page ${props.pageNumber}`}>
          <MushafControls pages={pages} cssClass={props.cssClass} outlineFont={props.outlineFont} />
          <Pager label="Page" param="page_number" value={props.pageNumber} last={pages.mushaf.pagesCount} />
          <FileNameCopy fileName={props.fileName} />
        </ExportToolbar>
      )}
      {/* No #content when there is nothing to draw, so a capture fails instead of saving the message. */}
      {pages.rendering === 'none' || !page ? (
        <MushafUnavailable name={pages.mushaf.name} />
      ) : (
        <div
          id="content"
          className={['export-mushaf', 'mushaf_page', props.color && 'custom-color', props.cssClass]
            .filter(Boolean)
            .join(' ')}
          data-file-name={props.fileName}
          style={{ color: props.color ?? undefined, padding: props.padding ? `${props.padding}px` : undefined }}
        >
          <MushafPage page={page} pages={pages} />
        </div>
      )}
    </div>
  )
}
