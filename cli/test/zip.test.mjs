import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { extractZip } from '../src/zip.mjs'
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
