export interface ShowcaseLayoutParams {
  activeIndex: number
  total: number
  maxStack: number
  isMobile: boolean
}

export interface ShowcaseSlideLayout {
  index: number
  offset: number
  depth: number
  translateX: number
  translateY: number
  rotate: number
  scale: number
  opacity: number
  isActive: boolean
  shouldRender: boolean
}

export interface ShowcaseLayoutRequestMessage {
  id: number
  payload: ShowcaseLayoutParams
}

export interface ShowcaseLayoutResponseMessage {
  id: number
  layouts: ShowcaseSlideLayout[]
}

export const computeShowcaseLayouts = ({
  activeIndex,
  total,
  maxStack,
  isMobile,
}: ShowcaseLayoutParams): ShowcaseSlideLayout[] => {
  if (total <= 0) {
    return []
  }

  const normalizedActive = ((activeIndex % total) + total) % total

  const horizontalSpacing = isMobile ? 110 : 160
  const verticalSpacing = isMobile ? 18 : 26
  const scaleActive = isMobile ? 1.05 : 1.08

  const layouts: ShowcaseSlideLayout[] = []
  const half = Math.floor(total / 2)

  for (let index = 0; index < total; index += 1) {
    let offset = index - normalizedActive

    if (offset > half) {
      offset -= total
    } else if (offset < -half) {
      offset += total
    }

    const depth = Math.abs(offset)
    const isActiveSlide = offset === 0
    const baseScale = 1 - Math.min(depth * 0.08, 0.32)
    const scale = isActiveSlide ? scaleActive : baseScale
    const rotate = offset * -8
    const translateX = offset * horizontalSpacing
    const translateY = depth * verticalSpacing
    const opacity = isActiveSlide ? 1 : Math.max(0.38, 0.82 - depth * 0.16)
    const shouldRender = depth <= maxStack

    layouts.push({
      index,
      offset,
      depth,
      translateX,
      translateY,
      rotate,
      scale,
      opacity,
      isActive: isActiveSlide,
      shouldRender,
    })
  }

  return layouts
}
