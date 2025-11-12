import { Button } from '@afilmory/ui'
import { clsxm } from '@afilmory/utils'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import useSWR from 'swr'

import { injectConfig } from '~/config'
import type { PhotoAssetListItem } from '~/lib/photos-api'
import { getPhotoStorageUrl, listPhotoAssets, rebuildPhotoManifest, uploadPhotoAssets } from '~/lib/photos-api'

const DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
}

const BYTES_K = 1024
const BYTES_M = BYTES_K * 1024
const BYTES_G = BYTES_M * 1024

function formatBytes(size: number | null | undefined) {
  if (!size || Number.isNaN(size)) return '—'
  if (size >= BYTES_G) return `${(size / BYTES_G).toFixed(2)} GB`
  if (size >= BYTES_M) return `${(size / BYTES_M).toFixed(1)} MB`
  if (size >= BYTES_K) return `${Math.round(size / BYTES_K)} KB`
  return `${size} B`
}

function extractFileName(storageKey: string) {
  const segments = storageKey.split('/')
  const name = segments.at(-1)
  return name || storageKey
}

export const ManagePanel = ({ onRequestReload }: { onRequestReload?: () => void }) => {
  const { t, i18n } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [isUploading, setIsUploading] = useState(false)

  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(i18n.language, DATE_FORMAT_OPTIONS), [i18n.language])

  const {
    data: assets,
    error,
    isLoading,
    mutate,
  } = useSWR(injectConfig.useApi ? '/photos/assets' : null, async () => await listPhotoAssets())

  const sortedAssets = useMemo(() => {
    if (!assets) return []
    return [...assets].sort((a, b) => new Date(b.createdAt).valueOf() - new Date(a.createdAt).valueOf())
  }, [assets])

  const refreshGallery = useCallback(async () => {
    const refreshToastId = toast.loading(t('action.manage.refresh'))
    try {
      await rebuildPhotoManifest({ forceThumbnails: true })
      await mutate()
      toast.success(t('action.manage.refresh'), { id: refreshToastId })
      if (onRequestReload) {
        window.setTimeout(() => {
          onRequestReload()
        }, 400)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('action.manage.error'), { id: refreshToastId })
    }
  }, [mutate, onRequestReload, t])

  const toggleSelection = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleSelectAll = () => {
    if (sortedAssets.length === 0) return
    setSelectedIds((current) => {
      if (current.size === sortedAssets.length) {
        return new Set()
      }
      return new Set(sortedAssets.map((item) => item.id))
    })
  }

  const handleUpload = async (files: File[]) => {
    if (files.length === 0) return

    const toastId = toast.loading(t('action.manage.uploading', { count: files.length }))
    setIsUploading(true)

    try {
      await uploadPhotoAssets(files)
      toast.success(t('action.manage.upload.success'), { id: toastId })
      await mutate()
      setSelectedIds(new Set())
      await refreshGallery()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('action.manage.upload.failed'), { id: toastId })
    } finally {
      setIsUploading(false)
    }
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    await handleUpload(files)
  }

  const handleDownload = async (asset: PhotoAssetListItem) => {
    const toastId = toast.loading(t('action.manage.download.start'))
    try {
      const url = asset.publicUrl ?? (await getPhotoStorageUrl(asset.storageKey))
      window.open(url, '_blank', 'noopener,noreferrer')
      toast.success(t('action.manage.download.success'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('action.manage.download.failed'))
    } finally {
      toast.dismiss(toastId)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 text-white">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-semibold">{t('action.manage.title')}</h2>
        <p className="text-sm text-white/70">{t('action.manage.subtitle')}</p>
      </div>

      {!injectConfig.useApi && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/70">
          {t('action.manage.disabled')}
        </div>
      )}

      {injectConfig.useApi && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleFileChange}
            accept="image/*,video/*"
          />
          <Button variant="primary" size="sm" isLoading={isUploading} onClick={() => fileInputRef.current?.click()}>
            <i className="i-mingcute-upload-2-line mr-2 text-base" />
            {t('action.manage.upload.button')}
          </Button>
          <div className="ml-auto text-xs text-white/50">
            {t('action.manage.selected', { count: selectedIds.size })}
          </div>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {!injectConfig.useApi ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-white/60">
            {t('action.manage.disabled')}
          </div>
        ) : isLoading ? (
          <div className="flex h-full items-center justify-center text-sm text-white/70">
            {t('action.manage.loading')}
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-red-300">
            <span>{t('action.manage.error')}</span>
            <Button variant="ghost" size="sm" onClick={() => mutate()}>
              {t('action.manage.retry')}
            </Button>
          </div>
        ) : sortedAssets.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-white/70">
            {t('action.manage.empty')}
          </div>
        ) : (
          <div className="absolute inset-0 overflow-y-auto pr-1">
            <div className="mb-3 flex items-center justify-between text-xs text-white/50">
              <button
                type="button"
                className="rounded-full px-3 py-1 transition hover:bg-white/10"
                onClick={handleSelectAll}
              >
                {selectedIds.size === sortedAssets.length
                  ? t('action.manage.deselectAll')
                  : t('action.manage.selectAll')}
              </button>
              <span>{t('action.manage.asset.count', { count: sortedAssets.length })}</span>
            </div>
            <div className="space-y-2 pb-6">
              {sortedAssets.map((asset) => {
                const filename = extractFileName(asset.storageKey)
                const isChecked = selectedIds.has(asset.id)
                const statusClassName =
                  asset.syncStatus === 'synced'
                    ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                    : asset.syncStatus === 'pending'
                      ? 'border-amber-400/30 bg-amber-400/10 text-amber-100'
                      : 'border-rose-400/30 bg-rose-400/10 text-rose-100'

                return (
                  <div
                    key={asset.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isChecked}
                    onClick={() => toggleSelection(asset.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        toggleSelection(asset.id)
                      }
                    }}
                    className={clsxm(
                      'group flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4 transition hover:border-accent/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:ring-offset-2 focus:ring-offset-black/40',
                      isChecked && 'border-accent/60 bg-accent/[0.12]',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        className={clsxm(
                          'mt-1 flex size-5 items-center justify-center rounded-full border transition',
                          isChecked ? 'border-accent bg-accent text-black' : 'border-white/20 text-white/40',
                        )}
                        onClick={(event) => {
                          event.stopPropagation()
                          toggleSelection(asset.id)
                        }}
                        aria-pressed={isChecked}
                      >
                        {isChecked && <i className="i-mingcute-check-fill text-sm" />}
                      </button>

                      <div className="flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-white">{filename}</p>
                          <span
                            className={clsxm(
                              'rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase',
                              statusClassName,
                            )}
                          >
                            {t(`action.manage.status.${asset.syncStatus}`)}
                          </span>
                        </div>
                        <div className="text-xs text-white/60">
                          {formatBytes(asset.size)} · {dateFormatter.format(new Date(asset.createdAt))}
                        </div>
                        <div className="text-xs break-all text-white/40">{asset.storageKey}</div>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto h-8 shrink-0"
                        onClick={(event) => {
                          event.stopPropagation()
                          void handleDownload(asset)
                        }}
                      >
                        <i className="i-mingcute-download-2-line mr-2 text-base" />
                        {t('action.manage.download.button')}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
