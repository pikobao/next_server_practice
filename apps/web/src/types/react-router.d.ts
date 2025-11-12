import type { ReactNode } from 'react'

declare module 'react-router' {
  interface RouterProviderProps {
    fallbackElement?: ReactNode
    hydrateFallbackElement?: ReactNode
  }
}
