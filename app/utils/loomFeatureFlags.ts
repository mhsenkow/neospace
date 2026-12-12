/**
 * Lightweight feature gates for heavier post-card affordances (Pass 3 Wave I).
 * Defaults keep edit-history + signal inspector lazy until opened.
 */

const STORAGE_KEY = 'loomspace-card-extras-v1'

export type LoomCardExtrasFlag = 'lazyEditHistory' | 'lazySignalInspect'

type CardExtrasPrefs = Partial<Record<LoomCardExtrasFlag, boolean>>

function readPrefs(): CardExtrasPrefs {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as CardExtrasPrefs
  } catch {
    return {}
  }
}

/** When true, edit-history UI loads only after the reader opens it. */
export function lazyEditHistoryEnabled(): boolean {
  const prefs = readPrefs()
  return prefs.lazyEditHistory !== false
}

/** When true, PostInspector mounts only while “Inspect signals” is open. */
export function lazySignalInspectEnabled(): boolean {
  const prefs = readPrefs()
  return prefs.lazySignalInspect !== false
}