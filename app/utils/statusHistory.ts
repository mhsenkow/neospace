/**
 * Mastodon Status Edit History API (`GET /api/v1/statuses/:id/history`).
 */
import { stripHtml } from '~/utils/stripHtml'

export interface StatusEditRevision {
  createdAt: string
  content: string
  plainText: string
  spoilerText: string
  sensitive: boolean
  mediaCount: number
}

interface RawStatusEdit {
  created_at?: string
  createdAt?: string
  content?: string
  spoiler_text?: string
  spoilerText?: string
  sensitive?: boolean
  media_attachments?: unknown[]
  mediaAttachments?: unknown[]
}

export function normalizeStatusHistory(raw: RawStatusEdit[]): StatusEditRevision[] {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => {
    const html = item.content || ''
    return {
      createdAt: item.created_at || item.createdAt || '',
      content: html,
      plainText: stripHtml(html),
      spoilerText: item.spoiler_text || item.spoilerText || '',
      sensitive: Boolean(item.sensitive),
      mediaCount: (item.media_attachments ?? item.mediaAttachments ?? []).length,
    }
  })
}

export async function fetchStatusHistory(
  statusId: string,
  baseUrl: string,
  accessToken?: string,
): Promise<StatusEditRevision[]> {
  const origin = baseUrl.replace(/\/+$/, '')
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  const res = await fetch(`${origin}/api/v1/statuses/${encodeURIComponent(statusId)}/history`, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) {
    throw new Error(`Edit history unavailable (${res.status})`)
  }
  const data = (await res.json()) as RawStatusEdit[]
  return normalizeStatusHistory(data)
}
