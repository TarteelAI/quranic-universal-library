import { router } from '@inertiajs/react'
import * as React from 'react'

import { Container, SiteShell } from '@/components/layout'
import { CopyButton } from '@/components/qul/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import type { CliAuthorizationsNew } from '@/types/serializers'

const inlineCode = 'rounded bg-secondary px-1.5 py-0.5 font-mono text-[13px]'

function Consent({ clientName, account, callback, action }: CliAuthorizationsNew) {
  const [processing, setProcessing] = React.useState(false)
  // Allowing leaves the site for the CLI's listener (a full visit) or comes back with the code.
  const decide = (decision: 'allow' | 'deny') =>
    router.post(action, { decision }, { onStart: () => setProcessing(true), onFinish: () => setProcessing(false) })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Authorize the QUL CLI</CardTitle>
        <CardDescription>
          <strong className="font-medium text-foreground">{clientName}</strong> asks to use your QUL account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Account</dt>
          <dd>{account}</dd>
          <dt className="text-muted-foreground">Access</dt>
          <dd>Download resources as you</dd>
          <dt className="text-muted-foreground">Sign-in code</dt>
          <dd>
            {callback ? (
              <>
                Sent to <code className={inlineCode}>{callback}</code> on this computer
              </>
            ) : (
              'Shown on this page for you to paste into your terminal'
            )}
          </dd>
        </dl>
        <p className="mt-5 text-sm text-muted-foreground">
          Continue only if you just ran <code className={inlineCode}>qul auth login</code> yourself.
        </p>
      </CardContent>
      <CardFooter className="gap-3">
        <Button onClick={() => decide('allow')} disabled={processing}>
          Authorize
        </Button>
        <Button variant="outline" onClick={() => decide('deny')} disabled={processing}>
          Cancel
        </Button>
      </CardFooter>
    </Card>
  )
}

function IssuedCode({ code, ttlMinutes }: { code: string; ttlMinutes: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Paste this code into your terminal</CardTitle>
        <CardDescription>
          It works once, for the next {ttlMinutes} minutes. You can close this page afterwards.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-lg bg-secondary px-3 py-2.5 font-mono text-sm">{code}</code>
          <CopyButton text={() => code} />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Never share this code with anyone. Anyone with this code can download files on your behalf.
        </p>
      </CardContent>
    </Card>
  )
}

function Refused({ problems }: { problems: string[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>This sign-in link cannot be used</CardTitle>
        <CardDescription>
          Run <code className={inlineCode}>qul auth login</code> again from your terminal.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex list-disc flex-col gap-1 ps-5 text-sm">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

// /cli/authorize (Cli::AuthorizationsController): the signed-in user lets the qul CLI act for them.
// The page asks for consent, says why a request is refused, or shows the code of an allowed
// manual-mode request.
export default function AuthorizePage(props: CliAuthorizationsNew) {
  let content: React.ReactNode
  if (props.problems.length > 0) content = <Refused problems={props.problems} />
  else if (props.code) content = <IssuedCode code={props.code} ttlMinutes={props.ttlMinutes} />
  else content = <Consent {...props} />

  return (
    <SiteShell>
      <Container className="max-w-xl py-16">{content}</Container>
    </SiteShell>
  )
}
