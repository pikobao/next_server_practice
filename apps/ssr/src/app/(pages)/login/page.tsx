import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { AUTH_COOKIE_NAME, resolveAuthConfig } from '~/lib/auth'

import { LoginForm } from './LoginForm'

export default async function LoginPage() {
  const config = resolveAuthConfig()
  if (!config.enabled) {
    redirect('/')
  }

  const cookieStore = await cookies()
  const sessionCookie = cookieStore.get(AUTH_COOKIE_NAME)
  if (sessionCookie?.value === config.sessionToken) {
    redirect('/')
  }

  return <LoginForm />
}
