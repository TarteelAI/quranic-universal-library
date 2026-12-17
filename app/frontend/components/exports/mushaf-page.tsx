import { Fragment } from 'react'

import { FontFaces, V4_PALETTE } from '@/components/previews/fonts'
import type { ExportsMushafPages, ExportsPage, FontFiles } from '@/types/serializers'

type Line = ExportsPage['lines'][number]
type Word = Line['ayahs'][number]['words'][number]

// The fonts every page of an export draws in: the pages' text fonts and the surah-name and
// bismillah fonts.
export function exportFonts(pages: ExportsMushafPages): FontFiles[] {
  return [
    ...pages.fonts,
    ...[pages.surahHeaderFont, pages.surahNameFont, pages.bismillahFont].filter((font) => font !== null),
  ]
}

export function MushafFonts({ pages }: { pages: ExportsMushafPages }) {
  return <FontFaces fonts={exportFonts(pages)} palette={pages.colourPalette ? pages.fonts : []} />
}

function lineClass(line: Line): string {
  return [
    'line',
    line.centered && 'line--center',
    line.surahNumber !== null && 'line--surah-name',
    line.bismillah && 'line--bismillah',
  ]
    .filter(Boolean)
    .join(' ')
}

function family(font: FontFiles | null): string | undefined {
  return font ? `'${font.family}'` : undefined
}

// A word as the old mushaf page drew it: `.char` with the word's location, its ayah and its
// position, which scripts/export.js and the line scripts read.
function MushafWord({ word }: { word: Word }) {
  const className = ['char', word.cssClass, `char-${word.charTypeName}`].filter(Boolean).join(' ')
  return (
    <span
      className={className}
      id={`word-${word.positionInPage}`}
      data-word-id={word.wordId ?? undefined}
      data-location={word.location ?? undefined}
      data-ayah={word.verseKey ?? undefined}
      data-position={word.position}
      data-id={word.id}
    >
      {word.imageUrl ? <img src={word.imageUrl} alt={word.location ?? ''} /> : word.text}
    </span>
  )
}

function SurahName({ number, pages }: { number: number; pages: ExportsMushafPages }) {
  return (
    <div className="surah-name">
      <div className="quran-icon surah-header" style={{ fontFamily: family(pages.surahHeaderFont) }}>
        header
        <div className="surah-icon" style={{ fontFamily: family(pages.surahNameFont) }}>
          <span>{`surah${String(number).padStart(3, '0')}`}</span> <span>surah-icon</span>
        </div>
      </div>
    </div>
  )
}

// One mushaf page with the old page's classes and ids: `.mushaf`, `.page-wrapper`,
// `#page-N.page`, then per line `.line-container[data-line]` and `.line#line-N`, holding the
// `.ayah-container` of each ayah on the line and its words.
export function MushafPage({
  page,
  pages,
  flaggedLines = [],
}: {
  page: ExportsPage
  pages: ExportsMushafPages
  flaggedLines?: number[]
}) {
  const fontCode = pages.mushaf.fontCode
  return (
    <div className={`mushaf mushaf-${fontCode} ${fontCode}`}>
      <div className="page-wrapper">
        <div
          id={`page-${page.number}`}
          className={`page p${page.number}-${fontCode}`}
          style={{
            fontFamily: page.font ? `'${page.font}'` : undefined,
            fontPalette: pages.colourPalette ? V4_PALETTE : undefined,
          }}
        >
          {page.lines.map((line) => (
            <div
              key={line.number}
              className={flaggedLines.includes(line.number) ? 'line-container line-flagged' : 'line-container'}
              data-line={line.number}
            >
              <div className={lineClass(line)} id={`line-${line.number}`}>
                {line.surahNumber !== null && <SurahName number={line.surahNumber} pages={pages} />}
                {line.bismillah && (
                  <div className="bismillah" style={{ fontFamily: family(pages.bismillahFont) }}>
                    ﷽
                  </div>
                )}
                {line.ayahs.map((ayah, index) => (
                  <Fragment key={`${ayah.verseId}-${index}`}>
                    {index > 0 && ' '}
                    <div className="ayah-container">
                      <span className="ayah" data-ayah={ayah.verseId}>
                        {ayah.words.map((word, wordIndex) => (
                          <Fragment key={word.id}>
                            {wordIndex > 0 && ' '}
                            <MushafWord word={word} />
                          </Fragment>
                        ))}
                      </span>
                    </div>
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// What an export shows when the mushaf cannot be drawn here.
export function MushafUnavailable({ name }: { name: string }) {
  return (
    <p className="font-sans text-sm" style={{ direction: 'ltr' }}>
      {name} is drawn from SVG pages or a font QUL does not serve, so it cannot be exported here.
    </p>
  )
}
