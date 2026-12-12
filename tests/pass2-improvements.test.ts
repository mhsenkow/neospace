import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  applyWorkspaceBackup,
  buildWorkspaceBackup,
  normalizeAlgorithmsBackup,
  normalizeColumnsBackup,
  parseWorkspaceBackup,
  WORKSPACE_BACKUP_VERSION,
} from '../app/utils/workspaceBackup'
import { annotateSelfThreadBundles } from '../app/utils/threadBundle'
import { resolveUniversalLinkPath } from '../app/utils/nativeCapabilities'
import { buildPostShareActions } from '../app/utils/postShareActions'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memory.set(k, v)
  },
  removeItem: (k: string) => {
    memory.delete(k)
  },
  clear: () => memory.clear(),
  key: (i: number) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size
  },
})

const root = join(__dirname, '..')

describe('Pass 2 Wave E regressions', () => {
  beforeEach(() => {
    memory.clear()
  })

  it('ProfileHoverCard navigates with ?user= query (not /profile/:acct)', () => {
    const src = readFileSync(join(root, 'app/components/ProfileHoverCard.vue'), 'utf8')
    expect(src).toMatch(/path:\s*['"]\/profile['"]/)
    expect(src).toMatch(/query:\s*\{\s*user:/)
    expect(src).not.toMatch(/`\/profile\/\$\{/)
  })

  it('TimelineColumn wires thread-connect (not thread-connector)', () => {
    const src = readFileSync(join(root, 'app/components/TimelineColumn.vue'), 'utf8')
    expect(src).toMatch(/:thread-connect=/)
    expect(src).not.toMatch(/:thread-connector=/)
  })

  it('threadBundle sets connectors and hiddenTailCount on long self-reply runs', () => {
    const statuses = [
      { id: '1', inReplyToId: null, account: { id: 'a' } },
      { id: '2', inReplyToId: '1', account: { id: 'a' } },
      { id: '3', inReplyToId: '2', account: { id: 'a' } },
      { id: '4', inReplyToId: '3', account: { id: 'a' } },
    ] as any
    const map = annotateSelfThreadBundles(statuses)
    expect(map.get('1')?.connector).toBeTruthy()
    expect(map.get('4')?.hiddenTailCount).toBe(1)
  })

  it('normalizeColumnsBackup wraps bare arrays as { v:1, byAccount }', () => {
    const cols = [{ id: 'c1', feedType: 'home' }]
    expect(normalizeColumnsBackup(cols, 'acct1')).toEqual({
      v: 1,
      byAccount: { acct1: { columns: cols, activePackId: null } },
    })
  })

  it('normalizeAlgorithmsBackup wraps recipes as { v:1, recipes }', () => {
    expect(normalizeAlgorithmsBackup([{ id: 'r1', name: 'X' }])).toEqual({
      v: 1,
      recipes: [{ id: 'r1', name: 'X' }],
    })
  })

  it('applyWorkspaceBackup round-trip restores columns + algorithms + folders', () => {
    const backup = buildWorkspaceBackup({
      appearance: { theme: 'dark' },
      columns: normalizeColumnsBackup([{ id: 'c1' }], 'me'),
      algorithms: normalizeAlgorithmsBackup([{ id: 'algo1', name: 'For you' }]),
      bookmarkFolders: [{ id: 'bf', name: 'Later', statusIds: ['s1'], createdAt: 1 }],
    })
    expect(backup.v).toBe(WORKSPACE_BACKUP_VERSION)
    const { restored } = applyWorkspaceBackup(backup)
    expect(restored).toContain('columns')
    expect(restored).toContain('algorithms')
    expect(restored).toContain('bookmarkFolders')
    expect(localStorage.getItem('neospace_columns_v2')).toBeTruthy()
    expect(localStorage.getItem('neospace_algorithms_v1')).toBeTruthy()
  })

  it('parseWorkspaceBackup upgrades v1 appearance-only backups', () => {
    const parsed = parseWorkspaceBackup(
      JSON.stringify({
        v: 1,
        app: 'loomspace',
        exportedAt: '2020-01-01',
        appearance: { density: 'comfy' },
      }),
    )
    expect(parsed?.v).toBe(WORKSPACE_BACKUP_VERSION)
    expect(parsed?.appearance).toEqual({ density: 'comfy' })
  })

  it('SettingsAccountPanel import calls applyWorkspaceBackup', () => {
    const src = readFileSync(join(root, 'app/components/settings/SettingsAccountPanel.vue'), 'utf8')
    expect(src).toMatch(/applyWorkspaceBackup\(/)
    expect(src).toMatch(/reloadFromStorage\(/)
  })

  it('nativeCapabilities allow exact /profile and /groups', () => {
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/profile')).toBe('/profile')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/groups')).toBe('/groups')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/profile?user=alice')).toBe(
      '/profile?user=alice',
    )
  })

  it('PostVideoPlayer expands via open emit', () => {
    const src = readFileSync(join(root, 'app/components/post/PostVideoPlayer.vue'), 'utf8')
    expect(src).toMatch(/emit\('open'/)
    expect(src).toMatch(/Open media viewer/)
  })

  it('folder save actions work without bookmark gate', () => {
    const items = buildPostShareActions({
      hasSystemShare: false,
      canInteract: true,
      canQuote: false,
      isRssItem: false,
      plainTextLength: 10,
      hasStatusUrl: true,
      isBookmarked: false,
      folders: [{ id: 'f1', name: 'Queue', containsStatus: false }],
    })
    expect(items.some((i) => i.id === 'folder:f1')).toBe(true)
  })

  it('notifications store caps loaded list at 400', () => {
    const src = readFileSync(join(root, 'app/stores/notifications.ts'), 'utf8')
    expect(src).toMatch(/MAX_LOADED_NOTIFICATIONS\s*=\s*400/)
  })

  it('logout clears entities, relationships, and offline queue', () => {
    const src = readFileSync(join(root, 'app/stores/instances.ts'), 'utf8')
    expect(src).toMatch(/clearForAccount\(/)
    expect(src).toMatch(/clearRelationshipCache\(/)
    expect(src).toMatch(/pruneOfflineQueueForInstance\(/)
  })

  it('useMastodonLists keeps cache on error', () => {
    const src = readFileSync(join(root, 'app/composables/useMastodonLists.ts'), 'utf8')
    // catch sets error only — does not clear lists.value
    expect(src).toMatch(/} catch \(e\) \{\s*error\.value =/s)
    expect(src).not.toMatch(/catch \(e\) \{\s*lists\.value = \[\]/s)
  })

  it('nativeCapabilities and AASA include packs/algorithms paths', () => {
    const aasa = readFileSync(join(root, 'public/apple-app-site-association'), 'utf8')
    expect(aasa).toMatch(/\/packs\/\*/)
    expect(aasa).toMatch(/\/algorithms\/\*/)
  })

  it('CommandPalette exposes Refresh feed + listbox activedescendant', () => {
    const src = readFileSync(join(root, 'app/components/CommandPalette.vue'), 'utf8')
    expect(src).toMatch(/Refresh feed/)
    expect(src).toMatch(/aria-activedescendant/)
  })
})
