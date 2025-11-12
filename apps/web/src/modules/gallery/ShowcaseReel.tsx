import { MotionButtonBase } from '@afilmory/ui'
import { Spring } from '@afilmory/utils'
import siteConfig from '@config'
import clsx from 'clsx'
import { m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useMobile } from '~/hooks/useMobile'
import { usePhotoViewer } from '~/hooks/usePhotoViewer'
import type { PhotoManifest } from '~/types/photo'

import type { ShowcaseLayoutParams, ShowcaseLayoutResponseMessage, ShowcaseSlideLayout } from './showcase-layout'
import { computeShowcaseLayouts } from './showcase-layout'

const SLIDE_LIMIT = 12
const MAX_STACK_DEPTH = 3

interface ShowcaseSlideData {
  photo: PhotoManifest
  description: string
  index: number
  total: number
}

interface ShowcaseReelProps {
  photos: PhotoManifest[]
}

export const ShowcaseReel = ({ photos }: ShowcaseReelProps) => {
  const { openViewer, isOpen } = usePhotoViewer()
  const [activeSlide, setActiveSlide] = useState(0)

  const showcaseConfig = siteConfig.showcase ?? { enable: true }
  const highlightIds = useMemo(() => showcaseConfig.highlightIds?.filter(Boolean) ?? [], [showcaseConfig.highlightIds])
  const descriptionMap = useMemo(() => siteConfig.photoDescriptions ?? {}, [])

  const slides: ShowcaseSlideData[] = useMemo(() => {
    const pickOrder = highlightIds.length > 0 ? highlightIds : photos.map((photo) => photo.id)
    const seen = new Set<string>()
    const picked: ShowcaseSlideData[] = []

    for (const id of pickOrder) {
      if (seen.has(id)) continue
      const photo = photos.find((item) => item.id === id)
      if (!photo) continue
      seen.add(id)

      const manifestDescription = (photo.description ?? '').trim()
      const description = manifestDescription || (descriptionMap[id] ?? '').trim()

      picked.push({
        photo,
        description: description || siteConfig.description,
        index: picked.length,
        total: 0, // fill later
      })

      if (picked.length >= SLIDE_LIMIT) break
    }

    if (picked.length === 0) return []

    return picked.map((item, idx) => ({ ...item, index: idx, total: picked.length }))
  }, [descriptionMap, highlightIds, photos])

  const isMobile = useMobile()
  const [layouts, setLayouts] = useState<ShowcaseSlideLayout[]>(() =>
    computeShowcaseLayouts({
      activeIndex: 0,
      total: slides.length,
      maxStack: MAX_STACK_DEPTH,
      isMobile,
    }),
  )
  const workerRef = useRef<Worker | null>(null)
  const workerUrlRef = useRef<string | null>(null)
  const workerDisabledRef = useRef(false)
  const requestIdRef = useRef(0)
  const [workerModuleUrl] = useState<string | null>(() => {
    try {
      return new URL('showcase-layout.worker.ts', import.meta.url).toString()
    } catch {
      return null
    }
  })

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate()
        workerRef.current = null
      }
      if (workerUrlRef.current) {
        URL.revokeObjectURL(workerUrlRef.current)
        workerUrlRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (slides.length === 0) {
      setActiveSlide(0)
      return
    }

    setActiveSlide((prev) => {
      if (prev < slides.length) {
        return prev
      }
      return slides.length - 1
    })
  }, [slides.length])

  const layoutParams = useMemo<ShowcaseLayoutParams>(
    () => ({
      activeIndex: activeSlide,
      total: slides.length,
      maxStack: MAX_STACK_DEPTH,
      isMobile,
    }),
    [activeSlide, isMobile, slides.length],
  )

  useEffect(() => {
    if (layoutParams.total === 0) {
      setLayouts([])
      return
    }

    if (typeof window === 'undefined' || typeof Worker === 'undefined' || workerDisabledRef.current) {
      setLayouts(computeShowcaseLayouts(layoutParams))
      return
    }

    const ensureWorker = () => {
      if (workerRef.current) {
        return true
      }

      const tryModuleWorker = () => {
        if (!workerModuleUrl || typeof window === 'undefined') {
          return false
        }

        try {
          const moduleUrl = new URL(workerModuleUrl)
          if (moduleUrl.origin !== window.location.origin) {
            return false
          }
          workerRef.current = new Worker(moduleUrl, {
            type: 'module',
          })
          return true
        } catch {
          // console.debug('[ShowcaseReel] 模块 Worker 初始化失败，准备回退为内联 Worker。', error)
          return false
        }
      }

      const tryInlineWorker = () => {
        try {
          const inlineWorkerSource = `
            const computeShowcaseLayouts = (${computeShowcaseLayouts.toString()});
            self.addEventListener('message', (event) => {
              const { id, payload } = event.data;
              const layouts = computeShowcaseLayouts(payload);
              self.postMessage({ id, layouts });
            });
          `
          if (workerUrlRef.current) {
            URL.revokeObjectURL(workerUrlRef.current)
            workerUrlRef.current = null
          }
          const blobUrl = URL.createObjectURL(new Blob([inlineWorkerSource], { type: 'application/javascript' }))
          workerUrlRef.current = blobUrl
          workerRef.current = new Worker(blobUrl)
          return true
        } catch (inlineError) {
          console.error('[ShowcaseReel] 内联 Worker 初始化失败，将回退到主线程计算。', inlineError)
          return false
        }
      }

      if (tryModuleWorker()) {
        return true
      }

      return tryInlineWorker()
    }

    const hasWorker = ensureWorker()

    if (!hasWorker || !workerRef.current) {
      workerDisabledRef.current = true
      setLayouts(computeShowcaseLayouts(layoutParams))
      return
    }

    const worker = workerRef.current
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId

    const handleMessage = (event: MessageEvent<ShowcaseLayoutResponseMessage>) => {
      if (event.data?.id !== requestId) {
        return
      }

      setLayouts(event.data.layouts)
    }

    worker.addEventListener('message', handleMessage)
    worker.postMessage({
      id: requestId,
      payload: layoutParams,
    })

    return () => {
      worker.removeEventListener('message', handleMessage)
    }
  }, [layoutParams])

  const handleNavigate = useCallback(
    (direction: 1 | -1) => {
      if (slides.length === 0) return
      setActiveSlide((prev) => {
        const next = (prev + direction + slides.length) % slides.length
        return next
      })
    },
    [slides.length],
  )

  const handleKeyboardNavigation = useCallback(
    (event: KeyboardEvent) => {
      if (isOpen || slides.length === 0) return
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        handleNavigate(1)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        handleNavigate(-1)
      }
    },
    [handleNavigate, isOpen, slides.length],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyboardNavigation)
    return () => window.removeEventListener('keydown', handleKeyboardNavigation)
  }, [handleKeyboardNavigation])

  const handleOpen = useCallback(
    (photoId: string) => {
      const photoIndex = photos.findIndex((photo) => photo.id === photoId)
      if (photoIndex !== -1) {
        openViewer(photoIndex)
      }
    },
    [openViewer, photos],
  )

  if (!showcaseConfig.enable || slides.length === 0) {
    return null
  }

  return (
    <section className="relative pt-16 pb-12 lg:pt-20 lg:pb-16">
      <div className="px-4 lg:px-12">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-[0.3em] text-white/40 uppercase">
              {showcaseConfig.heading ?? 'Featured projects'}
            </p>
            <h2 className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">
              {showcaseConfig.subheading ?? '横向滑动探索精选瞬间'}
            </h2>
          </div>
          {slides.length > 1 && (
            <div className="flex items-center gap-3 self-start lg:self-end">
              <NavigationButton direction="prev" onClick={() => handleNavigate(-1)} disabled={activeSlide === 0} />
              <NavigationButton
                direction="next"
                onClick={() => handleNavigate(1)}
                disabled={activeSlide === slides.length - 1}
              />
            </div>
          )}
        </div>

        <m.div
          className="relative mx-auto flex h-[min(72vh,640px)] w-full max-w-[1180px] cursor-grab items-center justify-center select-none"
          drag={slides.length > 1 ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.18}
          dragMomentum={false}
          whileTap={{ cursor: 'grabbing' }}
          onDragEnd={(_, info) => {
            if (slides.length <= 1) return
            const threshold = 60
            if (info.offset.x < -threshold) {
              handleNavigate(1)
            } else if (info.offset.x > threshold) {
              handleNavigate(-1)
            }
          }}
        >
          {slides.map((slide, idx) => {
            const layout = layouts[idx]
            if (!layout || !layout.shouldRender) {
              return null
            }

            return (
              <ShowcaseSlide
                key={slide.photo.id}
                data={slide}
                layout={layout}
                isMobile={isMobile}
                onOpen={handleOpen}
              />
            )
          })}
        </m.div>

        {slides.length > 1 && (
          <div className="mx-auto flex max-w-[240px] items-center justify-center gap-2">
            {slides.map((slide, idx) => (
              <button
                key={slide.photo.id}
                type="button"
                className={clsx(
                  'h-1 rounded-full transition-all duration-300',
                  idx === activeSlide ? 'bg-accent/80 w-10' : 'w-6 bg-white/20 hover:bg-white/40',
                )}
                onClick={() => {
                  setActiveSlide(idx)
                }}
                aria-label={`Go to slide ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

const NavigationButton = ({
  direction,
  onClick,
  disabled,
}: {
  direction: 'prev' | 'next'
  onClick: () => void
  disabled: boolean
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'border-accent/20 bg-accent/10 hover:bg-accent/20 flex size-10 items-center justify-center rounded-full border text-white/80 backdrop-blur-2xl transition-all duration-200 hover:text-white',
        disabled && 'hover:bg-accent/10 cursor-not-allowed opacity-40 hover:text-white/80',
      )}
    >
      <i className={clsx('text-xl', direction === 'prev' ? 'i-mingcute-left-line' : 'i-mingcute-right-line')} />
    </button>
  )
}

const ShowcaseSlide = ({
  data,
  layout,
  isMobile,
  onOpen,
}: {
  data: ShowcaseSlideData
  layout: ShowcaseSlideLayout
  isMobile: boolean
  onOpen: (photoId: string) => void
}) => {
  const { photo, description, index } = data
  const width = isMobile ? '90vw' : 'min(72vw, 880px)'
  const height = isMobile ? 'min(70svh, 520px)' : 'min(72vh, 620px)'
  const shadowActive = '0 28px 110px rgba(10, 14, 32, 0.45)'
  const shadowInactive = '0 16px 60px rgba(8, 12, 28, 0.28)'

  const transition = useMemo(
    () => ({
      ...Spring.presets.smooth,
      damping: 18,
      stiffness: 220,
    }),
    [],
  )

  const [displaySrc, setDisplaySrc] = useState(() => photo.thumbnailUrl ?? photo.originalUrl)
  const [highResLoaded, setHighResLoaded] = useState(
    () => !photo.thumbnailUrl || photo.thumbnailUrl === photo.originalUrl,
  )

  useEffect(() => {
    const fallbackSrc = photo.thumbnailUrl ?? photo.originalUrl
    setDisplaySrc(fallbackSrc)
    setHighResLoaded(fallbackSrc === photo.originalUrl)
  }, [photo.originalUrl, photo.thumbnailUrl])

  useEffect(() => {
    if (highResLoaded) return
    const shouldPreloadHighRes = layout.isActive || layout.depth <= 1
    if (!shouldPreloadHighRes) return

    let cancelled = false
    const preloadImage = new Image()
    preloadImage.decoding = 'async'
    preloadImage.src = photo.originalUrl
    preloadImage.onload = () => {
      if (cancelled) return
      setDisplaySrc(photo.originalUrl)
      setHighResLoaded(true)
    }
    preloadImage.onerror = () => {
      if (cancelled) return
      setHighResLoaded(true)
    }

    return () => {
      cancelled = true
    }
  }, [highResLoaded, layout.depth, layout.isActive, photo.originalUrl])

  const formattedDate = useMemo(() => {
    const dateSource = photo.dateTaken || photo.lastModified
    if (!dateSource) return ''
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(new Date(dateSource))
    } catch {
      return ''
    }
  }, [photo.dateTaken, photo.lastModified])

  return (
    <div
      className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
      style={{ zIndex: Math.max(1, 100 - layout.depth * 10) }}
      aria-hidden={!layout.isActive}
    >
      <m.article
        data-showcase-slide="true"
        className="border-accent/20 bg-accent/[0.05] relative isolate flex overflow-hidden rounded-[28px] border backdrop-blur-xl"
        style={{
          width,
          height,
          pointerEvents: layout.isActive ? 'auto' : 'none',
          boxShadow: layout.isActive ? shadowActive : shadowInactive,
          willChange: 'transform, opacity',
          contain: 'layout paint',
        }}
        initial={{ opacity: 0, scale: 0.85, rotate: 0 }}
        animate={{
          x: layout.translateX,
          y: layout.translateY,
          scale: layout.scale,
          rotate: layout.rotate,
          opacity: layout.opacity,
        }}
        transition={transition}
      >
        <m.img
          src={displaySrc}
          alt={photo.title}
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
          decoding="async"
          fetchPriority={layout.isActive ? 'high' : 'low'}
          animate={{ scale: layout.isActive ? 1.08 : 1 }}
          transition={{ ...Spring.presets.smooth, stiffness: 220 }}
        />
        <div className="absolute inset-0 bg-gradient-to-tr from-black/75 via-black/40 to-transparent" />

        <div className="relative z-10 flex h-full w-full flex-col justify-between p-7 sm:p-10">
          <div className="flex items-center justify-between text-white/70">
            <span className="text-xs tracking-[0.35em] uppercase">{`Story ${String(index + 1).padStart(2, '0')}`}</span>
            {formattedDate ? <span className="text-xs font-medium">{formattedDate}</span> : null}
          </div>

          <m.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: layout.isActive ? 1 : 0.4, y: layout.isActive ? 0 : 10 }}
            transition={{ ...Spring.presets.snappy, delay: layout.isActive ? 0.12 : 0 }}
            className="max-w-xl"
          >
            <h3 className="text-2xl leading-tight font-semibold text-white sm:text-3xl">{photo.title}</h3>
            <p className="mt-4 text-sm leading-relaxed text-white/85 sm:text-base">
              {description || siteConfig.description}
            </p>
          </m.div>

          <div className="flex items-end justify-between gap-4">
            <div className="hidden text-sm text-white/60 sm:block">
              {data.total > 0 && (
                <span>
                  {index + 1} / {data.total}
                </span>
              )}
            </div>
            <MotionButtonBase
              type="button"
              className={clsx(
                'border-accent/20 bg-accent/20 hover:bg-accent/30 focus-visible:ring-accent/40 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium text-white/90 backdrop-blur-xl transition-transform duration-200',
                !layout.isActive && 'pointer-events-none opacity-0',
              )}
              whileTap={{ scale: 0.98 }}
              whileHover={{ scale: 1.04 }}
              onClick={() => onOpen(photo.id)}
            >
              <span>查看详情</span>
              <i className="i-mingcute-arrow-right-up-line text-base" />
            </MotionButtonBase>
          </div>
        </div>
      </m.article>
    </div>
  )
}
