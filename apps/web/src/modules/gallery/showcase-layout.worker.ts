/// <reference lib="webworker" />

import type { ShowcaseLayoutRequestMessage, ShowcaseLayoutResponseMessage } from './showcase-layout'
import { computeShowcaseLayouts } from './showcase-layout'

const ctx = self as unknown as DedicatedWorkerGlobalScope

ctx.addEventListener('message', (event: MessageEvent<ShowcaseLayoutRequestMessage>) => {
  const { id, payload } = event.data

  const layouts = computeShowcaseLayouts(payload)

  const response: ShowcaseLayoutResponseMessage = {
    id,
    layouts,
  }

  ctx.postMessage(response)
})
