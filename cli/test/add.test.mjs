import assert from 'node:assert/strict'
import { mkdir, readdir, readFile, stat, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { validateLock } from '../src/lock.mjs'
import { fakeCatalog, file, md5, replaceBlob, zip } from './catalog.mjs'
import { runCli, startCli, tempDir } from './helpers.mjs'

async function project(t, options) {
  const catalog = await fakeCatalog(t, options)
  const cwd = await tempDir(t)
  const env = { QUL_BASE_URL: catalog.origin, QUL_CONFIG_DIR: await tempDir(t) }
  const qul = (args, extra = {}) => runCli(args, { cwd, env: { ...env, ...extra } })
  const lock = async () => validateLock(JSON.parse(await readFile(join(cwd, 'qul.lock'), 'utf8')))
  return { catalog, cwd, qul, lock }
}

const downloads = (catalog) => catalog.qul.requests.filter((r) => r.path.includes('/download/'))

test('add resolves a starter kit and its transitive requires, cycles included, into qul.lock', async (t) => {
  const script = { slug: 'qpc-hafs', type: 'quran-script', files: [file('script')], licence: 'CC BY 4.0' }
  const font = { slug: 'qpc-font', type: 'font', files: [file('font', { format: 'font' })], requires: ['qpc-glyphs'] }
  const glyphs = { slug: 'qpc-glyphs', type: 'glyphs', files: [file('glyphs')], requires: ['qpc-font'] }
  const translation = {
    slug: 'clear-quran',
    type: 'translation',
    files: [file('csv', { format: 'csv' }), file('sqlite', { format: 'sqlite' }), file('json')],
    requires: ['qpc-hafs'],
  }
  const unrelated = { slug: 'other', type: 'tafsir', files: [file('other')] }
  const kits = [
    {
      key: 'quran-app',
      items: [
        { resource: { slug: 'clear-quran' }, requires: ['qpc-hafs'] },
        { resource: { slug: 'qpc-font' }, requires: ['qpc-glyphs'] },
      ],
    },
  ]
  const { catalog, cwd, qul, lock } = await project(t, {
    resources: [script, font, glyphs, translation, unrelated],
    kits,
  })

  const result = await qul(['add', 'quran-app'])
  assert.equal(result.code, 0, result.stderr)
  const written = await lock()
  assert.equal(written.qul_base_url, catalog.origin)
  assert.deepEqual(Object.keys(written.resources), ['clear-quran', 'qpc-font', 'qpc-glyphs', 'qpc-hafs'])
  const json = translation.files[2]
  assert.deepEqual(written.resources['clear-quran'], {
    type: 'translation',
    format: 'json',
    file_type: 'json',
    file_id: json.id,
    md5: md5('json'),
    byte_size: 4,
    updated_at: '2026-11-01T00:00:00Z',
    local_path: `qul/clear-quran/${json.filename}`,
    extracted: false,
    licence: null,
  })
  assert.equal(written.resources['qpc-hafs'].licence, 'CC BY 4.0')
  assert.equal(written.resources['qpc-font'].format, 'font')
  assert.equal(await readFile(join(cwd, 'qul/clear-quran', json.filename), 'utf8'), 'json')
  assert.equal(downloads(catalog).length, 4)

  // --kit names only kits; --format picks a file, falling back with a warning.
  assert.match((await qul(['add', '--kit', 'clear-quran'])).stderr, /No starter kit is called "clear-quran"/)
  const sqlite = await qul(['add', 'clear-quran', 'qpc-font', '--format', 'sqlite', '--dir', 'data'])
  assert.equal(sqlite.code, 0, sqlite.stderr)
  assert.match(sqlite.stderr, /qpc-font has no sqlite file \(it has font\)/)
  assert.equal((await lock()).resources['clear-quran'].local_path, `data/clear-quran/${translation.files[1].filename}`)
  assert.match(sqlite.stdout, /qpc-font: qul\/qpc-font\/\S+ is already up to date/)
})

test('add --format picks one of several files of a format by its file type', async (t) => {
  const typed = (file_type, format) => ({ ...file(file_type, { format }), file_type })
  const { qul, lock } = await project(t, {
    resources: [
      {
        slug: 'clear-quran',
        type: 'translation',
        files: [
          typed('simple.json', 'json'),
          typed('simple.sqlite', 'sqlite'),
          typed('translation-with-footnote-tags.json', 'json'),
          typed('translation-text-chunk.json', 'json'),
        ],
      },
      {
        slug: 'recitation',
        type: 'recitation',
        files: [typed('json', 'json'), typed('letter-segments-json', 'json')],
      },
      { slug: 'qpc-font', type: 'font', files: [typed('ttf', 'font'), typed('woff2', 'font')] },
    ],
  })
  const add = async (slug, ...args) => {
    const { code, stderr } = await qul(['add', slug, ...args])
    assert.equal(code, 0, stderr)
    return { stderr, file_type: (await lock()).resources[slug].file_type }
  }

  // The format alone picks the first file, and names the others.
  const first = await add('clear-quran', '--format', 'json')
  assert.equal(first.file_type, 'simple.json')
  assert.match(
    first.stderr,
    /more than one json file; using simple\.json\. .*: translation-with-footnote-tags\.json, translation-text-chunk\.json\./,
  )
  assert.deepEqual(await add('clear-quran', '--format', 'Translation-With-Footnote-Tags.json'), {
    stderr: '',
    file_type: 'translation-with-footnote-tags.json',
  })
  // The locked file stays when it is what was asked for: no --format, or its own format.
  for (const args of [[], ['--format', 'json']]) {
    assert.deepEqual(await add('clear-quran', ...args), {
      stderr: '',
      file_type: 'translation-with-footnote-tags.json',
    })
  }
  // It also stays when it has no such file, as when --format is meant for another resource.
  const kept = await add('clear-quran', '--format', 'woff2')
  assert.equal(kept.file_type, 'translation-with-footnote-tags.json')
  assert.match(kept.stderr, /^warning: clear-quran has no woff2 file/)
  assert.equal((await add('clear-quran', '--format', 'sqlite')).file_type, 'simple.sqlite')
  // `json` is also a file type of its own here: it can be asked for by name, and still names the other.
  const segments = await add('recitation', '--format', 'letter-segments-json')
  assert.deepEqual(segments, { stderr: '', file_type: 'letter-segments-json' })
  const whole = await add('recitation', '--format', 'json')
  assert.equal(whole.file_type, 'json')
  assert.match(whole.stderr, /more than one json file; using json\. .*: letter-segments-json\./)
  assert.equal((await add('qpc-font', '--format', 'woff2')).file_type, 'woff2')
  assert.match((await add('qpc-font', '--format', 'otf')).stderr, /qpc-font has no otf file \(it has ttf, woff2\)/)
})

test('update follows the locked file type when its file was published again under another id', async (t) => {
  const typed = (bytes, file_type) => ({ ...file(bytes), file_type })
  const { catalog, qul, lock } = await project(t, {
    resources: [
      {
        slug: 'clear-quran',
        type: 'translation',
        files: [typed('plain', 'simple.json'), typed('tags', 'translation-with-footnote-tags.json')],
      },
    ],
  })
  await qul(['add', 'clear-quran', '--format', 'translation-with-footnote-tags.json'])
  const again = typed('tags, again', 'translation-with-footnote-tags.json')
  catalog.resources[0].files[1] = again
  const updated = await qul(['update'])
  assert.equal(updated.code, 0, updated.stderr)
  const { file_id, file_type } = (await lock()).resources['clear-quran']
  assert.deepEqual({ file_id, file_type }, { file_id: again.id, file_type: 'translation-with-footnote-tags.json' })
})

test('add treats Object.prototype names as unknown slugs, not as resources', async (t) => {
  const { qul } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [file('aaa')] }] })
  for (const name of ['toString', 'constructor', '__proto__']) {
    const result = await qul(['add', name])
    assert.equal(result.code, 1)
    assert.match(result.stderr, new RegExp(`^qul: No published resource or starter kit is called "${name}"\\.$`, 'm'))
  }
})

test('add warns about superseded resources and refuses restricted ones before downloading', async (t) => {
  const { catalog, cwd, qul } = await project(t, {
    resources: [
      { slug: 'old', type: 'translation', status: 'superseded', superseded_by: 'new', files: [file('old')] },
      { slug: 'orphan', type: 'translation', status: 'superseded', superseded_by: null, files: [file('orphan')] },
      { slug: 'new', type: 'translation', files: [file('new')] },
      { slug: 'needs-locked', type: 'tafsir', files: [file('a')], requires: ['locked'] },
      { slug: 'locked', type: 'tafsir', restricted: true, files: [file('secret')] },
    ],
  })
  const superseded = await qul(['add', 'old', 'orphan'])
  assert.equal(superseded.code, 0, superseded.stderr)
  assert.match(superseded.stderr, /warning: old is superseded by new; consider `qul add new`\./)
  assert.match(superseded.stderr, /warning: orphan is superseded\./)

  const before = downloads(catalog).length
  const restricted = await qul(['add', 'needs-locked'])
  assert.equal(restricted.code, 1)
  assert.match(restricted.stderr, /Restricted resources cannot be downloaded with qul: locked\. Request access on http/)
  assert.equal(downloads(catalog).length, before)
  await assert.rejects(stat(join(cwd, 'qul/needs-locked')), { code: 'ENOENT' })
  assert.match((await qul(['add', 'missing'])).stderr, /No published resource or starter kit is called "missing"/)
})

test('add downloads anonymously in public mode and sends nothing to storage but the URL', async (t) => {
  const { catalog, qul } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [file('aaa')] }] })
  assert.equal((await qul(['add', 'a'])).code, 0)
  const [first] = downloads(catalog)
  assert.equal(first.headers.authorization, undefined)
  assert.match(first.headers['x-qul-client'], /^qul-cli\//)
  assert.equal(catalog.storageRequests.length, 1)
  const storageHeaders = catalog.storageRequests[0].headers
  assert.match(storageHeaders['user-agent'], /^qul-cli\//)
  assert.equal(storageHeaders.authorization, undefined)
  assert.equal(storageHeaders['x-qul-client'], undefined)
  assert.notEqual(storageHeaders.accept, 'application/json')
})

test('add uses the token in sign_in mode and strips it on the cross-origin storage redirect', async (t) => {
  const same = file('same-origin blob')
  same.sameOrigin = true
  const { catalog, qul, lock } = await project(t, {
    downloadMode: 'sign_in',
    users: { qul_valid: { name: 'A' } },
    resources: [
      { slug: 'a', type: 'tafsir', files: [file('aaa')] },
      { slug: 'b', type: 'tafsir', files: [same] },
    ],
  })

  const anonymous = await qul(['add', 'a'])
  assert.equal(anonymous.code, 1)
  assert.match(
    anonymous.stderr,
    /Downloading a requires signing in to http:\S+ Run `qul auth login`, or set QUL_TOKEN\./,
  )

  const revoked = await qul(['add', 'a'], { QUL_TOKEN: 'qul_revoked' })
  assert.equal(revoked.code, 1)
  assert.match(revoked.stderr, /QUL rejected the token from QUL_TOKEN \(revoked or expired\)\. Run `qul auth login`/)
  assert.ok(!revoked.stderr.includes('qul_revoked'))

  const signedIn = await qul(['add', 'a', 'b'], { QUL_TOKEN: 'qul_valid' })
  assert.equal(signedIn.code, 0, signedIn.stderr)
  assert.equal(downloads(catalog).at(-1).headers.authorization, 'Bearer qul_valid')
  assert.equal(catalog.storageRequests.length, 1, 'only file a lives on the other origin')
  assert.equal(catalog.storageRequests[0].headers.authorization, undefined)
  const sameOriginBlob = catalog.qul.requests.find((r) => r.path.startsWith('/blobs/'))
  assert.equal(sameOriginBlob.headers.authorization, 'Bearer qul_valid', 'a same-origin redirect stays on QUL')
  assert.deepEqual(Object.keys((await lock()).resources), ['a', 'b'])
})

test('add discards a corrupt download and leaves no file, temp file or lock entry', async (t) => {
  const { catalog, cwd, qul } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [file('aaaa')] }] })
  catalog.corrupt = true
  const result = await qul(['add', 'a'])
  assert.equal(result.code, 1)
  assert.match(
    result.stderr,
    /a failed verification \(expected MD5 \w{32}, got MD5 \w{32}\)\. The download was discarded/,
  )
  assert.deepEqual(await readdir(join(cwd, 'qul/a')), [])
  await assert.rejects(stat(join(cwd, 'qul.lock')), { code: 'ENOENT' })
})

test('add refuses a symlinked qul/<slug> directory and writes nothing outside the project', async (t) => {
  const { catalog, cwd, qul } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [file('aaaa')] }] })
  const outside = await tempDir(t)
  await mkdir(join(cwd, 'qul'))
  await symlink(outside, join(cwd, 'qul/a'))
  const result = await qul(['add', 'a'])
  assert.equal(result.code, 1)
  assert.match(result.stderr, /Cannot write a: \S+qul\/a is a symbolic link\./)
  assert.deepEqual(await readdir(outside), [])
  assert.equal(downloads(catalog).length, 0, 'nothing is downloaded')
  await assert.rejects(stat(join(cwd, 'qul.lock')), { code: 'ENOENT' })
})

test('add reports a storage failure without echoing the signed storage URL', async (t) => {
  const { catalog, qul } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [file('aaaa')] }] })
  catalog.storageStatus = 403
  const result = await qul(['add', 'a'])
  assert.equal(result.code, 1)
  assert.match(result.stderr, /Downloading a failed: the file storage answered 403\./)
  assert.doesNotMatch(result.stderr, /signature/)
})

test('add reconciles a stale edge manifest with the live X-QUL-File-MD5 header', async (t) => {
  const f = file('version one')
  const { catalog, cwd, qul, lock } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [f] }] })
  catalog.freeze()
  replaceBlob(f, 'version two, a new export')

  const result = await qul(['add', 'a'])
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stderr, /note: the catalog manifest is behind the live file for a; recorded the live file\./)
  const entry = (await lock()).resources.a
  assert.equal(entry.md5, md5('version two, a new export'))
  assert.equal(entry.byte_size, 25)
  assert.equal(entry.updated_at, '2026-12-02T00:00:00Z', 'the live header time, in UTC')
  assert.equal(await readFile(join(cwd, entry.local_path), 'utf8'), 'version two, a new export')
})

test('add falls back to the byte size, with a warning, for a blob without an MD5', async (t) => {
  const f = file('legacy bytes', { legacy: true })
  const { catalog, qul, lock } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [f] }] })
  const result = await qul(['add', 'a'])
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stderr, /warning: QUL has no MD5 for a; only its size \(12 bytes\) was checked\./)
  assert.equal((await lock()).resources.a.md5, null)

  catalog.corrupt = true
  const again = await qul(['add', 'a'])
  assert.equal(again.code, 0, again.stderr)
  assert.match(again.stdout, /^a: \S+ is already up to date$/m)
  assert.equal(catalog.storageRequests.length, 1, 'the local copy is valid, so nothing is fetched')
})

test('add ignores live headers without a creation time instead of dating the blob 1970', async (t) => {
  const f = file('legacy bytes', { legacy: true })
  const { catalog, qul, lock } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [f] }] })
  catalog.omitHeaders = ['x-qul-file-updated-at']
  const result = await qul(['add', 'a'])
  assert.equal(result.code, 0, result.stderr)
  assert.doesNotMatch(result.stderr, /behind the live file/)
  assert.equal((await lock()).resources.a.updated_at, '2026-11-01T00:00:00Z')
})

test('add --extract unpacks a ZIP beside it and records extracted: true; zip-slip archives are refused', async (t) => {
  const archive = zip([
    { name: 'quran.json', data: '{"ayahs":[]}', method: 8 },
    { name: 'docs/README.txt', data: 'read me', method: 0 },
  ])
  const evil = zip([{ name: '../../escape.txt', data: 'pwned' }])
  const { cwd, qul, lock } = await project(t, {
    resources: [
      { slug: 'a', type: 'tafsir', files: [file(archive)] },
      { slug: 'evil', type: 'tafsir', files: [file(evil)] },
    ],
  })
  const result = await qul(['add', 'a', '--extract'])
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /extracted 2 files into qul\/a$/m)
  assert.equal(await readFile(join(cwd, 'qul/a/quran.json'), 'utf8'), '{"ayahs":[]}')
  assert.equal(await readFile(join(cwd, 'qul/a/docs/README.txt'), 'utf8'), 'read me')
  assert.equal((await lock()).resources.a.extracted, true)

  const slip = await qul(['add', 'evil', '--extract'])
  assert.equal(slip.code, 1)
  assert.match(slip.stderr, /entry "\.\.\/\.\.\/escape\.txt" points outside the destination/)
  await assert.rejects(stat(join(cwd, 'escape.txt')), { code: 'ENOENT' })
  assert.equal((await lock()).resources.evil, undefined)
})

test('add asks before downloading on a terminal unless --yes', async (t) => {
  const { catalog, cwd } = await project(t, { resources: [{ slug: 'a', type: 'tafsir', files: [file('aaa')] }] })
  const env = { QUL_BASE_URL: catalog.origin }
  const declined = startCli(['add', 'a'], { cwd, env, tty: true })
  await declined.stderr.waitFor(/Add 1 resource \(0\.00 MB\): a\? \[y\/N\] /)
  declined.stdin.write('n\n')
  assert.equal(await declined.exit, 1)
  assert.match(declined.stderr.text, /Nothing was added\./)
  assert.equal(downloads(catalog).length, 0)

  const ended = startCli(['add', 'a'], { cwd, env, tty: true })
  await ended.stderr.waitFor(/\[y\/N\] /)
  ended.stdin.end()
  assert.equal(await ended.exit, 1, 'stdin ending (Ctrl-D) declines')
  assert.match(ended.stderr.text, /Nothing was added\./)
  assert.equal(downloads(catalog).length, 0)

  const accepted = startCli(['add', 'a'], { cwd, env, tty: true })
  await accepted.stderr.waitFor(/\[y\/N\] /)
  accepted.stdin.write('y\n')
  assert.equal(await accepted.exit, 0, accepted.stderr.text)

  const yes = await runCli(['add', 'a', '--yes'], { cwd, env })
  assert.equal(yes.code, 0)
  assert.doesNotMatch(yes.stderr, /\[y\/N\]/)
})
