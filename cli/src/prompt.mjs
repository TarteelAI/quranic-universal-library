import { createInterface } from 'node:readline/promises'

// One trimmed line from stdin, or '' when stdin ends first (EOF, Ctrl-D): readline's question()
// alone never settles once its input closes.
export async function ask(ctx, question) {
  const prompt = createInterface({ input: ctx.stdin, output: ctx.stderr, terminal: false })
  const closed = new AbortController()
  prompt.once('close', () => closed.abort())
  try {
    return (await prompt.question(question, { signal: closed.signal })).trim()
  } catch (error) {
    if (error.name === 'AbortError') return ''
    throw error
  } finally {
    prompt.close()
  }
}
