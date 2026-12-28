import { useForm, usePage } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usersConfirmations } from '@/routes'

// /users/confirmation/new. Devise answers every request the same way (paranoid mode): sign-in,
// with a notice that the link was sent if the email has an account. A confirmation link that
// confirms nothing comes here with the reason as the `confirmation` error.
export default function ResendConfirmationPage() {
  const form = useForm({ email: '' })
  // The confirmation link is a full page load, so its error is in the page's errors, not the form's.
  const confirmation = (usePage().props.errors as Record<string, string[] | undefined>).confirmation

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({ user: fields }))
    form.post(usersConfirmations.create().url)
  }

  return (
    <SiteShell>
      <AuthCard
        page="confirmation"
        title="Resend the confirmation email"
        description="Enter your account's email and we will send the confirmation link again."
      >
        <form onSubmit={submit} className="flex flex-col gap-5">
          {confirmation && (
            <p
              role="alert"
              className="rounded-lg border border-error/30 bg-error-subtle px-3.5 py-2.5 text-sm text-error"
            >
              {confirmation.join(' ')}
            </p>
          )}
          <Field id="confirmation-email" label="Email" errors={form.errors.email}>
            {(control) => (
              <Input
                {...control}
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={form.data.email}
                onChange={(event) => form.setData('email', event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" size="lg" disabled={form.processing}>
            Send the link again
          </Button>
        </form>
      </AuthCard>
    </SiteShell>
  )
}
