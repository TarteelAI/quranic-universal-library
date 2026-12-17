import { useForm } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usersPasswords } from '@/routes'

// /users/password/new. Devise answers every request the same way (paranoid mode): sign-in, with a
// notice that a link was sent if the email has an account.
export default function ForgotPasswordPage() {
  const form = useForm({ email: '' })

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({ user: fields }))
    form.post(usersPasswords.create().url)
  }

  return (
    <SiteShell>
      <AuthCard
        page="password"
        title="Forgot your password?"
        description="Enter your account's email and we will send you a link to choose a new one."
      >
        <form onSubmit={submit} className="flex flex-col gap-5">
          <Field id="password-email" label="Email" errors={form.errors.email}>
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
            Send the reset link
          </Button>
        </form>
      </AuthCard>
    </SiteShell>
  )
}
