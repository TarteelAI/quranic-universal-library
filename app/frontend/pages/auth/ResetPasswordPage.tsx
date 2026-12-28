import { Link, useForm } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field, PasswordInput } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { newUserPassword, usersPasswords } from '@/routes'
import type { UsersPasswordsEdit } from '@/types/serializers'

// /users/password/edit?reset_password_token=…, the link of the reset email. A new password that
// does not save comes back with its errors, and a token that is wrong or expired says so with a
// link to ask for another; a reset signs the user in and leaves with a full visit.
export default function ResetPasswordPage({
  resetPasswordToken,
  passwordMinLength,
  passwordMaxLength,
}: UsersPasswordsEdit) {
  const form = useForm({ password: '' })
  const { errors } = form
  const tokenErrors = (errors as Record<string, string[] | undefined>).reset_password_token

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({ user: { ...fields, reset_password_token: resetPasswordToken } }))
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
