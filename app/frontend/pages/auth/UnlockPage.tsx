import { useForm, usePage } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usersUnlocks } from '@/routes'

// /users/unlock/new. Devise answers every request the same way (paranoid mode): sign-in, with a
// notice that the link was sent if the email has an account. An unlock link that unlocks nothing
// comes here with the reason as the `unlock` error.
export default function UnlockPage() {
  const form = useForm({ email: '' })
  // The unlock link is a full page load, so its error is in the page's errors, not the form's.
  const unlock = (usePage().props.errors as Record<string, string[] | undefined>).unlock

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({ user: fields }))
    form.post(usersUnlocks.create().url)
  }

  return (
    <SiteShell>
      <AuthCard
        page="unlock"
        title="Unlock your account"
        description="Enter your account's email and we will send a link that unlocks it."
      >
        <form onSubmit={submit} className="flex flex-col gap-5">
          {unlock && (
            <p
              role="alert"
              className="rounded-lg border border-error/30 bg-error-subtle px-3.5 py-2.5 text-sm text-error"
            >
              {unlock.join(' ')}
            </p>
          )}
          <Field id="unlock-email" label="Email" errors={form.errors.email}>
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
            Send the unlock link
          </Button>
        </form>
      </AuthCard>
    </SiteShell>
  )
}
