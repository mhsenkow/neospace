/**
 * DM bubbles drop the leading "@alice @bob" addressing — it's implied by the
 * chat — but only when every leading mention is a participant, so text like
 * "@home tonight" or a mention of someone new stays visible.
 */

// Mastodon wraps mentions as <span class="h-card"><a class="mention">@<span>user</span></a></span>
const LEADING_MENTIONS =
  /^(?:\s*<p>)?(?:\s*(?:<span[^>]*class="[^"]*h-card[^"]*"[^>]*>)?\s*<a[^>]*class="[^"]*mention[^"]*"[^>]*>.*?<\/a>\s*(?:<\/span>)?\s*)+/i

export function stripParticipantMentions(
  html: string,
  /** Participant accts as the viewer's server reports them ("alice", "bob@remote.social") */
  participantAccts: readonly string[],
  /** status.mentions — maps each link's href to its exact acct */
  mentions: readonly { url?: string | null; acct: string }[] = [],
): string {
  if (!html || !participantAccts.length) return html
  const participants = new Set(participantAccts.map((a) => a.replace(/^@/, '').toLowerCase()))
  const acctByUrl = new Map<string, string>()
  for (const m of mentions) {
    if (m.url) acctByUrl.set(m.url, m.acct.toLowerCase())
  }

  return html.replace(LEADING_MENTIONS, (lead) => {
    const anchors = [...lead.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gi)]
    const allParticipants = anchors.every((match) => {
      const href = /\bhref="([^"]*)"/i.exec(match[1] || '')?.[1] || ''
      const text = (match[2] || '').replace(/<[^>]*>/g, '').replace(/^@/, '').toLowerCase()
      // Prefer the exact acct; bare link text ("@alice") only identifies local accounts
      return participants.has(acctByUrl.get(href) ?? text)
    })
    if (!allParticipants) return lead
    return /^\s*<p>/i.exec(lead)?.[0] ?? ''
  })
}

const BODY_HANDLE_RE = /(?:^|[\s([{"'.,!?;:])@([a-z0-9_][a-z0-9_.-]*(?:@[a-z0-9.-]+\.[a-z]{2,})?)/gi

/**
 * Detect any `@handle` typed in a DM body who is NOT already a participant (or self).
 * On Mastodon, mentioning a new account in a direct post silently adds them to the thread.
 */
export function findAddedDmHandles(
  text: string,
  participantAccts: readonly string[],
  selfAcct?: string | null,
): string[] {
  if (!text || !text.includes('@')) return []
  const known = new Set<string>()
  const addKnown = (raw?: string | null) => {
    if (!raw) return
    const clean = raw.replace(/^@/, '').toLowerCase()
    if (!clean) return
    known.add(clean)
    const local = clean.split('@')[0]
    if (local) known.add(local)
  }
  for (const acct of participantAccts) addKnown(acct)
  addKnown(selfAcct)

  const added: string[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(BODY_HANDLE_RE)) {
    const raw = (m[1] || '').replace(/[.,!?;:]+$/, '')
    const lower = raw.toLowerCase()
    if (!lower || seen.has(lower)) continue
    if (known.has(lower)) continue
    seen.add(lower)
    added.push(raw)
  }
  return added
}
