/**
 * Unified LoomSpace Workspace Backup & Restore (JSON).
 * Captures appearance preferences, board columns, Feed Packs, custom algorithm
 * recipes, bookmark folders, desk layout, sidebar rail, and other safe device
 * prefs — deliberately excludes OAuth tokens and secrets.
 *
 * Storage key families (migration reference):
 * | Prefix / key              | Era        | Included in backup? |
 * |---------------------------|------------|---------------------|
 * | `neospace_*`              | NeoSpace → LoomSpace | Partial (see SAFE_KEYS) |
 * | `neospace-local_prefs`    | (alias)    | appearance |
 * | `loomspace-*`             | LoomSpace  | bookmark folders, RSS read, media mute |
 * | `neo-*` / `neo:`          | Short keys | offline queue only (not push maps) |
 * | `ibm.tools.shared`        | IBM suite  | No — synced separately via suite look |
 *
 * Intentionally excluded from export (security / re-auth / ephemeral):
 * - `neospace_instances`, `neospace_tokens`, `neospace_auth` — accounts & OAuth
 * - `neo-web-push-accounts-v2`, client secrets, PKCE verifiers
 * - IndexedDB entity cache, relationship cache, notification payload cache
 * - Session-only keys (`loomspace-sensitive-revealed-v1`, session flags)
 */

export const WORKSPACE_BACKUP_VERSION = 2

export interface WorkspaceBackup {
  v: number
  app: 'loomspace'
  exportedAt: string
  appearance?: Record<string, unknown> | null
  columns?: unknown
  packs?: unknown
  algorithms?: unknown
  bookmarkFolders?: unknown
  deskLayout?: unknown
  sidebarRail?: string | null
  offlineQueue?: unknown
  rssReadState?: unknown
  recentSearches?: unknown
  notifLastRead?: unknown
  composeModality?: unknown
  edwardPrefs?: unknown
}

const SAFE_KEYS = {
  appearance: 'neospace_local_prefs',
  columns: 'neospace_columns_v2',
  packs: 'neospace_packs_v1',
  algorithms: 'neospace_algorithms_v1',
  bookmarkFolders: 'loomspace-bookmark-folders-v1',
  deskLayout: 'neospace_desk_layout_v2',
  sidebarRail: 'neospace_sidebar_rail',
  offlineQueue: 'neo-offline-queue-v1',
  rssReadState: 'loomspace_rss_read_v1',
  recentSearches: 'neospace_recent_searches_v1',
  notifLastRead: 'neospace_notif_last_read_v2',
  composeModality: 'neospace_compose_modality_v1',
  edwardPrefs: 'neospace_edward_prefs_v1',
} as const

const BOOKMARK_FOLDERS_PREFIX = SAFE_KEYS.bookmarkFolders

function readBookmarkFoldersBackup(): unknown {
  if (typeof localStorage === 'undefined') return null
  const out: Record<string, unknown> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || (key !== BOOKMARK_FOLDERS_PREFIX && !key.startsWith(`${BOOKMARK_FOLDERS_PREFIX}:`))) {
      continue
    }
    const parsed = readJsonStorage(key)
    if (parsed == null) continue
    const scope =
      key === BOOKMARK_FOLDERS_PREFIX ? '__legacy__' : key.slice(BOOKMARK_FOLDERS_PREFIX.length + 1)
    out[scope] = parsed
  }
  return Object.keys(out).length ? out : readJsonStorage(BOOKMARK_FOLDERS_PREFIX)
}

function applyBookmarkFoldersBackup(val: unknown) {
  if (val == null || typeof localStorage === 'undefined') return
  if (Array.isArray(val)) {
    try {
      localStorage.setItem(BOOKMARK_FOLDERS_PREFIX, JSON.stringify(val))
    } catch {
      /* quota */
    }
    return
  }
  if (typeof val !== 'object') return
  for (const [scope, data] of Object.entries(val as Record<string, unknown>)) {
    if (data == null) continue
    const key =
      scope === '__legacy__' ? BOOKMARK_FOLDERS_PREFIX : `${BOOKMARK_FOLDERS_PREFIX}:${scope}`
    try {
      localStorage.setItem(key, JSON.stringify(data))
    } catch {
      /* quota */
    }
  }
}

function readJsonStorage(key: string): unknown {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function readStringStorage(key: string): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Normalize algorithms override to `{ v: 1, recipes }` persistence shape. */
export function normalizeAlgorithmsBackup(val: unknown): { v: 1; recipes: unknown[] } | null {
  if (val == null) return null
  if (Array.isArray(val)) return { v: 1, recipes: val.filter((r) => r && typeof r === 'object' && !(r as { builtin?: boolean }).builtin) }
  if (typeof val === 'object' && Array.isArray((val as { recipes?: unknown }).recipes)) {
    return { v: 1, recipes: (val as { recipes: unknown[] }).recipes }
  }
  return null
}

/** Normalize columns override to `{ v: 1, byAccount }` when a bare array is passed. */
export function normalizeColumnsBackup(
  val: unknown,
  accountKey = 'guest',
): unknown {
  if (val == null) return null
  if (Array.isArray(val)) {
    return {
      v: 1,
      byAccount: {
        [accountKey]: { columns: val, activePackId: null },
      },
    }
  }
  return val
}

export function buildWorkspaceBackup(overrides?: Partial<WorkspaceBackup>): WorkspaceBackup {
  return {
    v: WORKSPACE_BACKUP_VERSION,
    app: 'loomspace',
    exportedAt: new Date().toISOString(),
    appearance: (overrides?.appearance ?? readJsonStorage(SAFE_KEYS.appearance)) as
      | Record<string, unknown>
      | null,
    columns: overrides?.columns ?? readJsonStorage(SAFE_KEYS.columns),
    packs: overrides?.packs ?? readJsonStorage(SAFE_KEYS.packs),
    algorithms: overrides?.algorithms ?? readJsonStorage(SAFE_KEYS.algorithms),
    bookmarkFolders: overrides?.bookmarkFolders ?? readBookmarkFoldersBackup(),
    deskLayout: overrides?.deskLayout ?? readJsonStorage(SAFE_KEYS.deskLayout),
    sidebarRail:
      overrides?.sidebarRail !== undefined
        ? overrides.sidebarRail
        : readStringStorage(SAFE_KEYS.sidebarRail),
    offlineQueue: overrides?.offlineQueue ?? readJsonStorage(SAFE_KEYS.offlineQueue),
    rssReadState: overrides?.rssReadState ?? readJsonStorage(SAFE_KEYS.rssReadState),
    recentSearches: overrides?.recentSearches ?? readJsonStorage(SAFE_KEYS.recentSearches),
    notifLastRead: overrides?.notifLastRead ?? readJsonStorage(SAFE_KEYS.notifLastRead),
    composeModality: overrides?.composeModality ?? readJsonStorage(SAFE_KEYS.composeModality),
    edwardPrefs: overrides?.edwardPrefs ?? readJsonStorage(SAFE_KEYS.edwardPrefs),
  }
}

export function parseWorkspaceBackup(raw: string): WorkspaceBackup | null {
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceBackup>
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.app !== 'loomspace') return null
    // Accept v1 (appearance-era) and v2; upgrade on parse
    if (parsed.v !== 1 && parsed.v !== WORKSPACE_BACKUP_VERSION) return null
    return {
      v: WORKSPACE_BACKUP_VERSION,
      app: 'loomspace',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      appearance:
        parsed.appearance && typeof parsed.appearance === 'object'
          ? (parsed.appearance as Record<string, unknown>)
          : null,
      columns: parsed.columns ?? null,
      packs: parsed.packs ?? null,
      algorithms: parsed.algorithms ?? null,
      bookmarkFolders: parsed.bookmarkFolders ?? null,
      deskLayout: parsed.deskLayout ?? null,
      sidebarRail: typeof parsed.sidebarRail === 'string' ? parsed.sidebarRail : null,
      offlineQueue: parsed.offlineQueue ?? null,
      rssReadState: parsed.rssReadState ?? null,
      recentSearches: parsed.recentSearches ?? null,
      notifLastRead: parsed.notifLastRead ?? null,
      composeModality: parsed.composeModality ?? null,
      edwardPrefs: parsed.edwardPrefs ?? null,
    }
  } catch {
    return null
  }
}

export function applyWorkspaceBackup(backup: WorkspaceBackup): { restored: string[]; failed: string[] } {
  const restored: string[] = []
  const failed: string[] = []
  if (typeof localStorage === 'undefined') return { restored, failed }
  const write = (name: keyof typeof SAFE_KEYS, val: unknown) => {
    if (val == null) return
    try {
      if (name === 'sidebarRail') {
        if (typeof val === 'string') {
          localStorage.setItem(SAFE_KEYS.sidebarRail, val)
          restored.push(name)
        }
        return
      }
      localStorage.setItem(SAFE_KEYS[name], JSON.stringify(val))
      restored.push(name)
    } catch {
      failed.push(name)
    }
  }
  write('appearance', backup.appearance)
  write('columns', normalizeColumnsBackup(backup.columns) ?? backup.columns)
  write('packs', backup.packs)
  const alg = normalizeAlgorithmsBackup(backup.algorithms)
  write('algorithms', alg ?? backup.algorithms)
  write('deskLayout', backup.deskLayout)
  if (backup.sidebarRail != null) write('sidebarRail', backup.sidebarRail)
  if (backup.bookmarkFolders != null) {
    applyBookmarkFoldersBackup(backup.bookmarkFolders)
    restored.push('bookmarkFolders')
  }
  write('offlineQueue', backup.offlineQueue)
  write('rssReadState', backup.rssReadState)
  write('recentSearches', backup.recentSearches)
  write('notifLastRead', backup.notifLastRead)
  write('composeModality', backup.composeModality)
  write('edwardPrefs', backup.edwardPrefs)
  return { restored, failed }
}