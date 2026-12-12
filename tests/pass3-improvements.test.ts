import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nextMaxIdFromLink } from '../app/utils/linkHeader'
import { statusIdentity } from '../app/utils/statusIdentity'

const root = join(__dirname, '..')

describe('Pass 3 Wave A–J regressions', () => {
  it('guest compose Sign in routes to /login', () => {
    const src = readFileSync(join(root, 'app/components/RealComposeBox.vue'), 'utf8')
    expect(src).toMatch(/['"]\/login['"]/)
  })

  it('guest profile supports ?user= public load path', () => {
    const src = readFileSync(join(root, 'app/pages/profile.vue'), 'utf8')
    expect(src).toMatch(/query\.user|userQuery|route\.query\.user/)
  })

  it('login page offers Keep browsing home link', () => {
    const src = readFileSync(join(root, 'app/pages/login.vue'), 'utf8')
    expect(src).toMatch(/Keep browsing|keep browsing/i)
  })

  it('RSS prompts use overlay text prompt, not window.prompt', () => {
    for (const rel of [
      'app/composables/useBoardColumns.ts',
      'app/composables/useRssFeedPrompt.ts',
      'app/components/TimelineColumn.vue',
      'app/components/shell/MobileDrawer.vue',
    ]) {
      const src = readFileSync(join(root, rel), 'utf8')
      expect(src).not.toMatch(/window\.prompt\s*\(/)
    }
    expect(readFileSync(join(root, 'app/stores/overlay.ts'), 'utf8')).toMatch(/openTextPrompt/)
  })

  it('pack UIs do not call window.prompt', () => {
    for (const rel of [
      'app/components/shell/DesktopSidebar.vue',
      'app/components/shell/MobileDrawer.vue',
    ]) {
      const src = readFileSync(join(root, rel), 'utf8')
      expect(src).not.toMatch(/window\.prompt\s*\(/)
    }
  })

  it('NeoLightbox zen mode keeps a dismiss control', () => {
    const src = readFileSync(join(root, 'app/components/NeoLightbox.vue'), 'utf8')
    expect(src).toMatch(/zen/i)
    expect(src).toMatch(/Escape|close|dismiss/i)
  })

  it('linkHeader parses relative next links', () => {
    const maxId = nextMaxIdFromLink('</api/v1/timelines/public?max_id=2>; rel="next"')
    expect(maxId).toBe('2')
  })

  it('statusIdentity is stable for the same status object', () => {
    const status = {
      id: '1',
      uri: 'https://example.social/users/a/statuses/1',
      url: 'https://example.social/@a/1',
      account: { acct: 'a', url: 'https://example.social/@a' },
    } as any
    const a = statusIdentity(status)
    const b = statusIdentity(status)
    expect(a).toBe(b)
    expect(a).toBeTruthy()
  })

  it('push handler uses loomspace-activity tag', () => {
    const src = readFileSync(join(root, 'public/push-handler.js'), 'utf8')
    expect(src).toMatch(/loomspace-activity/)
    expect(src).not.toMatch(/['"]neo-activity['"]/)
  })

  it('iOS project is on Build 12', () => {
    const pbx = readFileSync(join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8')
    expect(pbx).toMatch(/CURRENT_PROJECT_VERSION = 12;/)
  })

  it('instances store still owns public timeline fallback path', () => {
    const src = readFileSync(join(root, 'app/stores/instances.ts'), 'utf8')
    expect(src).toMatch(/public/i)
  })
})
