import assert from 'node:assert/strict'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { readLock, serializeLock, validateLock, writeLock } from '../src/lock.mjs'
import { tempDir } from './helpers.mjs'

const entry = {
  type: 'translation',
  format: 'sqlite',
  file_type: 'sqlite',
  file_id: 7,
  md5: '0cc175b9c0f1b6a831c399e269772661',
  byte_size: 1,
  updated_at: '2026-11-01T00:00:00Z',
  local_path: 'qul/clear-quran/clear-quran.sqlite.zip',
  extracted: false,
  licence: 'CC BY 4.0',
}

test('qul.lock v1 is written deterministically: sorted slugs, fixed field order', async (t) => {
  const dir = await tempDir(t)
  const shuffled = Object.fromEntries(Object.entries(entry).reverse())
  const lock = { qul_base_url: 'https://qul.tarteel.ai', version: 1, resources: { zeta: shuffled, alpha: entry } }
  await writeLock(dir, lock)
  const text = await readFile(join(dir, 'qul.lock'), 'utf8')
  assert.equal(text, serializeLock({ ...lock, resources: { alpha: entry, zeta: entry } }))
  assert.deepEqual(Object.keys(JSON.parse(text)), ['version', 'qul_base_url', 'resources'])
  assert.deepEqual(Object.keys(JSON.parse(text).resources), ['alpha', 'zeta'])
  assert.deepEqual(Object.keys(JSON.parse(text).resources.zeta), Object.keys(entry))
  assert.ok(text.endsWith('}\n'))
  assert.deepEqual(await readLock(dir), JSON.parse(text))
})

test('a missing lockfile reads as null', async (t) => {
  assert.equal(await readLock(await tempDir(t)), null)
})

test('invalid lockfiles are rejected with the field at fault', async (t) => {
  const base = { version: 1, qul_base_url: 'https://qul.tarteel.ai', resources: { a: entry } }
  assert.throws(() => validateLock({ ...base, version: 2 }), /version is 2, expected 1/)
  for (const qul_base_url of [
    undefined,
    '',
    'https://qul.tarteel.ai/',
    'https://qul.tarteel.ai/x',
    'ftp://qul.tarteel.ai',
    'http://qul.tarteel.ai',
    'http://128.0.0.1',
  ]) {
    assert.throws(() => validateLock({ ...base, qul_base_url }), /qul_base_url must be an https origin/)
  }
  for (const qul_base_url of [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://127.1.2.3',
    'http://[::1]:3000',
  ]) {
    assert.doesNotThrow(() => validateLock({ ...base, qul_base_url }), qul_base_url)
  }
  assert.throws(() => validateLock({ ...base, resources: { a: { ...entry, md5: 5 } } }), /resources\.a\.md5 must be/)
  assert.throws(() => validateLock({ ...base, resources: { a: { ...entry, extracted: 'yes' } } }), /extracted/)
  for (const local_path of [
    '../x',
    'a/../../x',
    '',
    '.',
    './',
    'qul/',
    '/x',
    'a//b',
    'C:/x.zip',
    'c:x.zip',
    '\\x.zip',
    'a\0b',
  ]) {
    assert.throws(
      () => validateLock({ ...base, resources: { a: { ...entry, local_path } } }),
      /local_path must be a file path inside the project/,
      JSON.stringify(local_path),
    )
  }
  assert.doesNotThrow(() => validateLock({ ...base, resources: { a: { ...entry, md5: null, licence: null } } }))
  const dir = await tempDir(t)
  await writeFile(join(dir, 'qul.lock'), '{ not json')
  await assert.rejects(readLock(dir), /qul\.lock is not valid JSON/)
})

test('a slug named __proto__ is written and read back as a slug', async (t) => {
  const dir = await tempDir(t)
  const resources = JSON.parse(`{"__proto__": ${JSON.stringify(entry)}}`)
  await writeLock(dir, { version: 1, qul_base_url: 'https://qul.tarteel.ai', resources })
  assert.deepEqual(Object.keys((await readLock(dir)).resources), ['__proto__'])
})

test('a failed rename into qul.lock leaves no temporary file behind', async (t) => {
  const dir = await tempDir(t)
  await mkdir(join(dir, 'qul.lock'))
  const lock = { version: 1, qul_base_url: 'https://qul.tarteel.ai', resources: { a: entry } }
  await assert.rejects(writeLock(dir, lock))
  assert.deepEqual(await readdir(dir), ['qul.lock'])
})
