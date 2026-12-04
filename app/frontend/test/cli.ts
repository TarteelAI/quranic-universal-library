import type { CliAuthorizationsNew } from '@/types/serializers'

// Shaped like Cli::AuthorizationsNewResource for a request from the CLI's loopback listener.
export const authorizePageProps: CliAuthorizationsNew = {
  clientName: 'qul on laptop',
  account: 'reader@example.test',
  callback: 'http://127.0.0.1:53682/callback',
  action: '/cli/authorize?client_name=qul+on+laptop&code_challenge=abc&redirect_uri=x&state=s',
  problems: [],
  code: null,
  ttlMinutes: 5,
}
