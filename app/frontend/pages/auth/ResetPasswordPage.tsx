import { Link, useForm, usePage } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field, PasswordInput } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { newUserPassword, usersPasswords } from '@/routes'
import type { UsersPasswordsEdit } from '@/types/serializers'

// The reset token is in the session, not in the URL or the props (Users::PasswordsController).
export default function ResetPasswordPage({ passwordMinLength, passwordMaxLength }: UsersPasswordsEdit) {
  const form = useForm({ password: '' })
  // A submit without Inertia comes back by a redirect, so its errors are only in the page's props.
  const pageErrors = usePage().props.errors
  const errors = (form.hasErrors ? form.errors : pageErrors) as Record<string, string[] | undefined>
  const tokenErrors = errors.reset_password_token

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({ user: fields }))
    form.patch(usersPasswords.update().url, { onError: () => form.reset('password') })
  }

  return (
    <SiteShell>
      <AuthCard page="password" title="Choose a new password" description="You will be signed in once it is saved.">
        <form onSubmit={submit} className="flex flex-col gap-5">
          {tokenErrors && (
            <p
              role="alert"
              className="rounded-lg border border-error/30 bg-error-subtle px-3.5 py-2.5 text-sm text-error"
            >
              {tokenErrors.join(' ')}{' '}
              <Link href={newUserPassword().url} className="font-medium underline underline-offset-4">
                Ask for a new link
              </Link>
            </p>
          )}
          <Field
            id="reset-password"
            label="New password"
            hint={`At least ${passwordMinLength} characters.`}
            errors={errors.password}
          >
            {(control) => (
              <PasswordInput
                {...control}
                required
                autoFocus
                autoComplete="new-password"
                minLength={passwordMinLength}
                maxLength={passwordMaxLength}
                value={form.data.password}
                onChange={(event) => form.setData('password', event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" size="lg" disabled={form.processing}>
            Save the new password
          </Button>
        </form>
      </AuthCard>
    </SiteShell>
  )
}
