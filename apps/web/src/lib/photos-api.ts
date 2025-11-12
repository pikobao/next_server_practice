import type { CameraInfo, LensInfo, PhotoManifestItem } from '@afilmory/builder'

import { injectConfig } from '~/config'

export type PhotoAssetSyncStatus = 'pending' | 'synced' | 'conflict'

export interface PhotoAssetManifestPayload {
  version: number
  data: PhotoManifestItem
}

export interface PhotoAssetListItem {
  id: string
  photoId: string
  storageKey: string
  storageProvider: string
  manifest: PhotoAssetManifestPayload | null
  syncedAt: string
  updatedAt: string
  createdAt: string
  publicUrl: string | null
  size: number | null
  syncStatus: PhotoAssetSyncStatus
}

export interface UploadAssetsResponse {
  assets: PhotoAssetListItem[]
}

export interface StorageUrlResponse {
  url: string
}

export interface PhotoManifestResponse {
  version: number
  data: PhotoManifestItem[]
  cameras: CameraInfo[]
  lenses: LensInfo[]
}

const API_PREFIX = '/api'

function assertApiEnabled() {
  if (!injectConfig.useApi) {
    throw new Error('Photo management API is disabled in the current configuration.')
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  assertApiEnabled()

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
  const url = `${baseUrl}${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`

  const response = await fetch(url, {
    credentials: 'include',
    ...init,
  })

  if (!response.ok) {
    await handleError(response)
  }

  return response
}

async function handleError(response: Response): Promise<never> {
  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    try {
      const payload = await response.json()
      const message = (payload && (payload.message ?? payload.error ?? payload?.details?.message)) as string | undefined
      throw new Error(message ?? `Request failed with status ${response.status}`)
    } catch (error) {
      if (error instanceof Error) {
        throw error
      }
    }
  }

  const text = await response.text()
  throw new Error(text || `Request failed with status ${response.status}`)
}

export async function listPhotoAssets(): Promise<PhotoAssetListItem[]> {
  const response = await request('/photos/assets')
  return (await response.json()) as PhotoAssetListItem[]
}

export async function uploadPhotoAssets(files: File[]): Promise<UploadAssetsResponse> {
  if (files.length === 0) {
    return { assets: [] }
  }

  const formData = new FormData()
  files.forEach((file, index) => {
    formData.append(`file_${index}`, file)
  })

  const response = await request('/photos/assets/upload', {
    method: 'POST',
    body: formData,
  })

  return (await response.json()) as UploadAssetsResponse
}

export async function deletePhotoAssets(ids: string[]): Promise<void> {
  if (ids.length === 0) {
    return
  }

  await request('/photos/assets', {
    method: 'DELETE',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ids }),
  })
}

export async function getPhotoStorageUrl(key: string): Promise<string> {
  const response = await request(`/photos/storage-url?${new URLSearchParams({ key }).toString()}`)
  const payload = (await response.json()) as StorageUrlResponse
  return payload.url
}

export async function fetchPhotoManifest(): Promise<PhotoManifestResponse> {
  const response = await request('/photos/manifest')
  return (await response.json()) as PhotoManifestResponse
}

export interface RebuildManifestOptions {
  force?: boolean
  forceManifest?: boolean
  forceThumbnails?: boolean
}

export async function rebuildPhotoManifest(options?: RebuildManifestOptions): Promise<{
  ok: boolean
  output?: string
  result?: {
    hasUpdates: boolean
    newCount: number
    processedCount: number
    skippedCount: number
    deletedCount: number
    totalPhotos: number
  }
}> {
  const response = await request('/photos/manifest', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(options ?? {}),
  })
  return (await response.json()) as any
}

export async function updatePhotoDescription(photoId: string, description: string | null): Promise<PhotoManifestItem> {
  const response = await request(`/photos/${photoId}/description`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({ description }),
  })

  const payload = (await response.json()) as { photo: PhotoManifestItem }
  return payload.photo
}
