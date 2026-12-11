/**
 * Edward 3D renderer capability probe: WebGPU -> WebGL2 -> WebGL1 -> graceful 2D fallback.
 */

export type EdwardRendererBackend = 'webgpu' | 'webgl2' | 'webgl1' | 'fallback-2d'

export interface EdwardGpuCapabilities {
  backend: EdwardRendererBackend
  hasWebGPU: boolean
  hasWebGL2: boolean
  hasWebGL1: boolean
}

export function detectEdwardGpuCapabilities(): EdwardGpuCapabilities {
  const hasWebGPU =
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    Boolean((navigator as Navigator & { gpu?: unknown }).gpu)

  let hasWebGL2 = false
  let hasWebGL1 = false
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas')
      hasWebGL2 = Boolean(c.getContext('webgl2'))
      if (!hasWebGL2) {
        hasWebGL1 = Boolean(c.getContext('webgl') || c.getContext('experimental-webgl'))
      }
    } catch {
      /* software/headless environment */
    }
  }

  // Three.js WebGLRenderer runs on WebGL2/WebGL1 today; WebGPU is detected for progressive opt-in
  const backend: EdwardRendererBackend = hasWebGL2
    ? 'webgl2'
    : hasWebGL1
      ? 'webgl1'
      : hasWebGPU
        ? 'webgpu'
        : 'fallback-2d'

  return { backend, hasWebGPU, hasWebGL2, hasWebGL1 }
}
