/**
 * Progressive View Transitions API helper.
 * Runs `updateDom` inside `document.startViewTransition` when supported and
 * reduced motion is not active; otherwise invokes `updateDom` synchronously.
 */
import { prefersReducedMotion } from '~/utils/reducedMotion'

export function supportsViewTransitions(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof (document as Document & { startViewTransition?: unknown }).startViewTransition === 'function'
  )
}

export async function runViewTransition(updateDom: () => void | Promise<void>): Promise<void> {
  if (!supportsViewTransitions() || prefersReducedMotion()) {
    await updateDom()
    return
  }
  const doc = document as Document & {
    startViewTransition: (cb: () => void | Promise<void>) => { finished: Promise<void> }
  }
  try {
    const transition = doc.startViewTransition(updateDom)
    await transition.finished
  } catch {
    // Fallback if transition was aborted by a concurrent navigation
  }
}
