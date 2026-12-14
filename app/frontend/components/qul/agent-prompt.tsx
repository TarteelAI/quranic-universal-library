import { BotIcon } from 'lucide-react'
import * as React from 'react'

import { CopyButton } from '@/components/qul/copy-button'
import { docsPage } from '@/routes'

const SKILL_PATH = '/skill/SKILL.md'

/** The prompt that points a coding agent at QUL's skill (config/agent/SKILL.md) for `task`. */
export function agentPrompt(origin: string, task: string) {
  return `Read ${origin}${SKILL_PATH} and follow it to ${task}`
}

// "Use with an AI agent": a prompt to paste into a coding agent, which reads the official skill
// and does `task` ("add the QUL resource ... to this project."), and the qul CLI command that
// does it, when there is one. The prompt is copied with this site's address, read at click time
// so the server and the browser render the same HTML.
export function AgentPrompt({ task, command }: { task: string; command?: string }) {
  const titleId = React.useId()

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-xl bg-card p-4 text-sm shadow-xs">
      <h2 id={titleId} className="flex items-center gap-2 font-medium">
        <BotIcon className="size-4 text-muted-foreground" aria-hidden="true" /> Use with an AI agent
      </h2>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-muted-foreground">
          Read{' '}
          <a href={SKILL_PATH} className="font-mono text-xs text-foreground underline underline-offset-2">
            {SKILL_PATH}
          </a>{' '}
          and follow it to {task}
        </p>
        <CopyButton text={() => agentPrompt(window.location.origin, task)} label="Copy agent prompt" />
      </div>
      {command && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted ps-3">
          <code className="min-w-0 truncate font-mono text-xs" title={command}>
            {command}
          </code>
          <CopyButton text={() => command} label="Copy qul command" />
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        The skill guides your agent from your repository to a verified download.{' '}
        <a href={`${docsPage({ key: 'api' }).url}#the-qul-cli`} className="underline underline-offset-2">
          Get the qul CLI
        </a>
      </p>
    </section>
  )
}
