'use client'

import { useState } from 'react'

type LoginState = 'idle' | 'loading' | 'error'

export const LoginForm = () => {
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<LoginState>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('loading')
    setErrorMessage('')
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        setErrorMessage(data.error ?? '登录失败，请稍后再试')
        setStatus('error')
        return
      }

      window.location.href = '/'
    } catch (error) {
      console.error(error)
      setErrorMessage('网络异常，请稍后重试')
      setStatus('error')
    } finally {
      setPassword('')
      setStatus((prev) => (prev === 'error' ? prev : 'idle'))
    }
  }

  return (
    <div className="bg-material-thin text-text flex min-h-screen items-center justify-center px-4">
      <div className="border-fill bg-material-ultra-thin/70 w-full max-w-sm rounded-2xl border p-8 shadow-2xl shadow-black/20 backdrop-blur-xl">
        <h1 className="text-text mb-6 text-center text-2xl font-semibold">输入访问密码</h1>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="text-text-secondary block text-sm">
            密码
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="border-fill-secondary bg-fill/50 text-text focus:ring-blue mt-2 w-full rounded-xl border px-4 py-3 focus:ring-2 focus:outline-none"
              placeholder="请输入密码"
              required
              disabled={status === 'loading'}
            />
          </label>
          {status === 'error' && errorMessage ? <p className="text-red text-center text-sm">{errorMessage}</p> : null}
          <button
            type="submit"
            disabled={status === 'loading'}
            className="bg-blue text-text hover:bg-blue/90 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === 'loading' ? '验证中…' : '进入画廊'}
          </button>
        </form>
      </div>
    </div>
  )
}
