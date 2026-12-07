import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { fakeQul, runCli, tempDir } from './helpers.mjs'

const bin = fileURLToPath(new URL('../bin/qul.mjs', import.meta.url))

test('the package has no runtime dependencies', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.bin.qul, './bin/qul.mjs')
  assert.equal(pkg.dependencies, undefined)
})

test('qul --help runs under node with no install step', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [bin, '--help'])
  assert.match(stdout, /^Usage:$/m)
  assert.match(stdout, /qul auth login \[--manual\]/)
})

test('usage errors exit 2', async () => {
  for (const name of ['frobnicate', 'toString', 'constructor', '__proto__']) {
    const unknown = await runCli([name])
    assert.equal(unknown.code, 2, name)
    assert.match(unknown.stderr, new RegExp(`Unknown command: ${name}`))
  }
  const option = await runCli(['auth', 'status', '--json'])
  assert.equal(option.code, 2)
  assert.match(option.stderr, /Unknown option '--json'/)
})

test('qul auth login exits as soon as the browser callback is answered', { timeout: 5000 }, async (t) => {
  const qul = await fakeQul(t)
  const env = { PATH: process.env.PATH, QUL_BASE_URL: qul.origin, QUL_CONFIG_DIR: await tempDir(t) }
  const child = spawn(process.execPath, [bin, 'auth', 'login'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => child.kill())
  let stderr = ''
  let page
  child.stderr.on('data', (chunk) => {
    stderr += chunk
    const url = stderr.match(/http:\/\/\S+\/cli\/authorize\S+/)?.[0]
    if (url && !page) page = fetch(url).then((response) => response.text())
  })
  const [code] = await once(child, 'exit')
  assert.equal(code, 0, stderr)
  assert.match(await page, /You can close this tab/)
})
