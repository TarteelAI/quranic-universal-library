// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { imagesProps } from '@/test/exports'
import { renderPageOnServer } from '@/test/inertia'

import ImageExportPage from './ImageExportPage'

describe('exports/ImageExportPage on the server', () => {
  it('renders the settings without browser globals', async () => {
    const { body } = await renderPageOnServer(ImageExportPage, { props: imagesProps, url: '/exports/images' })

    expect(body).toContain('Save Quran images')
    expect(body).toContain('Al-Baqarah')
    expect(body).toContain('Download zip')
  })
})
