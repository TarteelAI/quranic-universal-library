import { EyeIcon, EyeOffIcon } from 'lucide-react'
import * as React from 'react'

import { Input, Label } from '@/components/ui/input'

export interface FieldControl {
  id: string
  'aria-invalid'?: true
  'aria-describedby'?: string
}

/** A labelled field with its hint and its errors, which the control names as its description. */
export function Field({
  id,
  label,
  hint,
  errors,
  action,
  children,
}: {
  id: string
  label: string
  hint?: React.ReactNode
  errors?: string[]
  /** A link beside the label, such as "Forgot your password?" */
  action?: React.ReactNode
  children: (control: FieldControl) => React.ReactNode
}) {
  const describedBy = [errors && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ')
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      {children({ id, 'aria-invalid': errors ? true : undefined, 'aria-describedby': describedBy || undefined })}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {errors && (
        <p id={`${id}-error`} role="alert" className="text-sm text-error">
          {errors.join(' ')}
        </p>
      )}
    </div>
  )
}

/** A password field with a button that shows what was typed. */
export function PasswordInput(props: Omit<React.ComponentProps<typeof Input>, 'type'>) {
  const [shown, setShown] = React.useState(false)
  return (
    <div className="relative">
      <Input type={shown ? 'text' : 'password'} className="pe-11" {...props} />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-label={shown ? 'Hide the password' : 'Show the password'}
        aria-pressed={shown}
        className="absolute inset-y-0 end-0 flex w-10 items-center justify-center rounded-e-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4"
      >
        {shown ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  )
}
