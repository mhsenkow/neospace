import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nextRovingIndex } from '~/utils/rovingTablist'
import { matchDesktopShortcut } from '~/composables/useDesktopShortcuts'

describe('Subject 14 & 19: APG Roving Tabindex & Desktop Cmd Shortcuts', () => {
  it('wraps ArrowLeft/ArrowRight and handles Home/End cleanly', () => {
    expect(nextRovingIndex(0, 3, 'ArrowRight')).toBe(1)
    expect(nextRovingIndex(2, 3, 'ArrowRight')).toBe(0)
    expect(nextRovingIndex(0, 3, 'ArrowLeft')).toBe(2)
    expect(nextRovingIndex(1, 3, 'Home')).toBe(0)
    expect(nextRovingIndex(1, 3, 'End')).toBe(2)
    expect(nextRovingIndex(1, 3, 'Tab')).toBeNull()
  })

  it('matches Cmd/Ctrl+K, Cmd/Ctrl+,, Cmd/Ctrl+N and Cmd/Ctrl+1..5', () => {
    const base = { metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, defaultPrevented: false, target: null }
    expect(matchDesktopShortcut({ ...base, key: 'k' })).toEqual({ action: 'cmdk' })
    expect(matchDesktopShortcut({ ...base, key: ',' })).toEqual({ action: 'settings' })
    expect(matchDesktopShortcut({ ...base, key: 'n' })).toEqual({ action: 'compose' })
    expect(matchDesktopShortcut({ ...base, key: '3' })).toEqual({ action: 'navigate', path: '/messages' })
    expect(matchDesktopShortcut({ ...base, metaKey: false, key: 'k' })).toBeNull()
  })

  it('Command Palette uses listbox activedescendant', () => {
    const src = readFileSync(join(__dirname, '../app/components/CommandPalette.vue'), 'utf8')
    expect(src).toMatch(/role="listbox"/)
    expect(src).toMatch(/aria-activedescendant/)
  })

  it('PostMedia carousel handles Home/End keys', () => {
    const src = readFileSync(join(__dirname, '../app/components/post/PostMedia.vue'), 'utf8')
    expect(src).toMatch(/e\.key === 'Home'/)
    expect(src).toMatch(/e\.key === 'End'/)
  })
})
