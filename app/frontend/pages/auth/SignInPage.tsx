import { Link, useForm } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field, PasswordInput } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/misc'
import { newUserPassword, usersSessions } from '@/routes'
import type { UsersSessionsNew } from '@/types/serializers'

// /users/sign_in. The form posts to Devise; a wrong email or password comes back as the
// `email` error (Users::FailureApp) and keeps the email, and a sign-in leaves with a full visit
// to where the visitor was going.
export default function SignInPage({ email }: UsersSessionsNew) {
  const form = useForm({ email, password: '', remember_me: false })
  const { data, errors } = form

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({ user: { ...fields, remember_me: fields.remember_me ? '1' : '0' } }))
    form.post(usersSessions.create().url, { onError: () => form.reset('password') })
  }

  return (
    <SiteShell>
      <AuthCard page="sign-in" title="Welcome back" description="Sign in to download resources and contribute to QUL.">
        <form onSubmit={submit} className="flex flex-col gap-5">
          {errors.email && (
            <p
              role="alert"
              className="rounded-lg border border-error/30 bg-error-subtle px-3.5 py-2.5 text-sm text-error"
            >
              {errors.email.join(' ')}
            </p>
          )}
          <Field id="sign-in-email" label="Email">
            {(control) => (
              <Input
                {...control}
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={data.email}
                onChange={(event) => form.setData('email', event.target.value)}
              />
            )}
          </Field>
          <Field
            id="sign-in-password"
            label="Password"
            action={
              <Link
                href={newUserPassword().url}
                className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot your password?
              </Link>
            }
          >
            {(control) => (
              <PasswordInput
                {...control}
                required
                autoComplete="current-password"
                value={data.password}
                onChange={(event) => form.setData('password', event.target.value)}
              />
            )}
          </Field>
          <div className="flex items-center gap-2.5">
            <Checkbox
              id="sign-in-remember"
              checked={data.remember_me}
              onCheckedChange={(checked) => form.setData('remember_me', checked === true)}
            />
            <Label htmlFor="sign-in-remember" className="font-normal">
              Remember me on this device
            </Label>
          </div>
          <Button type="submit" size="lg" disabled={form.processing}>
            Sign in
          </Button>
        </form>
      </AuthCard>
    </SiteShell>
  )
}
