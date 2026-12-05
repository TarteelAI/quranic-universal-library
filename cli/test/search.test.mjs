import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fakeQul, json, runCli } from './helpers.mjs'

const entry = (fields) => ({
  summary: '',
  languages: [],
  granularity: 'ayah',
  script_family: null,
  rendering: null,
  status: 'stable',
  superseded_by: null,
  formats: ['json'],
  requires: [],
  pairs_with: [],
  licence: null,
  restricted: false,
  updated_on: null,
  ...fields,
})

const RESOURCES = [
  entry({
    slug: 'clear-quran',
    type: 'translation',
    name: 'The Clear Quran',
    summary: 'Modern English translation',
    languages: [{ code: 'en', name: 'English' }],
    formats: ['json', 'sqlite'],
  }),
  entry({
    slug: 'urdu-maududi',
    type: 'translation',
    name: 'Tafheem ul Quran',
    languages: [{ code: 'ur', name: 'Urdu' }],
    formats: ['sqlite'],
    status: 'superseded',
    superseded_by: 'urdu-maududi-v2',
  }),
  entry({
    slug: 'qpc-hafs',
    type: 'quran-script',
    name: 'QPC Hafs script',
    script_family: 'madani',
    formats: ['json', 'sqlite'],
  }),
  entry({
    slug: 'indopak-nastaleeq',
    type: 'quran-script',
    name: 'IndoPak Nastaleeq',
    script_family: 'indopak',
    formats: ['sqlite'],
    restricted: true,
  }),
]

async function search(t, args) {
  const qul = await fakeQul(t, {
    routes: { 'GET /api/catalog/index.json': (_req, res) => json(res, 200, { resources: RESOURCES }) },
  })
  const result = await runCli(['search', ...args], { env: { QUL_BASE_URL: qul.origin } })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(qul.requests[0].headers.authorization, undefined, 'the public index is fetched without a token')
  return result
}

const slugs = async (t, args) => JSON.parse((await search(t, [...args, '--json'])).stdout).map((r) => r.slug)

test('search filters by every query word across slug, name, summary, type and languages', async (t) => {
  assert.deepEqual(await slugs(t, ['english', 'modern']), ['clear-quran'])
  assert.deepEqual(await slugs(t, ['TRANSLATION']), ['clear-quran', 'urdu-maududi'])
  assert.deepEqual(await slugs(t, ['urdu', 'tafheem']), ['urdu-maududi'])
  assert.deepEqual(
    await slugs(t, []),
    RESOURCES.map((r) => r.slug),
  )
})

test('search filters by type, language, format and script', async (t) => {
  assert.deepEqual(await slugs(t, ['--type', 'quran-script']), ['qpc-hafs', 'indopak-nastaleeq'])
  assert.deepEqual(await slugs(t, ['--language', 'ur']), ['urdu-maududi'])
  assert.deepEqual(await slugs(t, ['--language', 'English']), ['clear-quran'])
  assert.deepEqual(await slugs(t, ['--format', 'json']), ['clear-quran', 'qpc-hafs'])
  assert.deepEqual(await slugs(t, ['--script', 'IndoPak']), ['indopak-nastaleeq'])
  assert.deepEqual(await slugs(t, ['--type', 'translation', '--format', 'sqlite', 'urdu']), ['urdu-maududi'])
})

test('search --json prints the full index entries as a JSON array', async (t) => {
  const { stdout } = await search(t, ['--type', 'translation', '--json'])
  assert.deepEqual(JSON.parse(stdout), RESOURCES.slice(0, 2))
  assert.deepEqual(JSON.parse((await search(t, ['nothing-matches', '--json'])).stdout), [])
})

test('search prints a table with superseded and restricted notes', async (t) => {
  const { stdout } = await search(t, ['--type', 'translation'])
  assert.match(stdout, /^clear-quran\s+translation\s+json,sqlite\s+en\s+The Clear Quran$/m)
  assert.match(stdout, /Tafheem ul Quran \(superseded by urdu-maududi-v2\)$/m)
  assert.match(stdout, /2 resources\./)
  assert.match((await search(t, ['--script', 'indopak'])).stdout, /IndoPak Nastaleeq \(restricted\)$/m)
  assert.equal((await search(t, ['nothing-matches'])).stdout, 'No resources match.\n')
})
