import crypto from 'node:crypto'

import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

import { env } from '~/env'

const COOKIE_NAME = 'afilmory_auth'
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days
export const AUTH_COOKIE_NAME = COOKIE_NAME

type AuthConfig = {
  enabled: true
  passwordHash: string
  sessionToken: string
}

type DisabledAuthConfig = {
  enabled: false
}

type ResolvedAuthConfig = AuthConfig | DisabledAuthConfig

const STATIC_ALLOWED_PREFIXES = [
  '/_next',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/og',
  '/api/auth/login',
  '/api/auth/logout',
  '/login',
]

export const resolveAuthConfig = (): ResolvedAuthConfig => {
  const passwordHash = env.AUTH_PASSWORD_SHA256 ?? (env.AUTH_PASSWORD ? hashPassword(env.AUTH_PASSWORD) : null)

  if (!passwordHash) {
    return { enabled: false }
  }

  const secret = env.AUTH_SESSION_SECRET ?? passwordHash
  const sessionToken = crypto.createHmac('sha256', secret).update(passwordHash).digest('hex')

  return {
    enabled: true,
    passwordHash,
    sessionToken,
  }
}

export const hashPassword = (input: string) => {
  return crypto.createHash('sha256').update(input).digest('hex')
}

export const validatePassword = (input: string) => {
  const config = resolveAuthConfig()
  if (!config.enabled) {
    return false
  }
  return hashPassword(input) === config.passwordHash
}

export const ensureAuthenticated = (req: NextRequest) => {
  const config = resolveAuthConfig()

  if (!config.enabled) {
    return null
  }

  const { pathname } = req.nextUrl
  if (STATIC_ALLOWED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null
  }

  const cookie = req.cookies.get(COOKIE_NAME)
  if (cookie?.value === config.sessionToken) {
    return null
  }

  const loginUrl = new URL('/login', req.nextUrl)
  return NextResponse.redirect(loginUrl)
}

export const buildLoginResponse = () => {
  const config = resolveAuthConfig()

  if (!config.enabled) {
    return NextResponse.json({ error: 'Authentication is not configured' }, { status: 400 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set({
    name: COOKIE_NAME,
    value: config.sessionToken,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: AUTH_COOKIE_MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  })
  return response
}

export const buildLogoutResponse = () => {
  const response = NextResponse.json({ ok: true })
  response.cookies.set({
    name: COOKIE_NAME,
    value: '',
    maxAge: 0,
    path: '/',
  })
  return response
}
