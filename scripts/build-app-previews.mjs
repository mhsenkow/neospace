#!/usr/bin/env node
/**
 * Record real-motion App Store preview videos (Apple-spec H.264 + AAC) via Playwright
 * plus a dedicated App Review walkthrough video.
 *
 * Specs: https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.LOOMSPACE_SHOT_BASE || 'https://neospace.ibm.io').replace(/\/$/, '')

const JOBS = [
  {
    name: 'iphone67',
    out: 'ios/store/preview-iphone67.mp4',
    w: 886,
    h: 1920,
    viewport: { width: 443, height: 960 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
  {
    name: 'ipad13',
    out: 'ios/store/preview-ipad13.mp4',
    w: 1200,
    h: 1600,
    viewport: { width: 900, height: 1200 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
  {
    name: 'mac16x10',
    out: 'macos/store/preview-mac.mp4',
    w: 1920,
    h: 1080,
    viewport: { width: 1280, height: 720 },
    isMobile: false,
    hasTouch: false,
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  },
]

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status})`)
}

async function smoothScroll(page, steps = 6, deltaY = 220, pauseMs = 450) {
  for (let i = 0; i < steps; i++) {
    await page.evaluate((dy) => {
      const scroller =
        document.querySelector('.column-scroll, .timeline-scroll, main') || document.scrollingElement
      if (scroller) scroller.scrollBy({ top: dy, behavior: 'smooth' })
    }, deltaY)
    await page.waitForTimeout(pauseMs)
  }
}

async function recordJob(browser, job, includeReviewSteps = false) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `loomspace-vid-${job.name}-`))
  const context = await browser.newContext({
    viewport: job.viewport,
    isMobile: job.isMobile,
    hasTouch: job.hasTouch,
    userAgent: job.userAgent,
    colorScheme: 'dark',
    recordVideo: { dir: tmpDir, size: job.viewport },
  })
  await context.addInitScript(() => {
    try {
      localStorage.setItem('neospace_whats_new_seen', '9999')
      localStorage.setItem('neospace_coach_seen', '1')
      sessionStorage.setItem('neospace_install_banner_dismissed', '1')
    } catch {
      /* ignore */
    }
  })

  const page = await context.newPage()
  page.setDefaultTimeout(25_000)
  let rawVideoPath = ''
  try {
    await page.goto(`${BASE}/?preview=1`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForTimeout(2800)
    await smoothScroll(page, 6, 240, 500)

    await page.goto(`${BASE}/explore`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForTimeout(2200)
    await smoothScroll(page, 4, 220, 450)

    await page.goto(`${BASE}/groups`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForTimeout(2000)
    await smoothScroll(page, 3, 200, 450)

    if (includeReviewSteps) {
      await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
      await page.waitForTimeout(2200)
      await page.goto(`${BASE}/privacy`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
      await page.waitForTimeout(2000)
      await smoothScroll(page, 3, 220, 450)
    } else {
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
      await page.waitForTimeout(2200)
      await smoothScroll(page, 4, 240, 450)
    }

    const vid = page.video()
    await context.close()
    rawVideoPath = vid ? await vid.path() : ''
  } finally {
    await context.close().catch(() => {})
  }

  if (!rawVideoPath || !fs.existsSync(rawVideoPath)) {
    throw new Error(`${job.name}: Playwright did not produce a video file`)
  }

  const out = path.join(ROOT, job.out)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const maxDur = includeReviewSteps ? '28' : '22'
  // Transcode to Apple App Preview spec: H.264 High, yuv420p, 30fps, exact target dims, AAC stereo 44.1kHz
  run('ffmpeg', [
    '-y',
    '-i',
    rawVideoPath,
    '-f',
    'lavfi',
    '-i',
    'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-t',
    maxDur,
    '-vf',
    `scale=${job.w}:${job.h}:force_original_aspect_ratio=decrease,pad=${job.w}:${job.h}:(ow-iw)/2:(oh-ih)/2:color=#111111,fps=30,format=yuv420p`,
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level',
    '4.1',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    '8M',
    '-maxrate',
    '10M',
    '-bufsize',
    '16M',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '44100',
    '-shortest',
    '-movflags',
    '+faststart',
    out,
  ])

  fs.rmSync(tmpDir, { recursive: true, force: true })
  const mb = (fs.statSync(out).size / (1024 * 1024)).toFixed(2)
  console.log(`  wrote ${job.out} (${mb} MB, ${job.w}×${job.h})`)
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  try {
    for (const job of JOBS) {
      console.log(`\n→ recording ${job.name} (${job.w}×${job.h}) from ${BASE}`)
      await recordJob(browser, job, false)
    }
    // Dedicated App Review walkthrough video (hosted on neospace.ibm.io/review/loomspace-review-demo.mp4)
    console.log('\n→ recording App Review walkthrough video')
    await recordJob(
      browser,
      {
        ...JOBS[0],
        name: 'review-demo',
        out: 'public/review/loomspace-review-demo.mp4',
      },
      true,
    )
  } finally {
    await browser.close()
  }
  console.log('\nDone. All real-motion preview videos and review walkthrough recorded.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
