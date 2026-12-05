import { randomBytes } from 'node:crypto'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isSecure } from './config.mjs'
import { CliError } from './errors.mjs'

export const LOCK_FILE = 'qul.lock'

// qul.lock v1: { version: 1, qul_base_url, resources: { <slug>: Entry } }, written with sorted
// slugs and this field order so the same datasets always give the same bytes.
const FIELDS = {
  type: 'string',
  format: 'string',
  file_type: 'string',
  file_id: 'number',
  md5: 'string|null',
  byte_size: 'number',
  updated_at: 'string',
  local_path: 'string',
  extracted: 'boolean',
  licence: 'string|null',
}

function typeOf(value) {
  return value === null ? 'null' : typeof value
}

function isOrigin(value) {
  const url = typeof value === 'string' && URL.parse(value)
  return Boolean(url) && isSecure(url) && url.origin === value
}

// A project-relative POSIX path that names a file below the project, on any OS: no drive letter,
// backslash or NUL, and every segment a real name (no empty, . or .. segment).
function projectFile(path) {
  return !/^[a-z]:|[\\\0]/i.test(path) && path.split('/').every((part) => part && part !== '.' && part !== '..')
}

export function validateLock(lock) {
  const fail = (problem) => {
    throw new CliError(`${LOCK_FILE} is not a valid v1 lockfile: ${problem}.`)
  }
  if (typeOf(lock) !== 'object' || Array.isArray(lock)) fail('it is not a JSON object')
  if (lock.version !== 1) fail(`version is ${JSON.stringify(lock.version)}, expected 1`)
  if (!isOrigin(lock.qul_base_url)) fail('qul_base_url must be an https origin (http only for localhost)')
  if (typeOf(lock.resources) !== 'object' || Array.isArray(lock.resources)) fail('resources is not an object')
  for (const [slug, entry] of Object.entries(lock.resources)) {
    if (typeOf(entry) !== 'object') fail(`resources.${slug} is not an object`)
    for (const [field, type] of Object.entries(FIELDS)) {
      if (!type.split('|').includes(typeOf(entry[field]))) fail(`resources.${slug}.${field} must be ${type}`)
    }
    if (!projectFile(entry.local_path)) fail(`resources.${slug}.local_path must be a file path inside the project`)
  }
  return lock
}

// The lockfile in `dir`, or null when there is none.
export async function readLock(dir) {
  let text
  try {
    text = await readFile(join(dir, LOCK_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  try {
    return validateLock(JSON.parse(text))
  } catch (error) {
    if (error instanceof SyntaxError) throw new CliError(`${LOCK_FILE} is not valid JSON: ${error.message}`)
    throw error
  }
}

export function serializeLock(lock) {
  // No prototype, so a slug such as __proto__ is a key like any other.
  const resources = Object.create(null)
  for (const slug of Object.keys(lock.resources).sort()) {
    const entry = lock.resources[slug]
    resources[slug] = Object.fromEntries(Object.keys(FIELDS).map((field) => [field, entry[field]]))
  }
  return `${JSON.stringify({ version: 1, qul_base_url: lock.qul_base_url, resources }, null, 2)}\n`
}

// Atomic: a reader sees the old lockfile or the new one, never half of one.
export async function writeLock(dir, lock) {
  const text = serializeLock(validateLock(lock))
  const path = join(dir, LOCK_FILE)
  const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(tmp, text, { flag: 'wx' })
    await rename(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}
