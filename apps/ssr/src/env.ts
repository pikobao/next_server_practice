import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

export const env = createEnv({
  server: {
    PG_CONNECTION_STRING: z.string().min(1).optional(),
    FILESYSTEM_API: z.string().optional(),
    FILESYSTEM_PHOTOS_PATH: z.string().optional(),
    FILESYSTEM_MANIFEST_PATH: z.string().optional(),
    AUTH_PASSWORD: z.string().min(1).optional(),
    AUTH_PASSWORD_SHA256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i, 'AUTH_PASSWORD_SHA256 must be a 64-length hex sha256 digest')
      .optional(),
    AUTH_SESSION_SECRET: z.string().min(16).optional(),
  },
  runtimeEnv: {
    PG_CONNECTION_STRING: process.env.PG_CONNECTION_STRING,
    FILESYSTEM_API: process.env.FILESYSTEM_API,
    FILESYSTEM_PHOTOS_PATH: process.env.FILESYSTEM_PHOTOS_PATH,
    FILESYSTEM_MANIFEST_PATH: process.env.FILESYSTEM_MANIFEST_PATH,
    AUTH_PASSWORD: process.env.AUTH_PASSWORD,
    AUTH_PASSWORD_SHA256: process.env.AUTH_PASSWORD_SHA256,
    AUTH_SESSION_SECRET: process.env.AUTH_SESSION_SECRET,
  },
})
