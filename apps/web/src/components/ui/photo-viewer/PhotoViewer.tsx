import './PhotoViewer.css'
// Import Swiper styles
import 'swiper/css'
import 'swiper/css/navigation'

import { photoLoader } from '@afilmory/data'
import { Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, Thumbhash } from '@afilmory/ui'
import { Spring } from '@afilmory/utils'
import siteConfig from '@config'
import { useSetAtom } from 'jotai'
import { AnimatePresence, m } from 'motion/react'
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Swiper as SwiperType } from 'swiper'
import { Navigation, Virtual } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'

import { photosRevisionAtom } from '~/atoms/app'
import { injectConfig } from '~/config'
import { useMobile } from '~/hooks/useMobile'
import type { PhotoAssetListItem } from '~/lib/photos-api'
import { deletePhotoAssets, listPhotoAssets, rebuildPhotoManifest, updatePhotoDescription } from '~/lib/photos-api'
import type { PhotoManifest } from '~/types/photo'

import { PhotoViewerTransitionPreview } from './animations/PhotoViewerTransitionPreview'
import { usePhotoViewerTransitions } from './animations/usePhotoViewerTransitions'
import { ExifPanel } from './ExifPanel'
import { GalleryThumbnail } from './GalleryThumbnail'
import type { LoadingIndicatorRef } from './LoadingIndicator'
import { LoadingIndicator } from './LoadingIndicator'
import { ProgressiveImage } from './ProgressiveImage'
import { ReactionButton } from './Reaction'
import { SharePanel } from './SharePanel'

interface PhotoViewerProps {
  photos: PhotoManifest[]
  currentIndex: number
  isOpen: boolean
  onClose: () => void
  onIndexChange: (index: number) => void
  triggerElement: HTMLElement | null
}

const DEFAULT_DESCRIPTION_PLACEHOLDER = '这张照片的故事正在撰写中，稍后回来看看。'
const DESCRIPTION_MAX_LENGTH = 2000

export const PhotoViewer = ({
  photos,
  currentIndex,
  isOpen,
  onClose,
  onIndexChange,
  triggerElement,
}: PhotoViewerProps) => {
  const { t } = useTranslation()
  const swiperRef = useRef<SwiperType | null>(null)
  const [isImageZoomed, setIsImageZoomed] = useState(false)
  const [showExifPanel, setShowExifPanel] = useState(false)
  const [currentBlobSrc, setCurrentBlobSrc] = useState<string | null>(null)
  const setPhotosRevision = useSetAtom(photosRevisionAtom)
  const [isDescriptionPanelOpen, setIsDescriptionPanelOpen] = useState(false)
  const [descriptionOverrides, setDescriptionOverrides] = useState<Record<string, string>>({})
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [isSavingDescription, setIsSavingDescription] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteTargets, setDeleteTargets] = useState<PhotoAssetListItem[] | null>(null)
  const [isLoadingDeleteTargets, setIsLoadingDeleteTargets] = useState(false)

  const isMobile = useMobile()
  const currentPhoto = photos[currentIndex]
  const deleteButtonDisabled = !injectConfig.useApi || isDeleting
  const deleteButtonBaseClass =
    'bg-red-500/80 pointer-events-auto flex items-center justify-center rounded-full text-white backdrop-blur-2xl duration-200 hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/70 disabled:cursor-not-allowed disabled:opacity-40'
  const descriptionButtonLabel = t('photo.description.toggle', { defaultValue: '描述' })
  const descriptionHeadingLabel = t('photo.description.heading', { defaultValue: '照片描述' })
  const descriptionDefaultBadge = t('photo.description.defaultBadge', { defaultValue: '默认' })
  const descriptionPlaceholder = t('photo.description.placeholder', {
    defaultValue: DEFAULT_DESCRIPTION_PLACEHOLDER,
  })
  const descriptionSaveLabel = t('common.save', { defaultValue: '保存' })
  const descriptionRevertLabel = t('photo.description.revert', { defaultValue: '取消修改' })
  const descriptionReadOnlyHint = t('photo.description.readonly', {
    defaultValue: '当前站点运行在只读模式，无法编辑描述。',
  })
  const descriptionSuccessMessage = t('photo.description.success', { defaultValue: '描述已保存。' })
  const descriptionErrorMessage = t('photo.description.error', {
    defaultValue: '保存描述失败，请稍后重试。',
  })

  let resolvedDescription = ''
  let isPlaceholderDescription = false
  if (currentPhoto) {
    const manifestDescription = (currentPhoto.description ?? '').trim()
    if (manifestDescription) {
      resolvedDescription = manifestDescription
    } else {
      const configDescription = (siteConfig.photoDescriptions?.[currentPhoto.id] ?? '').trim()
      if (configDescription) {
        resolvedDescription = configDescription
      } else {
        resolvedDescription = DEFAULT_DESCRIPTION_PLACEHOLDER
        isPlaceholderDescription = true
      }
    }
  }

  const overrideDescription = currentPhoto ? descriptionOverrides[currentPhoto.id] : undefined

  const descriptionForDisplay = useMemo(() => {
    if (!currentPhoto) return ''
    if (overrideDescription !== undefined) {
      const overrideValue = overrideDescription
      return overrideValue.trim().length > 0 ? overrideValue : resolvedDescription
    }
    return resolvedDescription
  }, [currentPhoto, overrideDescription, resolvedDescription])

  const isUsingPlaceholder = useMemo(() => {
    if (overrideDescription !== undefined) {
      const overrideValue = overrideDescription
      return overrideValue.trim().length === 0
    }
    return isPlaceholderDescription
  }, [overrideDescription, isPlaceholderDescription])

  const savedDescriptionValue = useMemo(() => {
    if (overrideDescription !== undefined) {
      return overrideDescription
    }
    return isPlaceholderDescription ? '' : resolvedDescription
  }, [overrideDescription, isPlaceholderDescription, resolvedDescription])

  useEffect(() => {
    if (!currentPhoto) return
    setDescriptionDraft(savedDescriptionValue)
  }, [currentPhoto, savedDescriptionValue])

  useEffect(() => {
    if (!currentPhoto) return
    setIsDescriptionPanelOpen(false)
    setIsSavingDescription(false)
  }, [currentPhoto])

  const isDescriptionDirty = useMemo(() => {
    return descriptionDraft.trim() !== savedDescriptionValue.trim()
  }, [descriptionDraft, savedDescriptionValue])

  const canEditDescription = injectConfig.useApi

  const handleDescriptionSave = useCallback(async () => {
    if (!currentPhoto || !canEditDescription || isSavingDescription || !isDescriptionDirty) {
      return
    }

    const trimmed = descriptionDraft.trim()
    const normalized = trimmed.length > 0 ? trimmed : null
    setIsSavingDescription(true)

    try {
      const updatedPhoto = await updatePhotoDescription(currentPhoto.id, normalized)
      const persistedValue = updatedPhoto.description ?? ''

      setDescriptionOverrides((prev) => {
        const next = { ...prev }
        if (updatedPhoto.description && updatedPhoto.description.trim().length > 0) {
          next[currentPhoto.id] = updatedPhoto.description
        } else {
          delete next[currentPhoto.id]
        }
        return next
      })

      photoLoader.updatePhoto(currentPhoto.id, { description: updatedPhoto.description ?? null })
      setPhotosRevision((prev) => prev + 1)
      setDescriptionDraft(persistedValue)
      toast.success(descriptionSuccessMessage)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : descriptionErrorMessage)
    } finally {
      setIsSavingDescription(false)
    }
  }, [
    canEditDescription,
    currentPhoto,
    descriptionDraft,
    descriptionErrorMessage,
    descriptionSuccessMessage,
    isDescriptionDirty,
    isSavingDescription,
    setPhotosRevision,
  ])

  const handleDescriptionRevert = useCallback(() => {
    setDescriptionDraft(savedDescriptionValue)
  }, [savedDescriptionValue])

  const {
    containerRef,
    entryTransition,
    exitTransition,
    isViewerContentVisible,
    isEntryAnimating,
    shouldRenderBackdrop,
    thumbHash: transitionThumbHash,
    shouldRenderThumbhash,
    handleEntryAnimationComplete,
    handleExitAnimationComplete,
  } = usePhotoViewerTransitions({
    isOpen,
    triggerElement,
    currentPhoto,
    currentBlobSrc,
    isMobile,
  })

  useEffect(() => {
    if (!isOpen) {
      setIsImageZoomed(false)
      setShowExifPanel(false)
      setCurrentBlobSrc(null)
      setIsDescriptionPanelOpen(false)
      setIsSavingDescription(false)
    }
  }, [isOpen])

  const handlePrevious = useCallback(() => {
    if (currentIndex > 0) {
      const nextIndex = currentIndex - 1
      onIndexChange(nextIndex)
      swiperRef.current?.slideTo(nextIndex, 300)
    }
  }, [currentIndex, onIndexChange])

  const handleNext = useCallback(() => {
    if (currentIndex < photos.length - 1) {
      const nextIndex = currentIndex + 1
      onIndexChange(nextIndex)
      swiperRef.current?.slideTo(nextIndex, 300)
    }
  }, [currentIndex, photos.length, onIndexChange])

  // 同步 Swiper 的索引
  useEffect(() => {
    if (swiperRef.current && swiperRef.current.activeIndex !== currentIndex) {
      swiperRef.current.slideTo(currentIndex, 300)
    }
    // 切换图片时重置缩放状态
    setIsImageZoomed(false)
  }, [currentIndex])

  // 当图片缩放状态改变时，控制 Swiper 的触摸行为
  useEffect(() => {
    if (swiperRef.current) {
      if (isImageZoomed) {
        // 图片被缩放时，禁用 Swiper 的触摸滑动
        swiperRef.current.allowTouchMove = false
      } else {
        // 图片未缩放时，启用 Swiper 的触摸滑动
        swiperRef.current.allowTouchMove = true
      }
    }
  }, [isImageZoomed])

  const loadingIndicatorRef = useRef<LoadingIndicatorRef>(null)
  // 处理图片缩放状态变化
  const handleZoomChange = useCallback((isZoomed: boolean) => {
    setIsImageZoomed(isZoomed)
  }, [])

  // 处理 blobSrc 变化
  const handleBlobSrcChange = useCallback((blobSrc: string | null) => {
    setCurrentBlobSrc(blobSrc)
  }, [])

  useEffect(() => {
    if (!isDeleteDialogOpen || !injectConfig.useApi || !currentPhoto) {
      setDeleteTargets(null)
      setIsLoadingDeleteTargets(false)
      return
    }

    let cancelled = false

    const fetchDeleteTargets = async () => {
      setIsLoadingDeleteTargets(true)
      try {
        const assets = await listPhotoAssets()
        if (cancelled) return
        const targets = assets.filter((asset) => asset.photoId === currentPhoto.id)
        setDeleteTargets(targets)
      } catch (error) {
        if (cancelled) return
        toast.error(error instanceof Error ? error.message : t('action.manage.delete.failed'))
        setDeleteTargets([])
      } finally {
        if (!cancelled) {
          setIsLoadingDeleteTargets(false)
        }
      }
    }

    void fetchDeleteTargets()

    return () => {
      cancelled = true
    }
  }, [currentPhoto, isDeleteDialogOpen, t])

  const handleDeletePhoto = useCallback(async () => {
    if (!injectConfig.useApi) {
      toast.error(t('action.manage.delete.failed', { defaultValue: '删除失败，请稍后重试。' }))
      return
    }

    if (isLoadingDeleteTargets) {
      toast.info(t('photo.delete.fetchingAssets', { defaultValue: '正在获取照片资源…' }))
      return
    }

    if (!deleteTargets || deleteTargets.length === 0) {
      toast.error(t('photo.delete.noAssets', { defaultValue: '找不到可删除的文件。' }))
      return
    }

    const ids = deleteTargets.map((asset) => asset.id)
    const toastId = toast.loading(t('action.manage.delete.loading', { count: ids.length }))
    setIsDeleting(true)
    try {
      await deletePhotoAssets(ids)
      toast.success(t('action.manage.delete.success'))
      setIsDeleteDialogOpen(false)
      onClose()

      const refreshToastId = toast.loading(t('action.manage.refresh'))
      try {
        await rebuildPhotoManifest({ forceThumbnails: true })
        toast.success(t('action.manage.refresh'), { id: refreshToastId })
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t('action.manage.error'), { id: refreshToastId })
      } finally {
        window.setTimeout(() => {
          window.location.reload()
        }, 400)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('action.manage.delete.failed'))
    } finally {
      toast.dismiss(toastId)
      setIsDeleting(false)
    }
  }, [deleteTargets, isLoadingDeleteTargets, onClose, t])

  // 键盘导航
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return
      switch (event.key) {
        case 'ArrowLeft': {
          event.preventDefault()
          handlePrevious()
          break
        }
        case 'ArrowRight': {
          event.preventDefault()
          handleNext()
          break
        }
        case 'Escape': {
          event.preventDefault()
          onClose()
          break
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, handlePrevious, handleNext, onClose, showExifPanel])

  if (!currentPhoto) return null

  const currentThumbHash = transitionThumbHash
  return (
    <>
      <AnimatePresence>
        {shouldRenderBackdrop && (
          <m.div
            key="photo-viewer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: isOpen ? 1 : 0 }}
            exit={{ opacity: 0 }}
            transition={Spring.presets.snappy}
            className="bg-material-opaque fixed inset-0"
          />
        )}
      </AnimatePresence>
      {/* 固定背景层防止透出 */}
      {/* 交叉溶解的 Blurhash 背景 */}
      <AnimatePresence mode="sync">
        {shouldRenderThumbhash && (
          <m.div
            key={`${currentPhoto.id}-thumbhash`}
            initial={{ opacity: 0 }}
            animate={{ opacity: isOpen ? 1 : 0 }}
            exit={{ opacity: 0 }}
            transition={Spring.presets.snappy}
            className="fixed inset-0"
          >
            {currentThumbHash && <Thumbhash thumbHash={currentThumbHash} className="size-fill scale-110" />}
          </m.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <m.div
            ref={containerRef}
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{
              touchAction: isMobile ? 'manipulation' : 'none',
              pointerEvents: !isViewerContentVisible || isEntryAnimating ? 'none' : 'auto',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: isViewerContentVisible ? 1 : 0 }}
            exit={{ opacity: 0 }}
            transition={Spring.presets.snappy}
          >
            <div className={`flex size-full ${isMobile ? 'flex-col' : 'flex-row'}`}>
              <div className="z-1 flex min-h-0 min-w-0 flex-1 flex-col">
                <m.div
                  className="group relative flex min-h-0 min-w-0 flex-1"
                  animate={{ opacity: isViewerContentVisible ? 1 : 0 }}
                  transition={Spring.presets.snappy}
                >
                  {/* 顶部工具栏 */}
                  <m.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: isViewerContentVisible ? 1 : 0 }}
                    exit={{ opacity: 0 }}
                    transition={Spring.presets.snappy}
                    className={`pointer-events-none absolute ${isMobile ? 'top-2 right-2 left-2' : 'top-4 right-4 left-4'} z-30 flex items-center justify-between`}
                  >
                    {/* 左侧工具按钮 */}
                    <div className="flex items-center gap-2">
                      {/* 信息按钮 - 在移动设备上显示 */}
                      {isMobile && (
                        <button
                          type="button"
                          className={`bg-material-ultra-thick pointer-events-auto flex size-8 items-center justify-center rounded-full text-white backdrop-blur-2xl duration-200 hover:bg-black/40 ${showExifPanel ? 'bg-accent' : ''}`}
                          onClick={() => setShowExifPanel(!showExifPanel)}
                        >
                          <i className="i-mingcute-information-line" />
                        </button>
                      )}
                    </div>

                    {/* 右侧按钮组 */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className={`bg-material-ultra-thick pointer-events-auto relative flex size-8 items-center justify-center rounded-full text-white backdrop-blur-2xl duration-200 hover:bg-black/40 ${
                          isDescriptionPanelOpen ? 'bg-accent/40 text-white shadow-[0_8px_30px_rgba(0,0,0,0.35)]' : ''
                        }`}
                        onClick={() => setIsDescriptionPanelOpen((prev) => !prev)}
                        aria-pressed={isDescriptionPanelOpen}
                        title={descriptionButtonLabel}
                        aria-label={descriptionButtonLabel}
                      >
                        {isDescriptionDirty && (
                          <span className="bg-accent absolute top-1.5 right-1.5 inline-block size-2 rounded-full shadow-[0_0_0_2px_rgba(0,0,0,0.35),0_0_8px_rgba(255,255,255,0.4)]" />
                        )}
                        <i className="i-mingcute-edit-line" />
                      </button>

                      {injectConfig.useApi && (
                        <button
                          type="button"
                          className={`${deleteButtonBaseClass} ${isMobile ? 'size-10' : 'size-8'}`}
                          onClick={() => setIsDeleteDialogOpen(true)}
                          disabled={deleteButtonDisabled}
                          title={t('action.manage.delete.button')}
                        >
                          <i className="i-mingcute-delete-2-line text-lg" />
                        </button>
                      )}

                      {/* 分享按钮 */}
                      <SharePanel
                        photo={currentPhoto}
                        blobSrc={currentBlobSrc || undefined}
                        trigger={
                          <button
                            type="button"
                            className="bg-material-ultra-thick pointer-events-auto flex size-8 items-center justify-center rounded-full text-white backdrop-blur-2xl duration-200 hover:bg-black/40"
                            title={t('photo.share.title')}
                          >
                            <i className="i-mingcute-share-2-line" />
                          </button>
                        }
                      />

                      {/* 关闭按钮 */}
                      <button
                        type="button"
                        className="bg-material-ultra-thick pointer-events-auto flex size-8 items-center justify-center rounded-full text-white backdrop-blur-2xl duration-200 hover:bg-black/40"
                        onClick={onClose}
                      >
                        <i className="i-mingcute-close-line" />
                      </button>
                    </div>
                  </m.div>

                  {/* 加载指示器 */}
                  <LoadingIndicator ref={loadingIndicatorRef} />
                  {/* Swiper 容器 */}
                  <Swiper
                    modules={[Navigation, Virtual]}
                    spaceBetween={0}
                    slidesPerView={1}
                    initialSlide={currentIndex}
                    virtual
                    keyboard={false}
                    onSwiper={(swiper) => {
                      swiperRef.current = swiper
                      // 初始化时确保触摸滑动是启用的
                      swiper.allowTouchMove = !isImageZoomed
                    }}
                    onSlideChange={(swiper) => {
                      onIndexChange(swiper.activeIndex)
                    }}
                    className="h-full w-full"
                    style={{ touchAction: isMobile ? 'pan-x' : 'pan-y' }}
                  >
                    {photos.map((photo, index) => {
                      const isCurrentImage = index === currentIndex
                      const hideCurrentImage = isEntryAnimating && isCurrentImage
                      return (
                        <SwiperSlide key={photo.id} className="flex items-center justify-center" virtualIndex={index}>
                          <m.div
                            initial={{ opacity: 0.5, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={Spring.presets.smooth}
                            className="relative flex h-full w-full items-center justify-center"
                            style={{
                              visibility: hideCurrentImage ? 'hidden' : 'visible',
                            }}
                          >
                            <ProgressiveImage
                              loadingIndicatorRef={loadingIndicatorRef}
                              isCurrentImage={isCurrentImage}
                              src={photo.originalUrl}
                              thumbnailSrc={photo.thumbnailUrl}
                              alt={photo.title}
                              width={isCurrentImage ? currentPhoto.width : undefined}
                              height={isCurrentImage ? currentPhoto.height : undefined}
                              className="h-full w-full object-contain"
                              enablePan={isCurrentImage ? !isMobile || isImageZoomed : true}
                              enableZoom={true}
                              shouldRenderHighRes={isViewerContentVisible && isOpen}
                              onZoomChange={isCurrentImage ? handleZoomChange : undefined}
                              onBlobSrcChange={isCurrentImage ? handleBlobSrcChange : undefined}
                              // Live Photo props
                              isLivePhoto={photo.isLivePhoto}
                              livePhotoVideoUrl={photo.livePhotoVideoUrl}
                              shouldAutoPlayLivePhotoOnce={isCurrentImage}
                              // HDR props
                              isHDR={photo.isHDR}
                            />
                          </m.div>
                        </SwiperSlide>
                      )
                    })}
                  </Swiper>

                  {/* 自定义导航按钮 */}

                  {!isMobile && (
                    <Fragment>
                      {currentIndex > 0 && (
                        <button
                          type="button"
                          className={`bg-material-medium absolute top-1/2 left-4 z-20 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 backdrop-blur-sm duration-200 group-hover:opacity-100 hover:bg-black/40`}
                          onClick={handlePrevious}
                        >
                          <i className={`i-mingcute-left-line text-xl`} />
                        </button>
                      )}

                      {currentIndex < photos.length - 1 && (
                        <button
                          type="button"
                          className={`bg-material-medium absolute top-1/2 right-4 z-20 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 backdrop-blur-sm duration-200 group-hover:opacity-100 hover:bg-black/40`}
                          onClick={handleNext}
                        >
                          <i className={`i-mingcute-right-line text-xl`} />
                        </button>
                      )}
                    </Fragment>
                  )}
                  <AnimatePresence>
                    {isDescriptionPanelOpen && currentPhoto && (
                      <PhotoDescriptionPanel
                        key={currentPhoto.id}
                        isMobile={isMobile}
                        isVisible={isViewerContentVisible && !isEntryAnimating}
                        titleLabel={descriptionHeadingLabel}
                        badgeLabel={descriptionDefaultBadge}
                        description={descriptionForDisplay}
                        placeholderText={descriptionPlaceholder}
                        isPlaceholder={isUsingPlaceholder}
                        draft={descriptionDraft}
                        onDraftChange={(value) => setDescriptionDraft(value)}
                        onClose={() => setIsDescriptionPanelOpen(false)}
                        onSave={handleDescriptionSave}
                        onRevert={handleDescriptionRevert}
                        isSaving={isSavingDescription}
                        isDirty={isDescriptionDirty}
                        canEdit={canEditDescription}
                        readOnlyHint={descriptionReadOnlyHint}
                        photoTitle={currentPhoto.title}
                        saveLabel={descriptionSaveLabel}
                        revertLabel={descriptionRevertLabel}
                        maxLength={DESCRIPTION_MAX_LENGTH}
                      />
                    )}
                  </AnimatePresence>
                  {injectConfig.useApi && !isMobile && (
                    <ReactionButton
                      photoId={currentPhoto.id}
                      className="pointer-events-auto"
                      style={{
                        position: 'absolute',
                        right: '1rem',
                        bottom: '1rem',
                        opacity: isViewerContentVisible ? 1 : 0,
                        transition: 'opacity 180ms ease',
                        pointerEvents: !isViewerContentVisible || isEntryAnimating ? 'none' : 'auto',
                      }}
                    />
                  )}
                </m.div>

                <Suspense>
                  <GalleryThumbnail
                    currentIndex={currentIndex}
                    photos={photos}
                    onIndexChange={onIndexChange}
                    visible={isViewerContentVisible}
                  />
                </Suspense>
              </div>

              {/* ExifPanel - 在桌面端始终显示，在移动端根据状态显示 */}

              <Suspense>
                <AnimatePresenceOnlyMobile>
                  {(!isMobile || showExifPanel) && (
                    <ExifPanel
                      currentPhoto={currentPhoto}
                      exifData={currentPhoto.exif}
                      visible={isViewerContentVisible}
                      onClose={isMobile ? () => setShowExifPanel(false) : undefined}
                    />
                  )}
                </AnimatePresenceOnlyMobile>
              </Suspense>
            </div>
          </m.div>
        )}
      </AnimatePresence>
      {entryTransition && (
        <PhotoViewerTransitionPreview
          key={`${entryTransition.variant}-${entryTransition.photoId}`}
          transition={entryTransition}
          onComplete={handleEntryAnimationComplete}
        />
      )}
      {exitTransition && (
        <PhotoViewerTransitionPreview
          key={`${exitTransition.variant}-${exitTransition.photoId}`}
          transition={exitTransition}
          onComplete={handleExitAnimationComplete}
        />
      )}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-sm space-y-4 text-white">
          <DialogTitle>
            {t('photo.delete.confirmTitle', {
              defaultValue: '删除照片',
            })}
          </DialogTitle>
          <DialogDescription className="text-white/70">
            {t('photo.delete.confirmDescription', {
              defaultValue: '确认删除这张照片？该操作不可恢复。',
            })}
          </DialogDescription>
          {currentPhoto && (
            <div className="rounded-lg border border-white/10 bg-white/[0.04] p-3 text-sm text-white/70">
              <div className="font-medium text-white">{currentPhoto.title}</div>
              <div className="text-xs text-white/50">{currentPhoto.originalUrl}</div>
            </div>
          )}
          {isLoadingDeleteTargets ? (
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm text-white/70">
              <i className="i-mingcute-loading-3-line animate-spin text-base" />
              <span>
                {t('photo.delete.fetchingAssets', {
                  defaultValue: '正在获取照片资源…',
                })}
              </span>
            </div>
          ) : (
            deleteTargets &&
            deleteTargets.length === 0 && (
              <div className="rounded-lg border border-white/10 bg-red-500/10 p-3 text-sm text-red-200">
                {t('photo.delete.noAssets', {
                  defaultValue: '找不到可删除的文件，可能已被移除或同步异常。',
                })}
              </div>
            )
          )}
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose asChild>
              <Button variant="ghost" size="sm">
                {t('common.cancel', { defaultValue: '取消' })}
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              size="sm"
              isLoading={isDeleting}
              disabled={isDeleting || isLoadingDeleteTargets || !deleteTargets || deleteTargets.length === 0}
              onClick={() => void handleDeletePhoto()}
            >
              <i className="i-mingcute-delete-2-line mr-2 text-base" />
              {t('action.manage.delete.button')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

const AnimatePresenceOnlyMobile = ({ children }: { children: React.ReactNode }) => {
  const isMobile = useMobile()
  if (!isMobile) return children
  return <AnimatePresence>{children}</AnimatePresence>
}

const PhotoDescriptionPanel = ({
  isMobile,
  isVisible,
  titleLabel,
  badgeLabel,
  description,
  placeholderText,
  isPlaceholder,
  draft,
  onDraftChange,
  onClose,
  onSave,
  onRevert,
  isSaving,
  isDirty,
  canEdit,
  readOnlyHint,
  photoTitle,
  saveLabel,
  revertLabel,
  maxLength,
}: {
  isMobile: boolean
  isVisible: boolean
  titleLabel: string
  badgeLabel: string
  description: string
  placeholderText: string
  isPlaceholder: boolean
  draft: string
  onDraftChange: (value: string) => void
  onClose: () => void
  onSave: () => void
  onRevert: () => void
  isSaving: boolean
  isDirty: boolean
  canEdit: boolean
  readOnlyHint: string
  photoTitle: string
  saveLabel: string
  revertLabel: string
  maxLength: number
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!canEdit || !isVisible) return
    if (!textareaRef.current) return
    textareaRef.current.focus({ preventScroll: true })
    const element = textareaRef.current
    const { value } = element
    const { length } = value
    element.setSelectionRange(length, length)
  }, [canEdit, isVisible, photoTitle])

  const positionClass = isMobile ? 'left-4 right-4 bottom-28' : 'bottom-16 right-10 max-w-md'
  const draftLength = draft.length

  return (
    <m.div
      initial={{ opacity: 0, y: 18, scale: 0.95, filter: 'blur(8px)' }}
      animate={{
        opacity: isVisible ? 1 : 0,
        y: isVisible ? 0 : 18,
        scale: isVisible ? 1 : 0.95,
        filter: isVisible ? 'blur(0px)' : 'blur(8px)',
      }}
      exit={{ opacity: 0, y: 18, scale: 0.92, filter: 'blur(6px)' }}
      transition={{ ...Spring.presets.smooth, damping: 18, stiffness: 220 }}
      className={`pointer-events-auto ${positionClass} border-accent/20 bg-accent/[0.08] z-30 border text-white shadow-[0_22px_80px_rgba(6,9,24,0.55)] backdrop-blur-[42px]`}
      style={{
        position: 'absolute',
        borderRadius: isMobile ? 22 : 24,
        padding: isMobile ? 18 : 26,
        pointerEvents: isVisible ? 'auto' : 'none',
        backgroundImage:
          'linear-gradient(135deg, color-mix(in srgb, var(--color-accent) 16%, transparent), color-mix(in srgb, var(--color-background) 88%, transparent))',
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs tracking-[0.35em] text-white/50 uppercase">{titleLabel}</p>
          <h3 className="text-lg leading-tight font-semibold text-white sm:text-xl">{photoTitle}</h3>
          {isPlaceholder && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/25 px-2 py-0.5 text-[10px] tracking-[0.3em] text-white/70 uppercase">
              <i className="i-mingcute-sparkles-line text-xs" />
              {badgeLabel}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-full bg-white/[0.08] text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-white/30 focus-visible:outline-none"
        >
          <i className="i-mingcute-close-line text-sm" />
        </button>
      </div>

      <div
        className={`mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm leading-relaxed ${
          isPlaceholder ? 'text-white/70 italic' : 'text-white/85'
        }`}
        style={{ maxHeight: isMobile ? '28vh' : '24vh', overflowY: 'auto' }}
      >
        {description}
      </div>

      <div className="mt-4 space-y-2">
        <label className="text-xs tracking-[0.3em] text-white/45 uppercase">{titleLabel}</label>
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => {
            if (!canEdit) return
            onDraftChange(event.target.value)
          }}
          placeholder={placeholderText}
          maxLength={maxLength}
          rows={isMobile ? 4 : 5}
          readOnly={!canEdit}
          aria-readonly={!canEdit}
          className={`focus:border-accent/40 focus:ring-accent/30 w-full resize-none rounded-2xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm leading-relaxed text-white/90 transition outline-none focus:ring-2 ${
            canEdit ? 'shadow-[0_6px_24px_rgba(6,9,24,0.28)]' : 'cursor-not-allowed opacity-60'
          }`}
          style={{ backdropFilter: 'blur(14px)' }}
        />
      </div>

      {!canEdit && <p className="mt-3 text-xs text-white/60">{readOnlyHint}</p>}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-xs text-white/40">
          {draftLength} / {maxLength}
        </span>
        <div className="flex items-center justify-end gap-2">
          {canEdit && isDirty && (
            <button
              type="button"
              className="rounded-full border border-white/20 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/75 transition hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40"
              onClick={onRevert}
              disabled={isSaving}
            >
              {revertLabel}
            </button>
          )}
          <button
            type="button"
            className="border-accent/40 bg-accent/40 hover:bg-accent/55 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onSave}
            disabled={!canEdit || !isDirty || isSaving}
          >
            {isSaving && <i className="i-mingcute-loading-3-line animate-spin text-base" />}
            {saveLabel}
          </button>
        </div>
      </div>
    </m.div>
  )
}
