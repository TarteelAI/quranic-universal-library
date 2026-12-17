import { Link } from '@inertiajs/react'
import type { ReactNode } from 'react'

import { Container } from '@/components/layout'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { newUserConfirmation, newUserPassword, newUserRegistration, newUserSession, newUserUnlock } from '@/routes'

type AuthPage = 'sign-in' | 'sign-up' | 'password' | 'confirmation' | 'unlock'

/**
 * The frame of the account pages (sign-in, sign-up and the Devise help pages): a narrow card
 * under a heading, with the Sign in / Create account switch on the two main pages and the help
 * links below.
 */
export function AuthCard({
  page,
  title,
  description,
  children,
}: {
  page: AuthPage
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <Container className="flex max-w-md flex-col gap-6 pt-12 pb-20 sm:pt-16">
      {(page === 'sign-in' || page === 'sign-up') && <AuthSwitch page={page} />}
      <div className="flex flex-col gap-2 text-center">
        <h1 className="headline text-3xl">{title}</h1>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      <Card>
        <CardContent className="pt-6">{children}</CardContent>
      </Card>
      <AuthHelp page={page} />
    </Container>
  )
}

/** Sign in / Create account, as two Inertia links styled as a segmented control. */
export function AuthSwitch({ page }: { page: 'sign-in' | 'sign-up' }) {
  const items = [
    { key: 'sign-in', label: 'Sign in', href: newUserSession().url },
    { key: 'sign-up', label: 'Create account', href: newUserRegistration().url },
  ] as const
  return (
    <nav aria-label="Account" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 text-sm font-medium">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === page ? 'page' : undefined}
          className={cn(
            'rounded-lg px-3 py-2 text-center text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            'aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm',
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}

const HELP_LINK = 'font-medium text-foreground underline-offset-4 hover:underline'

/**
 * The links for a visitor stuck at sign-in, without the one to the current page. `inertia` marks
 * the links to new pages; the others are still Devise's ERB pages.
 */
export function AuthHelp({ page }: { page: AuthPage }) {
  const links = [
    page !== 'sign-in' &&
      page !== 'sign-up' && {
        key: 'sign-in',
        text: 'Remember your password?',
        label: 'Sign in',
        href: newUserSession().url,
        inertia: true,
      },
    page !== 'password' &&
      page !== 'sign-in' && {
        key: 'password',
        text: 'Forgot your password?',
        label: 'Reset it',
        href: newUserPassword().url,
        inertia: true,
      },
    page !== 'confirmation' && {
      key: 'confirmation',
      text: 'No confirmation email?',
      label: 'Send it again',
      href: newUserConfirmation().url,
      inertia: false,
    },
    page !== 'unlock' && {
      key: 'unlock',
      text: 'Account locked?',
      label: 'Get unlock instructions',
      href: newUserUnlock().url,
      inertia: false,
    },
  ].filter((link) => !!link)

  return (
    <ul className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
      {links.map((link) => (
        <li key={link.key}>
          {link.text}{' '}
          {link.inertia ? (
            <Link href={link.href} className={HELP_LINK}>
              {link.label}
            </Link>
          ) : (
            <a href={link.href} className={HELP_LINK}>
              {link.label}
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}
