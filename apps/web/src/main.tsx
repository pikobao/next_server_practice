import './styles/index.css'

import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'

import { router } from './router'

const hydrateFallback = (
  <div className="flex h-screen items-center justify-center bg-black text-sm text-white/60">Loading...</div>
)

if (import.meta.env.DEV) {
  const { start } = await import('react-scan')
  start()
}

createRoot(document.querySelector('#root')!).render(
  <RouterProvider router={router} fallbackElement={hydrateFallback} hydrateFallbackElement={hydrateFallback} />,
)
