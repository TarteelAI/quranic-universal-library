import { parseArgs } from 'node:util'
import { login, logout, status } from './auth.mjs'
import { baseUrl } from './config.mjs'
import { add, check, install, update } from './datasets.mjs'
import { CliError } from './errors.mjs'
import { CLIENT } from './http.mjs'
import { search } from './search.mjs'

const HELP = `qul: find, download and keep Quranic Universal Library datasets up to date

Usage:
  qul auth login [--manual]       Sign in through the browser (--manual: paste a code instead,
                                  for SSH or headless machines; no local port is opened)
  qul auth status                 Show who the token belongs to and the site's download mode
  qul auth logout                 Revoke the stored token and delete it
  qul search [query] [--type <type>] [--language <code|name>] [--format <format>]
             [--script <madani|indopak|other>] [--json]
                                  Search the published catalog
  qul add <slug|kit>... [--kit] [--format <format>] [--dir <dir>] [--extract] [--yes]
                                  Download resources (and what they require) into <dir>
                                  (default qul/), verify them and record them in qul.lock.
                                  --kit: the names are starter kits. --extract: unpack ZIPs.
                                  --format: a format (json) or a file type, for one of several
                                  files of a format (woff2, translation-text-chunk.json)
                                  --yes: no confirmation prompt on a terminal
  qul install [--force]           Restore the files listed in qul.lock that are missing or
                                  changed locally (--force: download every file again)
  qul check [--json] [--exit-code]
                                  Compare qul.lock with QUL's current files and changelogs
                                  (--exit-code: exit 1 when anything changed)
  qul update [slug...]            Download newer files for qul.lock (all, or the slugs named)

Environment:
  QUL_BASE_URL    QUL site (default https://qul.tarteel.ai)
  QUL_TOKEN       Token to use instead of the stored one (CI, agents)
  QUL_CONFIG_DIR  Where credentials.json lives (default ~/.config/qul)
  QUL_NO_OPEN=1   Never open a browser; print the sign-in URL only
`

const string = { type: 'string' }
const boolean = { type: 'boolean' }

const COMMANDS = {
  'auth login': { options: { manual: boolean }, run: (ctx, { values }) => login(ctx, values) },
  'auth status': { run: (ctx) => status(ctx) },
  'auth logout': { run: (ctx) => logout(ctx) },
  search: {
    options: { type: string, language: string, format: string, script: string, json: boolean },
    positionals: true,
    run: (ctx, { values, positionals }) => search(ctx, positionals.join(' '), values),
  },
  add: {
    options: { kit: boolean, format: string, dir: string, extract: boolean, yes: boolean },
    positionals: true,
    run: (ctx, { values, positionals }) => add(ctx, positionals, values),
  },
  install: { options: { force: boolean }, run: (ctx, { values }) => install(ctx, values) },
  check: { options: { json: boolean, 'exit-code': boolean }, run: (ctx, { values }) => check(ctx, values) },
  update: { positionals: true, run: (ctx, { positionals }) => update(ctx, positionals) },
}

function usageError(message) {
  return new CliError(`${message}\nRun \`qul --help\` for usage.`, { exitCode: 2 })
}

function parse(argv) {
  const [first, second] = argv
  const name = first === 'auth' ? `auth ${second ?? ''}`.trim() : first
  const command = Object.hasOwn(COMMANDS, name) && COMMANDS[name]
  if (!command) throw usageError(name ? `Unknown command: ${name}` : 'Missing command.')
  try {
    const args = parseArgs({
      args: argv.slice(name.split(' ').length),
      options: command.options ?? {},
      allowPositionals: command.positionals ?? false,
      strict: true,
    })
    return { command, args }
  } catch (error) {
    throw usageError(error.message)
  }
}

// Runs one qul command and returns its exit code. Everything it reads or writes outside the
// network and the files it manages comes through ctx, so tests can drive it in-process.
export async function run(argv, overrides = {}) {
  const env = overrides.env ?? process.env
  const stdout = overrides.stdout ?? process.stdout
  const stderr = overrides.stderr ?? process.stderr
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    stdout.write(HELP)
    return 0
  }
  if (argv[0] === '--version' || argv[0] === '-v') {
    stdout.write(`${CLIENT}\n`)
    return 0
  }
  try {
    const { command, args } = parse(argv)
    const ctx = {
      env,
      stdout,
      stderr,
      cwd: overrides.cwd ?? process.cwd(),
      stdin: overrides.stdin ?? process.stdin,
      openUrl: overrides.openUrl,
      baseUrl: baseUrl(env),
    }
    return (await command.run(ctx, args)) ?? 0
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    stderr.write(`qul: ${error.message}\n`)
    return error.exitCode
  }
}
