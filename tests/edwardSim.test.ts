import { describe, expect, it } from 'vitest'
import { integrateEdwardBubblePhysics, type EdwardPhysicsBall } from '~/utils/edwardSim'
import { detectEdwardGpuCapabilities } from '~/utils/edwardGpu'

function makeBall(identity: string, x: number, y: number, z: number, size = 1): EdwardPhysicsBall {
  return {
    identity,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    homeX: x,
    homeZ: z,
    speed: 0.5,
    phase: 0,
    size,
  }
}

describe('Subject 13: Edward 3D spatial hash collision & GPU capability probe', () => {
  it('separates overlapping bubbles via 3D spatial hash grid without disturbing distant bubbles', () => {
    const a = makeBall('a', 0, 0, 0, 1)
    const b = makeBall('b', 0.5, 0, 0, 1) // overlapping (minDist = 1.9)
    const far = makeBall('far', 20, 0, 0, 1)

    const nextTick = integrateEdwardBubblePhysics({
      balls: [a, b, far],
      physicsTick: 2, // increments to 3 -> % 3 === 0 runs spatial hash collision
      reducedMotion: false,
      tourId: null,
      tourTarget: { x: 0, y: 0, z: 0 },
      camera: null,
      t: 0,
      dt: 0.016,
      realDt: 0.016,
      hash01: () => 0.5,
    })

    expect(nextTick).toBe(3)
    expect(b.x - a.x).toBeGreaterThan(0.5)
    expect(Math.abs(far.x - 20)).toBeLessThan(0.5)
  })

  it('detects fallback-2d cleanly in headless/Node environments', () => {
    const caps = detectEdwardGpuCapabilities()
    expect(caps.backend).toBe('fallback-2d')
    expect(caps.hasWebGL2).toBe(false)
  })
})
