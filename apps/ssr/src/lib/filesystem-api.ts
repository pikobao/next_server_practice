import type { Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { env } from '~/env'

const TRUE_ENV_VALUES = new Set(['1', 'true', 'yes', 'on'])

const DEFAULT_PHOTOS_DIR = path.resolve(process.cwd(), '../web/public/photos')
const DEFAULT_MANIFEST_PATH = path.resolve(process.cwd(), '../../packages/data/src/photos-manifest.json')

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.bmp',
  '.webp',
  '.avif',
  '.heic',
  '.heif',
  '.hif',
  '.tif',
  '.tiff',
  '.raw',
  '.arw',
  '.cr2',
  '.cr3',
  '.nef',
  '.raf',
  '.rw2',
  '.dng',
  '.mp4',
  '.mov',
  '.m4v',
  '.mpg',
  '.mpeg',
  '.avi',
])

export type PhotoAssetSyncStatus = 'pending' | 'synced' | 'conflict'

export interface PhotoAssetListItem {
  id: string
  photoId: string
  storageKey: string
  storageProvider: string
  manifest: null
  syncedAt: string
  updatedAt: string
  createdAt: string
  publicUrl: string | null
  size: number | null
  syncStatus: PhotoAssetSyncStatus
}

export function isFilesystemApiEnabled(): boolean {
  const flag = env.FILESYSTEM_API
  if (!flag) return false
  return TRUE_ENV_VALUES.has(flag.toLowerCase())
}

export function getPhotosDirectory(): string {
  const customPath = env.FILESYSTEM_PHOTOS_PATH
  if (customPath && customPath.trim().length > 0) {
    return path.resolve(customPath)
  }
  return DEFAULT_PHOTOS_DIR
}

export function getManifestPath(): string {
  const customPath = env.FILESYSTEM_MANIFEST_PATH
  if (customPath && customPath.trim().length > 0) {
    return path.resolve(customPath)
  }
  return DEFAULT_MANIFEST_PATH
}

export async function ensurePhotosDirectory(): Promise<void> {
  const dir = getPhotosDirectory()
  await fs.mkdir(dir, { recursive: true })
}

export function normalizeStorageKey(value: string): string {
  return value.replaceAll('\\', '/').replace(/^\/+/, '')
}

export function buildPublicUrl(storageKey: string): string {
  return `/photos/${normalizeStorageKey(storageKey)}`
}

function resolveAbsolutePath(storageKey: string): string {
  const photosDir = getPhotosDirectory()
  const normalized = normalizeStorageKey(storageKey)
  const absolute = path.resolve(photosDir, normalized)
  const safeRoot = path.resolve(photosDir)

  if (!absolute.startsWith(safeRoot)) {
    throw new Error('Invalid storage key path')
  }

  return absolute
}

function isAllowedExtension(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase()
  if (!ext) {
    return false
  }
  return ALLOWED_EXTENSIONS.has(ext)
}

export async function listFilesystemPhotoAssets(): Promise<PhotoAssetListItem[]> {
  const photosDir = getPhotosDirectory()

  const assets: PhotoAssetListItem[] = []

  async function walk(dir: string, relativePrefix = ''): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true })

    for (const entry of entries) {
      const relativePath = path.join(relativePrefix, entry.name)
      const absolutePath = path.join(dir, entry.name)

      if (entry.isDirectory()) {
        await walk(absolutePath, relativePath)
        continue
      }

      if (!isAllowedExtension(entry.name)) {
        continue
      }

      const stats = await fs.stat(absolutePath)
      assets.push(createAssetFromStats(relativePath, stats))
    }
  }

  try {
    await fs.access(photosDir)
  } catch {
    return []
  }

  await walk(photosDir)

  // 按更新时间倒序排序，最近的在前
  assets.sort((a, b) => new Date(b.updatedAt).valueOf() - new Date(a.updatedAt).valueOf())

  return assets
}

function createAssetFromStats(relativePath: string, stats: Stats): PhotoAssetListItem {
  const normalizedKey = normalizeStorageKey(relativePath)
  const fileName = path.parse(normalizedKey).name
  const updatedAt = stats.mtime.toISOString()
  const createdAt = (stats.birthtime ?? stats.mtime).toISOString()

  return {
    id: normalizedKey,
    photoId: fileName,
    storageKey: normalizedKey,
    storageProvider: 'filesystem',
    manifest: null,
    syncedAt: updatedAt,
    updatedAt,
    createdAt,
    publicUrl: buildPublicUrl(normalizedKey),
    size: Number.isFinite(stats.size) ? stats.size : null,
    syncStatus: 'synced',
  }
}

export async function deleteFilesystemAssets(storageKeys: readonly string[]): Promise<void> {
  if (storageKeys.length === 0) {
    return
  }

  await Promise.all(
    storageKeys.map(async (key) => {
      const absolute = resolveAbsolutePath(key)
      await fs.rm(absolute, { force: true })
    }),
  )
}

export async function saveUploadedFile(file: File): Promise<PhotoAssetListItem> {
  await ensurePhotosDirectory()

  const buffer = Buffer.from(await file.arrayBuffer())
  const originalName = sanitizeFileName(file.name || `upload-${Date.now()}`)
  if (!isAllowedExtension(originalName)) {
    const error = new Error('Unsupported file type') as Error & { status?: number }
    error.status = 415
    throw error
  }

  const targetInfo = await resolveUniqueTargetPath(originalName)

  await fs.mkdir(path.dirname(targetInfo.absolutePath), { recursive: true })
  await fs.writeFile(targetInfo.absolutePath, buffer)

  const stats = await fs.stat(targetInfo.absolutePath)
  return createAssetFromStats(targetInfo.relativePath, stats)
}

async function resolveUniqueTargetPath(fileName: string): Promise<{ absolutePath: string; relativePath: string }> {
  const photosDir = getPhotosDirectory()
  const normalized = normalizeStorageKey(fileName)
  let candidate = normalized
  let counter = 1

  while (await pathExists(path.join(photosDir, candidate))) {
    const parsed = path.parse(normalized)
    const suffix = `-${counter++}`
    candidate = normalizeStorageKey(`${parsed.dir ? `${parsed.dir}/` : ''}${parsed.name}${suffix}${parsed.ext}`)
  }

  const absolutePath = path.resolve(photosDir, candidate)
  return { absolutePath, relativePath: candidate }
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

function sanitizeFileName(name: string): string {
  const parsed = path.parse(name)
  const safeDir = parsed.dir.replaceAll('\\', '/').split('/').filter(Boolean).map(safeSegment).join('/')
  const safeBase = `${safeSegment(parsed.name)}${parsed.ext}`
  const combined = safeDir ? `${safeDir}/${safeBase}` : safeBase
  return normalizeStorageKey(combined)
}

function safeSegment(segment: string): string {
  if (!segment) return ''
  return segment.replaceAll(/[^\w.-]/g, '_')
}

export function resolveStorageUrl(storageKey: string, origin: string): string {
  const publicPath = buildPublicUrl(storageKey)
  return new URL(publicPath, origin).toString()
}

export async function hasFilesystemAsset(storageKey: string): Promise<boolean> {
  try {
    const absolute = resolveAbsolutePath(storageKey)
    await fs.access(absolute)
    return true
  } catch {
    return false
  }
}
