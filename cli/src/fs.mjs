import { randomBytes } from 'node:crypto'
import { lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

// A path segment that names Git's own directory, also as Windows and macOS spell it (`.GIT`,
// `.git.`, `git~1`). Nothing qul writes may land there.
export function isGitDirectory(segment) {
  return /^(\.git|git~1)[ .]*(:|$)/i.test(segment)
}

export async function lstatOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// Makes `root` and the directories below it down to `path`, one at a time, refusing a symbolic
// link among them: a link already in the destination (a cloned repository's) must not carry a
// write outside it. Links above `root` are the user's own and are followed. `refuse` throws.
export async function makeDirectories(root, path, refuse) {
  let dir = root
  for (const part of ['', ...relative(root, path).split(sep).filter(Boolean)]) {
    dir = join(dir, part)
    const stats = await lstatOrNull(dir)
    if (!stats) await mkdir(dir, { recursive: dir === root })
    else if (stats.isSymbolicLink()) refuse(`${dir} is a symbolic link`)
    else if (!stats.isDirectory()) refuse(`${dir} is not a directory`)
  }
}

// Atomic write: a reader sees the old file or the new one, never half of one.
export async function writeAtomic(path, text, { mode } = {}) {
  const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(tmp, text, mode === undefined ? { flag: 'wx' } : { mode, flag: 'wx' })
    await rename(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}
