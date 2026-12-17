import { useState } from 'react'

import { ExportStyles, ExportToolbar, useToolbarVisible } from '@/components/exports/export-shell'
import { flaggedLines, LineChecks, type Results } from '@/components/exports/line-checks'
import { MushafFonts, MushafPage, MushafUnavailable } from '@/components/exports/mushaf-page'
import { FileNameCopy, MushafControls, Pager } from '@/components/exports/mushaf-toolbar'
import type { ExportsPagesMushaf } from '@/types/serializers'

// /exports/mushaf: `per_page` pages of a mushaf one under another, to check its lines
// (Exports::PagesController#mushaf). People get the line checks; the line scripts read the pages.
export default function MushafExportPage(props: ExportsPagesMushaf) {
  const { pages } = props
  const toolbar = useToolbarVisible()
  const [justified, setJustified] = useState(true)
  const [results, setResults] = useState<Results | null>(null)
  const [shownFor, setShownFor] = useState(pages)
  // Results belong to the pages they measured.
  if (shownFor !== pages) {
    setShownFor(pages)
    setResults(null)
  }
  const flagged = flaggedLines(results)
  const first = pages.pages[0]?.number
  const last = pages.pages.at(-1)?.number

  return (
    <div className="export-root">
      <ExportStyles />
      <MushafFonts pages={pages} />
      {toolbar && (
        <>
          <ExportToolbar title={first ? `${pages.mushaf.name}, pages ${first} to ${last}` : pages.mushaf.name}>
            <MushafControls pages={pages} cssClass={props.cssClass} outlineFont={props.outlineFont} />
            <Pager label={`Set of ${props.perPage}`} param="page" value={props.page} last={props.pageCount} />
            <FileNameCopy fileName={props.fileName} />
          </ExportToolbar>
          {pages.rendering !== 'none' && (
            <LineChecks
              justified={justified}
              onJustifiedChange={setJustified}
              results={results}
              onResults={setResults}
            />
          )}
        </>
      )}
      <div
        id="content"
        className={['export-mushaf', props.cssClass, justified ? null : 'no-justify'].filter(Boolean).join(' ')}
        data-file-name={props.fileName}
      >
        {pages.rendering === 'none' && <MushafUnavailable name={pages.mushaf.name} />}
        {pages.pages.map((page) => (
          <div key={page.number}>
            <div className="page-label">Page {page.number}</div>
            <MushafPage page={page} pages={pages} flaggedLines={flagged[page.number] ?? []} />
          </div>
        ))}
      </div>
    </div>
  )
}
