import { useForm, usePage } from '@inertiajs/react'
import * as React from 'react'

import { SiteShell } from '@/components/layout'
import { AuthCard } from '@/components/qul/auth'
import { Field, PasswordInput } from '@/components/qul/form-field'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/misc'
import { usersRegistrations } from '@/routes'
import type { UsersRegistrationsNew } from '@/types/serializers'

export default function SignUpPage({ passwordMinLength, passwordMaxLength }: UsersRegistrationsNew) {
  const form = useForm({ first_name: '', last_name: '', email: '', password: '', add_to_mailing_list: false })
  const { data } = form
  // A submit without Inertia comes back by a redirect, so its errors are only in the page's props.
  const pageErrors = usePage().props.errors
  const errors = (form.hasErrors ? form.errors : pageErrors) as Partial<Record<keyof typeof data, string[]>>

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((fields) => ({
      user: { ...fields, add_to_mailing_list: fields.add_to_mailing_list ? '1' : '0' },
    }))
    form.post(usersRegistrations.create().url, { onError: () => form.reset('password') })
  }

  const text = (key: 'first_name' | 'last_name' | 'email') => ({
    value: data[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => form.setData(key, event.target.value),
  })

  return (
    <SiteShell>
      <AuthCard
        page="sign-up"
        title="Create your account"
        description="Download resources, request new ones and contribute to QUL. It is free."
      >
        <form onSubmit={submit} className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="sign-up-first-name" label="First name" errors={errors.first_name}>
              {(control) => (
                <Input
                  {...control}
                  required
                  autoFocus
                  autoComplete="given-name"
                  maxLength={50}
                  {...text('first_name')}
                />
              )}
            </Field>
            <Field id="sign-up-last-name" label="Last name" errors={errors.last_name}>
              {(control) => (
                <Input {...control} required autoComplete="family-name" maxLength={50} {...text('last_name')} />
              )}
            </Field>
          </div>
          <Field
            id="sign-up-email"
            label="Email"
            hint="We send a link to this address to confirm it."
            errors={errors.email}
          >
            {(control) => <Input {...control} type="email" required autoComplete="email" {...text('email')} />}
          </Field>
          <Field
            id="sign-up-password"
            label="Password"
            hint={`At least ${passwordMinLength} characters.`}
            errors={errors.password}
          >
            {(control) => (
              <PasswordInput
                {...control}
                required
                autoComplete="new-password"
                minLength={passwordMinLength}
                maxLength={passwordMaxLength}
                value={data.password}
                onChange={(event) => form.setData('password', event.target.value)}
              />
            )}
          </Field>
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="sign-up-mailing-list"
              className="mt-0.5"
              checked={data.add_to_mailing_list}
              onCheckedChange={(checked) => form.setData('add_to_mailing_list', checked === true)}
            />
            <Label htmlFor="sign-up-mailing-list" className="leading-snug font-normal">
              Sign me up for the Tarteel mailing list
            </Label>
          </div>
          <Button type="submit" size="lg" disabled={form.processing}>
            Create account
          </Button>
        </form>
      </AuthCard>
    </SiteShell>
  )
}
