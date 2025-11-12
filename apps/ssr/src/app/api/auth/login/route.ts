import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

import { buildLoginResponse, resolveAuthConfig, validatePassword } from '~/lib/auth'

export const POST = async (req: NextRequest) => {
  const config = resolveAuthConfig()
  if (!config.enabled) {
    return NextResponse.json({ error: 'Authentication is not enabled' }, { status: 404 })
  }

  const body = (await req.json().catch(() => null)) as { password?: unknown } | null
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!password) {
    return NextResponse.json({ error: 'Password is required' }, { status: 400 })
  }

  if (!validatePassword(password)) {
    await new Promise((resolve) => setTimeout(resolve, 300))
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
  }

  return buildLoginResponse()
}
