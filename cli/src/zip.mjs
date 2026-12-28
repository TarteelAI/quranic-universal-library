import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'
import { CliError } from './errors.mjs'
import { isGitDirectory, lstatOrNull, makeDirectories } from './fs.mjs'

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const S_IFMT = 0o170000
const S_IFLNK = 0o120000
// Bounds on what one archive may expand to, far above any QUL export.
const MAX_ENTRIES = 20_000
const MAX_TOTAL_SIZE = 1024 ** 3
// O_NOFOLLOW (Windows has none) backs extractZip's lstat check against a link made in between.
const { O_CREAT, O_EXCL, O_NOFOLLOW = 0, O_TRUNC, O_WRONLY } = constants

// A ZIP starts with a local file header, or is an empty archive (its end record alone).
export function isZip(buffer) {
  if (buffer.length < 4) return false
  const signature = buffer.readUInt32LE(0)
  return signature === LOCAL || (signature === EOCD && buffer.length >= 22)
}

function fail(message) {
  throw new CliError(`Cannot extract the archive: ${message}.`)
}

// The end of central directory record sits in the last 22 + 65535 (comment) bytes, and its comment
// length must reach the exact end of the buffer (ignoring EOCD magic bytes inside the comment).
function endOfCentralDirectory(buffer) {
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 22 - 0xffff); at--) {
    if (buffer.readUInt32LE(at) === EOCD && buffer.readUInt16LE(at + 20) === buffer.length - at - 22) return at
  }
  return fail('no ZIP end of central directory')
}

// A relative path that stays inside `root`, or a failure naming the entry. Directory entries such as
// `.` or `./` resolve to `root` itself and are allowed.
function safePath(root, name, directory) {
  const path = name.replaceAll('\\', '/')
  if (path.includes('\0') || path.startsWith('/') || /^[a-z]:/i.test(path) || path.split('/').includes('..')) {
    fail(`entry "${name}" points outside the destination`)
  }
  if (path.split('/').some(isGitDirectory)) fail(`entry "${name}" points into a .git directory`)
  const target = resolve(root, path)
  if (target !== root && !target.startsWith(root + sep)) fail(`entry "${name}" points outside the destination`)
  if (target === root && !directory) fail(`entry "${name}" points outside the destination`)
  return target
}

// Pass 1: validates the central directory, every entry path, symlink bits, ZIP64 markers, local
// headers, entry count and total uncompressed size without inflating any data.
export function scanZip(buffer, root, { maxEntries = MAX_ENTRIES, maxTotalSize = MAX_TOTAL_SIZE } = {}) {
  const eocd = endOfCentralDirectory(buffer)
  const count = buffer.readUInt16LE(eocd + 10)
  let at = buffer.readUInt32LE(eocd + 16)
  if (count === 0xffff || at === 0xffffffff) fail('ZIP64 archives are not supported')
  if (count > maxEntries) fail(`it has more than ${maxEntries} entries`)
  const entries = []
  let totalSize = 0
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CENTRAL) fail('corrupt central directory')
    const flags = buffer.readUInt16LE(at + 8)
    const method = buffer.readUInt16LE(at + 10)
    const crc = buffer.readUInt32LE(at + 16)
    const compressedSize = buffer.readUInt32LE(at + 20)
    const size = buffer.readUInt32LE(at + 24)
    const nameLength = buffer.readUInt16LE(at + 28)
    const next = at + 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32)
    if (next > buffer.length) fail('corrupt central directory')
    const mode = buffer.readUInt32LE(at + 38) >>> 16
    const offset = buffer.readUInt32LE(at + 42)
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength)
    at = next

    const directory = name.endsWith('/') || name === '.'
    const path = safePath(root, name, directory)
    if ((mode & S_IFMT) === S_IFLNK) fail(`entry "${name}" is a symbolic link`)
    if (compressedSize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) {
      fail('ZIP64 archives are not supported')
    }
    if (directory) {
      entries.push({ name, path, directory: true })
      continue
    }
    if (flags & 1) fail(`entry "${name}" is encrypted`)
    if (method !== 0 && method !== 8) fail(`entry "${name}" uses compression method ${method}`)
    if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== LOCAL) {
      fail(`entry "${name}" has no local header`)
    }
    const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28)
    if (start + compressedSize > buffer.length) fail(`entry "${name}" is truncated`)
    totalSize += size
    if (totalSize > maxTotalSize) fail(`it expands to more than ${maxTotalSize} bytes`)
    entries.push({ name, path, directory: false, method, crc, start, compressedSize, size })
  }
  return entries
}

function inflateEntry(buffer, entry) {
  const raw = buffer.subarray(entry.start, entry.start + entry.compressedSize)
  let data
  try {
    data = entry.method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(entry.size, 1) })
  } catch {
    fail(`entry "${entry.name}" does not inflate to its declared size`)
  }
  if (data.length !== entry.size || crc32(data) !== entry.crc) fail(`entry "${entry.name}" fails its CRC-32 check`)
  return data
}

// Pass 2: extracts a ZIP into `dir`, inflating and writing one entry at a time after pass 1 has
// validated the whole archive. Existing files are replaced, or kept when `overwrite` is false; a
// symbolic link in the way is never followed. Returns the number of files written.
export async function extractZip(buffer, dir, { overwrite = true, ...limits } = {}) {
  const root = resolve(dir)
  let written = 0
  for (const entry of scanZip(buffer, root, limits)) {
    if (entry.directory) {
      await makeDirectories(root, entry.path, fail)
      continue
    }
    const data = inflateEntry(buffer, entry)
    await makeDirectories(root, dirname(entry.path), fail)
    if ((await lstatOrNull(entry.path))?.isSymbolicLink()) fail(`${entry.path} is a symbolic link`)
    let file
    try {
      file = await open(entry.path, O_WRONLY | O_CREAT | O_NOFOLLOW | (overwrite ? O_TRUNC : O_EXCL))
    } catch (error) {
      if (error.code === 'EEXIST') continue
      if (error.code === 'ELOOP') fail(`${entry.path} is a symbolic link`)
      throw error
    }
    try {
      await file.writeFile(data)
    } finally {
      await file.close()
    }
    written++
  }
  return written
}
