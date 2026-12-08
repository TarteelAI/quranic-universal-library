import assert from 'node:assert/strict'
import { readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fakeCatalog, file, md5, replaceBlob, zip } from './catalog.mjs'
import { runCli, tempDir } from './helpers.mjs'

// A project that has run `qul add a b c --extract`: a is a ZIP, b and c plain files.
async function added(t) {
  const files = {
    a: file(zip([{ name: 'a.json', data: 'a v1' }])),
    b: file('b v1'),
    c: file('c v1'),
  }
  const resources = Object.entries(files).map(([slug, f]) => ({ slug, type: 'tafsir', files: [f], changelog: [] }))
  const catalog = await fakeCatalog(t, { resources })
  const cwd = await tempDir(t)
  const env = { QUL_BASE_URL: catalog.origin }
  const qul = (...args) => runCli(args, { cwd, env })
  const result = await qul('add', 'a', 'b', 'c', '--extract')
  assert.equal(result.code, 0, result.stderr)
  const read = (path) => readFile(join(cwd, path), 'utf8')
  const lock = async () => JSON.parse(await read('qul.lock'))
  const path = async (slug) => join(cwd, (await lock()).resources[slug].local_path)
  return { catalog, resources, files, cwd, qul, read, lock, path }
}

const storageHits = (catalog) => catalog.storageRequests.length

test('install restores missing files and skips files that match qul.lock', async (t) => {
  const { catalog, cwd, qul, read, lock, path } = await added(t)
  const before = await read('qul.lock')
  await rm(await path('b'))
  await rm(join(cwd, 'qul/a/a.json'))
  const hits = storageHits(catalog)

  const result = await qul('install')
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /^b: restored qul\/b\/\S+$/m)
  assert.match(result.stdout, /1 restored, 2 already present\./)
  assert.equal(storageHits(catalog), hits + 1, 'only the missing file is downloaded')
  assert.equal(await readFile(await path('b'), 'utf8'), 'b v1')
  assert.equal(await read('qul/a/a.json'), 'a v1', 'a missing extracted file comes back from the archive')
  assert.equal(await read('qul.lock'), before, 'install never rewrites qul.lock')

  await writeFile(await path('c'), 'edited locally')
  assert.equal((await qul('install')).code, 0)
  assert.equal(await readFile(await path('c'), 'utf8'), 'c v1', 'a file that no longer matches is restored')
  assert.equal((await lock()).resources.c.md5, md5('c v1'))

  const forced = await qul('install', '--force')
  assert.equal(forced.code, 0)
  assert.match(forced.stdout, /3 restored, 0 already present\./)
})

test('install --force refuses a symlinked destination file and writes nothing outside the project', async (t) => {
  const { qul, path } = await added(t)
  const outside = await tempDir(t)
  const target = join(outside, 'b.json')
  await writeFile(target, 'not mine')
  await rm(await path('b'))
  await symlink(target, await path('b'))
  const result = await qul('install', '--force')
  assert.equal(result.code, 1)
  assert.match(result.stderr, /Cannot write b: \S+ is a symbolic link\./)
  assert.deepEqual(await readdir(outside), ['b.json'])
  assert.equal(await readFile(target, 'utf8'), 'not mine')
})

test('update refuses a symlinked destination file before fetching anything', async (t) => {
  const { catalog, files, qul, path } = await added(t)
  const outside = await tempDir(t)
  const target = join(outside, 'b.json')
  await writeFile(target, 'not mine')
  await rm(await path('b'))
  await symlink(target, await path('b'))
  replaceBlob(files.b, 'b v2')
  const hits = storageHits(catalog)

  const result = await qul('update', 'b')
  assert.equal(result.code, 1)
  assert.match(result.stderr, /Cannot write b: \S+ is a symbolic link\./)
  assert.equal(storageHits(catalog), hits, 'storage is never reached')
  assert.deepEqual(await readdir(outside), ['b.json'])
  assert.equal(await readFile(target, 'utf8'), 'not mine')
})

test('install fails, naming the slugs, when QUL has moved past qul.lock', async (t) => {
  const { catalog, files, qul, path } = await added(t)
  await rm(await path('b'))
  await rm(await path('c'))
  // b moved before the edge cached the manifest; c moved after, so only the live headers know.
  replaceBlob(files.b, 'b v2')
  catalog.freeze()
  replaceBlob(files.c, 'c v2')
  const hits = storageHits(catalog)

  const result = await qul('install')
  assert.equal(result.code, 1)
  assert.equal(storageHits(catalog), hits, 'the live headers stop c before storage is asked')
  assert.match(
    result.stderr,
    /QUL has moved past qul\.lock for: b, c\. Run `qul check` to see what changed, then `qul update`\./,
  )
  await assert.rejects(readFile(await path('b')), { code: 'ENOENT' })
  await assert.rejects(readFile(await path('c')), { code: 'ENOENT' }, 'the newer bytes are never written')
})

test('check classifies up to date, updated (with newer changelog) and superseded; update brings it back to 0', async (t) => {
  const { catalog, resources, files, qul, read, lock } = await added(t)
  const [a, , c] = resources
  a.changelog = [
    { id: 2, title: 'Fixed 2:255', excerpt: 'Corrected a word', date: '2026-12-02T00:00:00Z' },
    { id: 1, title: 'Initial export', excerpt: '', date: '2026-10-01T00:00:00Z' },
  ]
  replaceBlob(files.a, zip([{ name: 'a.json', data: 'a v2' }]))
  Object.assign(c, { status: 'superseded', superseded_by: 'b' })

  const human = await qul('check')
  assert.equal(human.code, 0)
  assert.match(
    human.stdout,
    /^a {2}update available \(2026-11-01 → 2026-12-02\)\n {4}2026-12-02 {2}Fixed 2:255: Corrected a word\n/m,
  )
  assert.doesNotMatch(human.stdout, /Initial export/)
  assert.match(human.stdout, /^b {2}up to date$/m)
  assert.match(human.stdout, /^c {2}up to date; superseded by b$/m)
  assert.match(human.stdout, /1 update available\. Run `qul update` to download\./)

  const json = await qul('check', '--json', '--exit-code')
  assert.equal(json.code, 1)
  const report = JSON.parse(json.stdout)
  assert.equal(report.updates, 1)
  assert.equal(report.removed, 0)
  const byslug = Object.fromEntries(report.resources.map((r) => [r.slug, r]))
  assert.equal(byslug.a.status, 'updated')
  assert.equal(byslug.a.locked.md5, (await lock()).resources.a.md5)
  assert.equal(byslug.a.current.md5, md5(files.a.bytes))
  assert.deepEqual(
    byslug.a.changelog.map((change) => change.id),
    [2],
  )
  assert.deepEqual([byslug.b.status, byslug.b.superseded], ['up_to_date', false])
  assert.deepEqual([byslug.c.status, byslug.c.superseded, byslug.c.superseded_by], ['up_to_date', true, 'b'])

  const updated = await qul('update')
  assert.equal(updated.code, 0, updated.stderr)
  assert.match(updated.stdout, /^a: updated qul\/a\/\S+ \(\w{32} → \w{32}\)$/m)
  assert.match(updated.stderr, /warning: c is superseded by b\./)
  assert.match(updated.stdout, /Updated 1 resource in qul\.lock\./)
  assert.equal(await read('qul/a/a.json'), 'a v2', 'an extracted resource is extracted again')
  const entry = (await lock()).resources.a
  assert.equal(entry.md5, md5(files.a.bytes))
  assert.equal(entry.extracted, true)

  const again = await qul('check', '--exit-code')
  assert.equal(again.code, 0)
  assert.match(again.stdout, /Everything is up to date\./)
  assert.equal(storageHits(catalog), 4, 'three adds and one update')
})

test('update verifies MD5, reconciles a stale manifest and only touches the slugs named', async (t) => {
  const { catalog, files, qul, lock } = await added(t)
  replaceBlob(files.b, 'b v2')
  replaceBlob(files.c, 'c v2')
  catalog.freeze()
  replaceBlob(files.b, 'b v3, newer than the cached manifest', '2026-12-03T00:00:00Z')

  for (const slug of ['nope', 'constructor', '__proto__']) {
    const unknown = await qul('update', slug)
    assert.equal(unknown.code, 1)
    assert.match(unknown.stderr, new RegExp(`^qul: Not in qul\\.lock: ${slug}\\. Add them with \`qul add\`\\.$`, 'm'))
  }
  const result = await qul('update', 'b')
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stderr, /note: the catalog manifest is behind the live file for b; recorded the live file\./)
  const after = (await lock()).resources
  assert.equal(after.b.md5, md5('b v3, newer than the cached manifest'))
  assert.equal(after.c.md5, md5('c v1'), 'c was not named')

  catalog.thaw()
  catalog.corrupt = true
  const corrupt = await qul('update', 'c')
  assert.equal(corrupt.code, 1)
  assert.match(corrupt.stderr, /c failed verification/)
  assert.equal((await lock()).resources.c.md5, md5('c v1'), 'qul.lock keeps the verified blob')
})

test('a lockfile pins its site: QUL_BASE_URL may not point elsewhere', async (t) => {
  const { cwd, catalog } = await added(t)
  const other = await runCli(['check'], { cwd, env: { QUL_BASE_URL: 'http://localhost:9' } })
  assert.equal(other.code, 1)
  assert.match(
    other.stderr,
    /qul\.lock was written against http:\/\/127\.0\.0\.1:\d+, but QUL_BASE_URL is http:\/\/localhost:9\./,
  )
  const unset = await runCli(['check'], { cwd, env: {} })
  assert.equal(unset.code, 0, unset.stderr)
  assert.ok(catalog.qul.requests.at(-1).path === '/api/catalog/manifest.json')
  assert.match((await runCli(['install'], { cwd: await tempDir(t) })).stderr, /No qul\.lock in .+ Add datasets/)
})

test('QUL_TOKEN never follows a lockfile to another site unless QUL_BASE_URL names it', async (t) => {
  const { cwd, catalog } = await added(t)
  const requests = catalog.qul.requests.length
  for (const command of ['install', 'check', 'update']) {
    const result = await runCli([command], { cwd, env: { QUL_TOKEN: 'qul_secret' } })
    assert.equal(result.code, 1)
    assert.match(
      result.stderr,
      /qul\.lock was written against http:\/\/127\.0\.0\.1:\d+\. QUL_TOKEN is only sent there with QUL_BASE_URL=http:\/\/127\.0\.0\.1:\d+ set\./,
    )
  }
  assert.equal(catalog.qul.requests.length, requests, 'nothing was sent to the lockfile site')
  const named = await runCli(['check'], { cwd, env: { QUL_TOKEN: 'qul_secret', QUL_BASE_URL: catalog.origin } })
  assert.equal(named.code, 0, named.stderr)
})

test('check and update report a resource that is no longer published, and keep its locked copy', async (t) => {
  const { catalog, qul, read, lock, path } = await added(t)
  const before = await read('qul.lock')
  catalog.resources = catalog.resources.filter((r) => r.slug !== 'b')

  const human = await qul('check', '--exit-code')
  assert.equal(human.code, 1)
  assert.match(human.stdout, /^b {2}no longer published$/m)
  assert.match(human.stdout, /\n1 resource is no longer published on QUL\.\n$/)
  assert.doesNotMatch(human.stdout, /Everything is up to date/)
  const report = JSON.parse((await qul('check', '--json')).stdout)
  assert.deepEqual([report.updates, report.removed], [0, 1])
  assert.equal(report.resources.find((r) => r.slug === 'b').current, null)

  const updated = await qul('update')
  assert.equal(updated.code, 0, updated.stderr)
  assert.match(updated.stderr, /warning: b is no longer published; keeping the locked copy\./)
  assert.match(updated.stdout, /Nothing to update\./)
  assert.equal(await read('qul.lock'), before)
  assert.equal(await readFile(await path('b'), 'utf8'), 'b v1')
  assert.equal((await lock()).resources.b.md5, md5('b v1'))
})

test('check and update report a resource that is now restricted, and keep its locked copy', async (t) => {
  const { catalog, resources, qul, read, path } = await added(t)
  const before = await read('qul.lock')
  resources[1].restricted = true

  const human = await qul('check', '--exit-code')
  assert.equal(human.code, 1)
  assert.match(human.stdout, /^b {2}restricted on QUL \(cannot be downloaded with qul\)$/m)
  assert.match(human.stdout, /\n1 resource is now restricted on QUL\.\n$/)
  const json = await qul('check', '--json', '--exit-code')
  assert.equal(json.code, 1)
  const report = JSON.parse(json.stdout)
  assert.deepEqual([report.updates, report.removed, report.restricted], [0, 0, 1])
  assert.equal(report.resources.find((r) => r.slug === 'b').status, 'restricted')

  const hits = storageHits(catalog)
  const updated = await qul('update')
  assert.equal(updated.code, 0, updated.stderr)
  assert.match(updated.stderr, /warning: b is now restricted on QUL; keeping the locked copy\./)
  assert.doesNotMatch(updated.stderr, /no longer published/)
  assert.match(updated.stdout, /Nothing to update\./)
  assert.equal(storageHits(catalog), hits)
  assert.equal(await read('qul.lock'), before)
  assert.equal(await readFile(await path('b'), 'utf8'), 'b v1')
})
