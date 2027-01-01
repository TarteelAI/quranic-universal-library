import type {
  CatalogCard,
  CatalogSection,
  CatalogResourceCard,
  CatalogResourcesIndex,
  CatalogResourcesShow,
  CatalogType,
  CatalogTypesShow,
} from '@/types/serializers'

const translation = {
  key: 'translation',
  label: 'Translation',
  title: 'Translations',
  summary: 'Ayah by ayah and word by word translations in many languages.',
  description: 'Translations of the Quran in many languages.',
  category: { key: 'translation', label: 'Translation' },
} satisfies CatalogType

const tafsir = {
  key: 'tafsir',
  label: 'Tafsir',
  title: 'Tafsirs',
  summary: 'Short and detailed commentaries.',
  description: 'Commentaries on the Quran in many languages.',
  category: { key: 'tafsir', label: 'Tafsir' },
} satisfies CatalogType

function card(version: { id: number; name: string; type: string }, fields: Partial<CatalogCard> = {}): CatalogCard {
  const { id, name, type } = version
  return {
    key: `resource:${id}`,
    title: name,
    type,
    ids: [id],
    category: 'translation',
    count: null,
    heading: null,
    ...fields,
  }
}

const sections: CatalogSection[] = [
  { key: 'recitation', label: 'Recitations', type: 'recitation', count: 3, category: 'audio' },
  { key: 'translation', label: 'Translations', type: 'translation', count: 2, category: 'translation' },
  { key: 'tafsir', label: 'Tafsirs', type: 'tafsir', count: 1, category: 'tafsir' },
  { key: 'data', label: 'Quran data', type: null, count: 4, category: 'metadata' },
]

const timings = [
  { key: 'word', label: 'Word timings' },
  { key: 'ayah', label: 'Ayah timings' },
  { key: 'none', label: 'No timing' },
]

// Props of catalog/TypePage, shaped like Catalog::TypesShowResource.
export const typePageProps: CatalogTypesShow = {
  type: translation,
  types: [translation, tafsir],
  resources: [
    {
      id: 1,
      name: 'Sahih International',
      version: 'Sahih International',
      facts: [],
      recording: null,
      timing: null,
      audioFiles: null,
      hours: null,
      type: 'translation',
      toParam: 'sahih-international',
      summary: 'English translation of the Quran, ayah by ayah.',
      formats: ['json', 'sqlite'],
      language: 'English',
      granularity: 'Ayah by Ayah',
      status: 'stable',
      scriptFamily: null,
      previewKind: 'text',
      previewVersion: '0123456789ab',
      supersededBy: null,
    },
    {
      id: 2,
      name: 'Word by word in Urdu',
      version: 'Word by word',
      facts: [],
      recording: null,
      timing: null,
      audioFiles: null,
      hours: null,
      type: 'translation',
      toParam: '2',
      summary: null,
      formats: [],
      language: null,
      granularity: 'Word by word',
      status: 'stable',
      scriptFamily: null,
      previewKind: 'text',
      previewVersion: '0123456789ab',
      supersededBy: null,
    },
  ],
  statuses: [
    { key: 'stable', label: 'Stable' },
    { key: 'beta', label: 'Beta' },
    { key: 'legacy', label: 'Legacy' },
    { key: 'superseded', label: 'Superseded' },
  ],
  cards: [
    card({ id: 1, name: 'Sahih International', type: 'translation' }),
    card({ id: 2, name: 'Word by word in Urdu', type: 'translation' }),
  ],
  sections,
  view: 'grid',
  timings,
  formats: [
    { key: 'json', label: 'JSON' },
    { key: 'sqlite', label: 'SQLite' },
  ],
  sorts: [
    { key: 'popular', label: 'Most downloaded' },
    { key: 'name', label: 'Name' },
    { key: 'updated', label: 'Recently updated' },
  ],
  total: 2,
  search: null,
  pick: null,
  guidePath: '/docs/resource-translations',
  comparison: null,
}

const layoutType = {
  key: 'mushaf-layout',
  label: 'Mushaf layout',
  title: 'Mushaf layouts',
  summary: 'Page, line and word positions of printed mushaf editions.',
  description: 'Page, line and word positions of printed mushaf editions.',
  category: { key: 'layout', label: 'Mushaf layouts' },
} satisfies CatalogType

function layout(id: number, name: string, fields: Partial<CatalogResourceCard> = {}): CatalogResourceCard {
  return {
    id,
    name,
    type: 'mushaf-layout',
    toParam: name.toLowerCase().replaceAll(' ', '-'),
    summary: null,
    formats: ['json'],
    language: null,
    granularity: null,
    status: 'stable',
    scriptFamily: 'Madani',
    previewKind: 'layout',
    previewVersion: '0123456789ab',
    version: name,
    facts: ['15 lines', '604 pages'],
    recording: null,
    timing: null,
    audioFiles: null,
    hours: null,
    supersededBy: null,
    ...fields,
  }
}

const qpcV2 = { id: 3, name: 'QPC V2 Font', type: 'font', toParam: 'qpc-v2-font' }

const layouts = [
  layout(10, 'KFGQPC V2 layout'),
  layout(11, 'Indopak 15 lines', { scriptFamily: 'IndoPak' }),
  layout(12, 'Mushaf Qatar'),
  layout(13, 'Old Indopak layout', { status: 'legacy', scriptFamily: 'IndoPak' }),
  layout(14, 'KFGQPC V2 layout (Old)', {
    status: 'superseded',
    supersededBy: { id: 10, name: 'KFGQPC V2 layout', type: 'mushaf-layout', toParam: 'kfgqpc-v2-layout' },
  }),
]

// Props of a type page with status data: three current layouts, a legacy one
// and a superseded one, and the comparison table.
export const layoutPageProps: CatalogTypesShow = {
  ...typePageProps,
  type: layoutType,
  types: [layoutType, translation],
  resources: layouts,
  cards: layouts.map((entry) => card(entry, { category: 'layout' })),
  total: 5,
  pick: 'Use the layout of the printed mushaf that your readers know.',
  comparison: {
    columns: [
      { key: 'script_family', label: 'Script family' },
      { key: 'pages', label: 'Pages' },
      { key: 'lines_per_page', label: 'Lines per page' },
      { key: 'rendering', label: 'Rendering' },
      { key: 'font', label: 'Font' },
      { key: 'status', label: 'Status' },
    ],
    rows: [
      {
        id: 10,
        name: 'KFGQPC V2 layout',
        type: 'mushaf-layout',
        toParam: 'kfgqpc-v2-layout',
        status: 'stable',
        scriptFamily: 'Madani',
        rendering: 'Glyph font for each page',
        pages: 604,
        linesPerPage: 15,
        font: qpcV2,
      },
      {
        id: 13,
        name: 'Old Indopak layout',
        type: 'mushaf-layout',
        toParam: 'old-indopak-layout',
        status: 'legacy',
        scriptFamily: null,
        rendering: null,
        pages: null,
        linesPerPage: null,
        font: null,
      },
    ],
  },
}

// Props of catalog/CatalogPage, shaped like Catalog::ResourcesIndexResource.
export const catalogPageProps: CatalogResourcesIndex = {
  total: 2,
  page: 1,
  pages: 1,
  filters: {
    q: '',
    category: null,
    section: null,
    type: [],
    language: [],
    script: [],
    format: [],
    granularity: [],
    status: [],
    timing: [],
    style: [],
    riwayah: [],
    work: [],
    rendering: [],
    use: [],
    lines: [],
    sort: 'popular',
    page: 1,
    view: 'grid',
  },
  groups: null,
  overview: null,
  phrases: [],
  sections,
  cards: [
    card({ id: 1, name: 'Sahih International', type: 'translation' }),
    card({ id: 3, name: 'Tafsir Ibn Kathir', type: 'tafsir' }, { category: 'tafsir' }),
  ],
  results: [
    {
      id: 1,
      name: 'Sahih International',
      version: 'Sahih International',
      facts: [],
      recording: null,
      timing: null,
      audioFiles: null,
      hours: null,
      type: 'translation',
      toParam: 'sahih-international',
      summary: 'English translation of the Quran, ayah by ayah.',
      language: 'English',
      granularity: '1_ayah',
      formats: ['json', 'sqlite'],
      status: 'stable',
      previewKind: 'text',
      previewVersion: '0123456789ab',
    },
    {
      id: 3,
      name: 'Tafsir Ibn Kathir',
      version: 'Tafsir Ibn Kathir',
      facts: [],
      recording: null,
      timing: null,
      audioFiles: null,
      hours: null,
      type: 'tafsir',
      toParam: 'tafsir-ibn-kathir',
      summary: null,
      language: null,
      granularity: 'n_ayah',
      formats: ['json'],
      status: 'stable',
      previewKind: null,
      previewVersion: null,
    },
  ],
  facets: {
    category: [
      { value: 'translation', count: 1 },
      { value: 'tafsir', count: 1 },
    ],
    type: [
      { value: 'translation', count: 1 },
      { value: 'tafsir', count: 1 },
    ],
    language: [{ value: 'en', count: 1 }],
    script: [
      { value: 'madani', count: 2 },
      { value: 'indopak', count: 1 },
    ],
    format: [
      { value: 'json', count: 2 },
      { value: 'sqlite', count: 1 },
    ],
    granularity: [
      { value: '1_ayah', count: 1 },
      { value: 'n_ayah', count: 1 },
    ],
    status: [{ value: 'stable', count: 2 }],
    section: [],
    timing: [],
    style: [],
    riwayah: [],
    work: [],
    rendering: [],
    use: [],
    lines: [],
  },
  vocabularies: {
    types: [
      { ...translation, filters: ['language', 'granularity'] },
      { ...tafsir, filters: ['language'] },
    ],
    languages: [{ key: 'en', name: 'English', nativeName: 'English' }],
    scriptFamilies: [
      { key: 'madani', label: 'Madani' },
      { key: 'indopak', label: 'IndoPak' },
      { key: 'other', label: 'Other scripts' },
    ],
    formats: [
      { key: 'json', label: 'JSON' },
      { key: 'sqlite', label: 'SQLite' },
    ],
    granularities: [
      { key: '1_ayah', label: 'Ayah by ayah' },
      { key: 'n_ayah', label: 'Multiple ayahs' },
    ],
    timings,
    renderings: [],
    fontUses: [],
    styles: [],
    riwayat: [],
    works: [],
    statuses: [{ key: 'stable', label: 'Stable' }],
    sorts: [
      { key: 'popular', label: 'Most downloaded' },
      { key: 'name', label: 'Name' },
      { key: 'updated', label: 'Recently updated' },
    ],
  },
}

// Props of catalog/ResourcePage, shaped like Catalog::ResourcesShowResource: a tafsir with two
// SQLite files and one JSON file, two relation groups and a changelog.
export const resourcePageProps: CatalogResourcesShow = {
  resource: {
    id: 7,
    name: 'Tafsir Ibn Kathir',
    type: 'tafsir',
    toParam: 'tafsir-ibn-kathir',
    status: 'stable',
    scriptFamily: null,
    language: 'English',
    granularity: 'Ayah by Ayah',
    summary: 'English tafsir, ayah by ayah. JSON and SQLite files.',
    info: '<p>An abridged <strong>English</strong> edition.</p>',
    supersededBy: null,
  },
  type: tafsir,
  statuses: [
    { key: 'stable', label: 'Stable' },
    { key: 'beta', label: 'Beta' },
    { key: 'legacy', label: 'Legacy' },
    { key: 'superseded', label: 'Superseded' },
  ],
  files: [
    {
      id: 11,
      name: 'simple.sqlite',
      filename: 'simple.sqlite.zip',
      format: 'sqlite',
      formatLabel: 'SQLite',
      byteSize: 5_347_738,
      md5: 'd41d8cd98f00b204e9800998ecf8427e',
    },
    {
      id: 12,
      name: 'simple.json',
      filename: 'simple.json.zip',
      format: 'json',
      formatLabel: 'JSON',
      byteSize: 812,
      md5: '0cc175b9c0f1b6a831c399e269772661',
    },
    {
      id: 13,
      name: 'translation-text-chunk.sqlite',
      filename: 'translation-text-chunk.sqlite.zip',
      format: 'sqlite',
      formatLabel: 'SQLite',
      byteSize: 1_048_576,
      md5: '92eb5ffee6ae2fec3ad71c777531578f',
    },
  ],
  facts: [
    { label: 'Granularity', value: 'Ayah by Ayah' },
    { label: 'Language', value: 'English' },
    { label: 'Formats', value: 'SQLite, JSON' },
  ],
  worksWith: [
    {
      key: 'requires',
      label: 'Requires',
      links: [
        {
          typeLabel: 'Font',
          resource: { id: 21, name: 'Digital Khatt', type: 'font', toParam: 'digital-khatt' },
        },
      ],
    },
    {
      key: 'pairs_with',
      label: 'Pairs with',
      links: [
        {
          typeLabel: 'Quran script',
          resource: { id: 22, name: 'QPC Hafs', type: 'quran-script', toParam: 'qpc-hafs' },
        },
      ],
    },
  ],
  changelog: [
    {
      id: 31,
      title: 'Fixed footnotes',
      excerpt: 'Footnotes in 2:255 are back.',
      date: '4 March 2026',
      path: '/change_logs/31',
    },
  ],
  licence: null,
  attribution: {
    line: 'Tafsir Ibn Kathir',
    qul: 'For the full licence, see https://qul.tarteel.ai/resources/tafsir/tafsir-ibn-kathir?tab=licence',
  },
  source: { label: 'Quran.com', href: 'https://quran.com' },
  release: { version: '1703808000', updatedOn: '29 December 2023' },
  formatGuide: [
    {
      kind: 'html',
      html: '<h2 id="about-tafsir-data">About tafsir data</h2><p>Tafsir is available as <strong>JSON</strong>.</p>',
      language: null,
      label: null,
      code: null,
    },
    { kind: 'code', html: null, language: null, label: 'JSON', code: '{ "2:4": "2:3" }' },
  ],
  schemas: [
    {
      name: 'SQLite columns',
      columns: [
        { name: 'ayah_key', type: null, description: 'the ayah this row is for.' },
        { name: 'text', type: null, description: 'the tafsir.' },
      ],
    },
  ],
  codeSample: { kind: 'code', html: null, language: null, label: 'JSON', code: '{ "2:4": "2:3" }' },
  tab: 'data',
  downloadMode: 'sign_in',
  download: null,
  issueUrl:
    'https://github.com/TarteelAI/quranic-universal-library/issues/new?resource_link=https%3A%2F%2Fqul.tarteel.ai%2Fresources%2Ftafsir%2Ftafsir-ibn-kathir&resource_name=Tafsir+Ibn+Kathir&resource_type=Tafsir&template=content_issue.yml',
  canDownload: true,
  restriction: null,
  guidePath: '/docs/resource-tafsirs',
}

// A licence with every part filled, for the Licence tab.
export const licenceTerms: NonNullable<CatalogResourcesShow['licence']> = {
  name: 'Charitable use only',
  title: 'QCF V4 Tajweed font notice',
  shortName: 'Charitable use only',
  summary: 'Charitable use only, not for sale.',
  url: 'https://example.test/licence',
  allowed: '<ul><li>Charitable, non-commercial use</li></ul>',
  askFirst: '<ul><li>Printing or publishing</li></ul>',
  prohibited: '<ul><li>Selling the fonts</li></ul>',
  terms: '<blockquote>NOT FOR SALE.</blockquote>',
  notes: '<p>Bundled with the V4 fonts.</p>',
  copyrightHolders: '<ul><li>King Fahd Glorious Quran Printing Complex</li></ul>',
  credits: ['<p>Font development: KFGQPC</p>'],
  specialThanks: ['<p>Dar Al-Maarifah</p>'],
  contact: { label: 'hello@qul.tarteel', href: 'mailto:hello@qul.tarteel' },
  confidence: 'published',
}

// One reciter's card: three recordings, the first in two packagings, which share a pill.
function recording(id: number, version: string, fields: Partial<CatalogResourceCard> = {}): CatalogResourceCard {
  return {
    ...typePageProps.resources[0],
    id,
    name: `Mahmoud Khalil Al-Husary (${version})`,
    type: 'recitation',
    toParam: `husary-${id}`,
    previewKind: 'recitation',
    version,
    recording: `surah-${id}`,
    timing: 'word',
    audioFiles: 'Surah by surah',
    hours: 43,
    ...fields,
  }
}
export const recordings = [
  recording(21, 'Murattal'),
  recording(22, 'Murattal', { recording: 'surah-21', audioFiles: 'Ayah by ayah', hours: null }),
  recording(23, 'Mujawwad', { timing: 'ayah', hours: 61 }),
  recording(24, 'Muallim', { timing: 'none', hours: null }),
]
export const reciterCard: CatalogCard = {
  key: 'recitation:reciter-5',
  title: 'Mahmoud Khalil Al-Husary',
  type: 'recitation',
  ids: recordings.map(({ id }) => id),
  category: 'audio',
  count: '3 recordings',
  heading: null,
}

export const cardLabels = { statuses: typePageProps.statuses, timings: typePageProps.timings }
