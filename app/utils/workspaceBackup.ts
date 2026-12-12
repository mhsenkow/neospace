/**
 * Unified LoomSpace Workspace Backup & Restore (JSON).
 * Captures appearance preferences, board columns, Feed Packs, and custom algorithm
 * recipes — deliberately excludes OAuth tokens and secrets.
 */

export const WORKSPACE_BACKUP_VERSION = 2

export interface WorkspaceBackup {
  v: typeof WORKSPACE_BACKUP_VERSION
  app: 'loomspace'
  exportedAt: string
  appearance?: Record<string, unknown> | null
  columns?: unknown
  packs?: unknown
  algorithms?: unknown
  bookmarkFolders?: unknown
}

const SAFE_KEYS = {
  appearance: 'neospace_local_prefs',
  columns: 'neospace_columns_v2',
  packs: 'neospace_packs_v1',
  algorithms: 'neospace_algorithms_v1',
  bookmarkFolders: 'loomspace-bookmark-folders-v1',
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
  }
}

export function parseWorkspaceBackup(raw: string): WorkspaceBackup | null {
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceBackup>
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.v !== WORKSPACE_BACKUP_VERSION || parsed.app !== 'loomspace') return null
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
    }
  } catch {
    return null
  }
}

export function applyWorkspaceBackup(backup: WorkspaceBackup): { restored: string[] } {
  const restored: string[] = []
  if (typeof localStorage === 'undefined') return { restored }
  const write = (name: keyof typeof SAFE_KEYS, val: unknown) => {
    if (val == null) return
    try {
      localStorage.setItem(SAFE_KEYS[name], JSON.stringify(val))
      restored.push(name)
    } catch {
      /* quota */
    }
  }
  write('appearance', backup.appearance)
  write('columns', backup.columns)
  write('packs', backup.packs)
  write('algorithms', backup.algorithms)
  if (backup.bookmarkFolders != null) {
    applyBookmarkFoldersBackup(backup.bookmarkFolders)
    restored.push('bookmarkFolders')
  }
  return { restored }
}
