import { ExportStyles, ExportToolbar, useToolbarVisible } from '@/components/exports/export-shell'
import { MushafFonts, MushafPage, MushafUnavailable } from '@/components/exports/mushaf-page'
import { FileNameCopy, MushafControls, Pager } from '@/components/exports/mushaf-toolbar'
import type { ExportsPagesMushafPage } from '@/types/serializers'

// /exports/mushaf_page: one mushaf page, for scripts/export.js (Exports::PagesController#mushaf_page).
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
      <div
        id="content"
        className={['export-mushaf', 'mushaf_page', props.cssClass].filter(Boolean).join(' ')}
        data-file-name={props.fileName}
        style={{ color: props.color ?? undefined, padding: props.padding ? `${props.padding}px` : undefined }}
      >
        {pages.rendering === 'none' && <MushafUnavailable name={pages.mushaf.name} />}
        {page && <MushafPage page={page} pages={pages} />}
        {pages.rendering !== 'none' && !page && (
          <p className="font-sans text-sm">This mushaf has no page {props.pageNumber}.</p>
        )}
      </div>
    </div>
  )
}
