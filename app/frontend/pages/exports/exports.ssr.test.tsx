// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { ayahProps, mushafPageProps, mushafProps, wordProps } from '@/test/exports'
import { renderPageOnServer } from '@/test/inertia'

import AyahExportPage from './AyahExportPage'
import MushafExportPage from './MushafExportPage'
import MushafPageExportPage from './MushafPageExportPage'
import WordExportPage from './WordExportPage'

describe('export pages on the server', () => {
  it('draws a word in #content with its file name and no toolbar', async () => {
    const { body } = await renderPageOnServer(WordExportPage, { props: wordProps })
    expect(body).toContain('id="content"')
    expect(body).toContain('data-file-name="word/code_v1/1/1/2"')
    expect(body).toContain('font-size:36px')
    expect(body).toContain('ﭑ')
    expect(body).not.toContain('class="export-toolbar')
  })

  it('draws an ayah in its text font', async () => {
    const { body } = await renderPageOnServer(AyahExportPage, { props: ayahProps })
    expect(body).toContain('data-file-name="ayah/text_qpc_hafs/1/1"')
    expect(body).toContain('font-family:&#x27;qpc-hafs&#x27;')
  })

  it('draws a mushaf page with the classes, ids and data attributes the scripts read', async () => {
    const { body } = await renderPageOnServer(MushafPageExportPage, { props: mushafPageProps })
    expect(body).toContain('data-file-name="mushaf/2/2"')
    expect(body).toMatch(/id="content" class="[^"]*tracing-mushaf/)
    expect(body).toContain('id="page-2" class="page p2-v1"')
    expect(body).toContain('class="line line--center line--surah-name" id="line-1"')
    expect(body).toContain('class="line line--center line--bismillah" id="line-2"')
    expect(body).toContain('class="line-container" data-line="3"')
    expect(body).toContain('surah002')
    expect(body).toMatch(
      /class="char char-word" id="word-1" data-word-id="1001" data-location="2:1:1" data-ayah="2:1" data-position="1" data-id="1"/,
    )
    expect(body).toContain('class="char char-end"')
  })

  it('draws a set of pages with their labels', async () => {
    const { body } = await renderPageOnServer(MushafExportPage, { props: mushafProps })
    expect(body).toMatch(/Page (<!-- -->)?2/)
    expect(body).toContain('id="page-2"')
    expect(body).not.toContain('Line checks')
  })
})
