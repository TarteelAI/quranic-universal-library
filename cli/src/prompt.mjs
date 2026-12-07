import { createInterface } from 'node:readline'

// One trimmed line from stdin: the first line, or what stdin held when it ended without a newline
// (a pipe, Ctrl-D), or '' when it ended empty.
export async function ask(ctx, question) {
  const prompt = createInterface({ input: ctx.stdin, terminal: false })
  try {
    ctx.stderr.write(question)
    return await new Promise((resolve) => {
      prompt.once('line', (line) => resolve(line.trim()))
      prompt.once('close', () => resolve(''))
    })
  } finally {
    prompt.close()
  }
}
