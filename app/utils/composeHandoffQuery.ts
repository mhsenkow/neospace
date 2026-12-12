export type ComposeHandoffMode = 'loom' | 'bruh' | 'notebook'

export interface ParsedComposeHandoffQuery {
  mode: ComposeHandoffMode
  story: string
  text: string
}

const MODES = new Set<ComposeHandoffMode>(['loom', 'bruh', 'notebook'])
const MAX_FIELD_CHARS = 12_000

function clipField(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, MAX_FIELD_CHARS)
}

/**
 * Parse and validate `?compose=…` handoff params from a route query object.
 * Returns null when the query is not a recognized handoff.
 */
export function parseComposeHandoffQuery(
  query: Record<string, unknown>,
): ParsedComposeHandoffQuery | null {
  const modeRaw = String(query.compose ?? '').trim().toLowerCase()
  if (!MODES.has(modeRaw as ComposeHandoffMode)) return null
  const story = clipField(query.story)
  const text = clipField(query.text)
  if (!story && !text) return null
  return { mode: modeRaw as ComposeHandoffMode, story, text }
}