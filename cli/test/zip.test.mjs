import assert from 'node:assert/strict'
import { mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { extractZip, isZip } from '../src/zip.mjs'
import { zip } from './catalog.mjs'
import { tempDir } from './helpers.mjs'

test('extracts Store and Deflate entries, with directories', async (t) => {
  const dir = await tempDir(t)
  const text = 'بسم الله الرحمن الرحيم\n'.repeat(200)
  const archive = zip([
    { name: 'data/', method: 0 },
    { name: 'data/quran.json', data: text, method: 8 },
    { name: 'README.txt', data: 'stored as is', method: 0 },
    { name: 'empty.txt', data: '', method: 8 },
  ])
  assert.equal(await extractZip(archive, dir), 3)
  assert.equal(await readFile(join(dir, 'data/quran.json'), 'utf8'), text)
  assert.equal(await readFile(join(dir, 'README.txt'), 'utf8'), 'stored as is')
  assert.equal(await readFile(join(dir, 'empty.txt'), 'utf8'), '')
})

test('keeps existing files when overwrite is false', async (t) => {
  const dir = await tempDir(t)
  await writeFile(join(dir, 'a.txt'), 'local')
  const archive = zip([
    { name: 'a.txt', data: 'archived' },
    { name: 'b.txt', data: 'archived' },
  ])
  assert.equal(await extractZip(archive, dir, { overwrite: false }), 1)
  assert.equal(await readFile(join(dir, 'a.txt'), 'utf8'), 'local')
  assert.equal(await extractZip(archive, dir), 2)
  assert.equal(await readFile(join(dir, 'a.txt'), 'utf8'), 'archived')
})

for (const name of ['../evil.txt', 'data/../../evil.txt', '/etc/evil.txt', '..\\evil.txt', 'C:/evil.txt']) {
  test(`rejects the zip-slip entry ${name} and writes nothing`, async (t) => {
    const dir = await tempDir(t)
    const archive = zip([
      { name: 'fine.txt', data: 'ok' },
      { name, data: 'pwned' },
    ])
    await assert.rejects(extractZip(archive, join(dir, 'out')), /points outside the destination/)
    assert.deepEqual(await readdir(dir), [])
  })
}

test('rejects an entry in a .git directory and writes nothing', async (t) => {
  const dir = await tempDir(t)
  for (const name of ['.git/config', 'data/.Git/hooks/x']) {
    await assert.rejects(extractZip(zip([{ name, data: 'x' }]), join(dir, 'out')), /points into a \.git directory/)
  }
  assert.equal(await extractZip(zip([{ name: '.gitignore', data: 'x' }]), join(dir, 'ok')), 1)
  assert.deepEqual(await readdir(dir), ['ok'])
})

test('rejects symbolic links, unsupported methods and corrupt data', async (t) => {
  const dir = await tempDir(t)
  await assert.rejects(
    extractZip(zip([{ name: 'link', data: '/etc/passwd', method: 0, mode: 0o120777 }]), dir),
    /is a symbolic link/,
  )
  const bzip = zip([{ name: 'a.txt', data: 'x', method: 0 }])
  bzip.writeUInt16LE(12, 8) // local header method
  bzip.writeUInt16LE(12, 30 + 5 + 1 + 10) // central directory method
  await assert.rejects(extractZip(bzip, dir), /compression method 12/)
  const flipped = zip([{ name: 'a.txt', data: 'hello world', method: 0 }])
  flipped[30 + 5] ^= 0xff
  await assert.rejects(extractZip(flipped, dir), /CRC-32/)
  await assert.rejects(extractZip(Buffer.from('not a zip at all, just text'), dir), /no ZIP end of central directory/)
  assert.deepEqual(await readdir(dir), [])
})

test('never writes through a symbolic link already in the destination', async (t) => {
  const dir = await tempDir(t)
  const outside = join(dir, 'outside')
  const out = join(dir, 'out')
  await mkdir(outside)
  await mkdir(out)
  await writeFile(join(outside, 'quran.json'), 'safe')
  await symlink(join(outside, 'quran.json'), join(out, 'quran.json'))
  await symlink(outside, join(out, 'docs'))
  await symlink(outside, join(dir, 'linked'))

  await assert.rejects(extractZip(zip([{ name: 'quran.json', data: 'pwned' }]), out), /quran\.json is a symbolic link/)
  await assert.rejects(extractZip(zip([{ name: 'docs/quran.json', data: 'pwned' }]), out), /docs is a symbolic link/)
  await assert.rejects(extractZip(zip([{ name: 'docs/new.txt', data: 'pwned' }]), out), /docs is a symbolic link/)
  await assert.rejects(extractZip(zip([{ name: 'new.txt', data: 'pwned' }]), join(dir, 'linked')), /is a symbolic link/)
  assert.equal(await readFile(join(outside, 'quran.json'), 'utf8'), 'safe')
  assert.deepEqual(await readdir(outside), ['quran.json'])
})

test('caps the entries and the uncompressed size before inflating anything', async (t) => {
  const dir = await tempDir(t)
  const two = zip([
    { name: 'a.txt', data: 'a' },
    { name: 'b.txt', data: 'b' },
  ])
  await assert.rejects(extractZip(two, dir, { maxEntries: 1 }), /more than 1 entries/)
  await assert.rejects(
    extractZip(zip([{ name: 'a.txt', data: 'x'.repeat(100) }]), dir, { maxTotalSize: 99 }),
    /more than 99 bytes/,
  )
  // One byte that claims to expand to 2 GiB: refused by the default cap, never inflated.
  const bomb = zip([{ name: 'a', data: 'x', method: 0 }])
  bomb.writeUInt32LE(0x80000000, bomb.length - 22 - 47 + 24)
  await assert.rejects(extractZip(bomb, dir), /more than 1073741824 bytes/)
  assert.deepEqual(await readdir(dir), [])
})

test('extracts archives with ./ root directory entries and EOCD comments containing EOCD magic', async (t) => {
  const dir = await tempDir(t)
  const archive = zip([
    { name: './', method: 0 },
    { name: './data.txt', data: 'hello', method: 8 },
  ])
  // Append a comment that itself contains the 0x06054b50 EOCD signature.
  const comment = Buffer.from([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00])
  const withComment = Buffer.concat([archive, comment])
  withComment.writeUInt16LE(comment.length, archive.length - 2)
  assert.equal(await extractZip(withComment, dir), 1)
  assert.equal(await readFile(join(dir, 'data.txt'), 'utf8'), 'hello')
})

test('rejects per-entry ZIP64 markers with a clear message', async (t) => {
  const dir = await tempDir(t)
  const zip64 = zip([{ name: 'a', data: 'x', method: 0 }])
  zip64.writeUInt32LE(0xffffffff, zip64.length - 22 - 47 + 24)
  await assert.rejects(extractZip(zip64, dir), /ZIP64 archives are not supported/)
  assert.deepEqual(await readdir(dir), [])
})

test('an empty archive is a ZIP with nothing to extract', async (t) => {
  const empty = zip([])
  assert.equal(empty.length, 22)
  assert.ok(isZip(empty))
  assert.equal(await extractZip(empty, await tempDir(t)), 0)
})
