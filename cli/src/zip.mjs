import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'
import { CliError } from './errors.mjs'

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const S_IFMT = 0o170000
const S_IFLNK = 0o120000

export function isZip(buffer) {
  return buffer.length >= 4 && buffer.readUInt32LE(0) === LOCAL
}

function fail(message) {
  throw new CliError(`Cannot extract the archive: ${message}.`)
}

// The end of central directory record sits in the last 22 + 65535 (comment) bytes.
function endOfCentralDirectory(buffer) {
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 22 - 0xffff); at--) {
    if (buffer.readUInt32LE(at) === EOCD) return at
  }
  return fail('no ZIP end of central directory')
}

// A relative path that stays inside `root`, or a failure naming the entry.
function safePath(root, name) {
  const path = name.replaceAll('\\', '/')
  if (path.includes('\0') || path.startsWith('/') || /^[a-z]:/i.test(path) || path.split('/').includes('..')) {
    fail(`entry "${name}" points outside the destination`)
  }
  const target = resolve(root, path)
  if (!target.startsWith(root + sep)) fail(`entry "${name}" points outside the destination`)
  return target
}

// Every entry of a ZIP (Store or Deflate, no ZIP64, no encryption), checked against its size and
// CRC-32. Nothing is written until the whole archive has been read and every path checked.
export function readZip(buffer, root) {
  const eocd = endOfCentralDirectory(buffer)
  const count = buffer.readUInt16LE(eocd + 10)
  let at = buffer.readUInt32LE(eocd + 16)
  if (count === 0xffff || at === 0xffffffff) fail('ZIP64 archives are not supported')
  const entries = []
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CENTRAL) fail('corrupt central directory')
    const flags = buffer.readUInt16LE(at + 8)
    const method = buffer.readUInt16LE(at + 10)
    const crc = buffer.readUInt32LE(at + 16)
    const compressedSize = buffer.readUInt32LE(at + 20)
    const size = buffer.readUInt32LE(at + 24)
    const nameLength = buffer.readUInt16LE(at + 28)
    const next = at + 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32)
    const mode = buffer.readUInt32LE(at + 38) >>> 16
    const offset = buffer.readUInt32LE(at + 42)
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength)
    at = next

    const path = safePath(root, name)
    if ((mode & S_IFMT) === S_IFLNK) fail(`entry "${name}" is a symbolic link`)
    if (name.endsWith('/')) {
      entries.push({ name, path, directory: true })
      continue
    }
    if (flags & 1) fail(`entry "${name}" is encrypted`)
    if (method !== 0 && method !== 8) fail(`entry "${name}" uses compression method ${method}`)
    if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== LOCAL)
      fail(`entry "${name}" has no local header`)
    const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28)
    const raw = buffer.subarray(start, start + compressedSize)
    if (raw.length !== compressedSize) fail(`entry "${name}" is truncated`)
    let data
    try {
      data = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) })
    } catch {
      fail(`entry "${name}" does not inflate to its declared size`)
    }
    if (data.length !== size || crc32(data) !== crc) fail(`entry "${name}" fails its CRC-32 check`)
    entries.push({ name, path, data })
  }
  return entries
}

// Extracts a ZIP into `dir`. Existing files are replaced, or kept when `overwrite` is false.
// Returns the number of files written.
export async function extractZip(buffer, dir, { overwrite = true } = {}) {
  const root = resolve(dir)
  let written = 0
  for (const entry of readZip(buffer, root)) {
    if (entry.directory) {
      await mkdir(entry.path, { recursive: true })
      continue
    }
    await mkdir(dirname(entry.path), { recursive: true })
    try {
      await writeFile(entry.path, entry.data, { flag: overwrite ? 'w' : 'wx' })
      written++
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  return written
}
