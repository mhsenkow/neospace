/**
 * Static Settings modal category & search target metadata.
 * Extracted from app/stores/settings.ts with strict NeoIconName typing.
 */
import type { NeoIconName } from '~/utils/neoIcons'

export interface SettingsCategory {
  id: string
  label: string
  icon: NeoIconName
  description?: string
  keywords?: string[]
}

/**
 * Prefix match on the keyword or any word of it ("sign out" <- "out"). Substring and reverse
 * matching made short keywords fire inside longer words (`ai` in "email", `ui` in "build").
 */
export function settingsKeywordMatches(keywords: string[] | undefined, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return false
  return !!keywords?.some((k) => k.startsWith(q) || k.split(/\s+/).some((w) => w.startsWith(q)))
}

/** A control inside a category. Search opens that category and scrolls here. */
export interface SettingsSearchTarget {
  id: string
  category: string
  label: string
  keywords: string[]
}

export const SETTINGS_TARGETS: SettingsSearchTarget[] = [
  { id: 'setting-display-name', category: 'profile', label: 'Display name', keywords: ['name', 'display', 'profile'] },
  { id: 'setting-bio', category: 'profile', label: 'Bio', keywords: ['bio', 'about', 'note'] },
  { id: 'setting-discoverable', category: 'profile', label: 'Discoverable', keywords: ['discoverable', 'discovery', 'directory', 'bot'] },
  { id: 'setting-remember-search', category: 'privacy', label: 'Remember searches', keywords: ['remember', 'explore', 'searches'] },
  { id: 'setting-follow-approval', category: 'privacy', label: 'Follow approval', keywords: ['locked', 'approve', 'approval', 'private'] },
  { id: 'setting-muted', category: 'privacy', label: 'Muted accounts', keywords: ['mute', 'muted'] },
  { id: 'setting-blocked', category: 'privacy', label: 'Blocked accounts', keywords: ['block', 'blocked'] },
  { id: 'setting-blocked-domains', category: 'privacy', label: 'Blocked domains', keywords: ['domain', 'domains'] },
  { id: 'setting-theme', category: 'appearance', label: 'Theme', keywords: ['theme', 'dark', 'light', 'color'] },
  { id: 'setting-chrome', category: 'appearance', label: 'Chrome', keywords: ['chrome', 'ui'] },
  { id: 'setting-type', category: 'appearance', label: 'Typography', keywords: ['font', 'type', 'typography', 'dyslexic'] },
  { id: 'setting-font-size', category: 'appearance', label: 'Font size', keywords: ['size', 'font size'] },
  { id: 'setting-radius', category: 'appearance', label: 'Corners', keywords: ['radius', 'corners', 'round'] },
  { id: 'setting-flip', category: 'appearance', label: 'Flip text', keywords: ['flip'] },
  { id: 'setting-density', category: 'appearance', label: 'Density', keywords: ['density', 'compact', 'packed'] },
  { id: 'setting-lines', category: 'appearance', label: 'Lines', keywords: ['lines', 'outline'] },
  { id: 'setting-motion', category: 'appearance', label: 'Motion', keywords: ['motion', 'animation', 'reduce'] },
  { id: 'setting-visibility', category: 'posting', label: 'Default visibility', keywords: ['visibility', 'public', 'unlisted', 'direct', 'followers'] },
  { id: 'setting-sensitive', category: 'posting', label: 'Sensitive media', keywords: ['sensitive', 'cw', 'warning'] },
  { id: 'setting-media-quality', category: 'posting', label: 'Photo upload size', keywords: ['quality', 'photo', 'upload', 'image', 'media'] },
  { id: 'setting-filters', category: 'filters', label: 'Filters', keywords: ['filter', 'filters', 'keyword', 'words'] },
  { id: 'setting-sign-out', category: 'account', label: 'Sign out', keywords: ['logout', 'sign out', 'signout'] },
  {
    id: 'setting-push-alerts',
    category: 'notifications',
    label: 'Push alerts',
    keywords: ['push', 'alerts', 'activity', 'web push', 'mention', 'notifications'],
  },
]

function targetMatches(target: SettingsSearchTarget, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return false
  return target.label.toLowerCase().includes(q) || settingsKeywordMatches(target.keywords, q)
}

/** First control the query names, so search can open its panel and scroll to it. */
export function firstSettingsTarget(query: string): SettingsSearchTarget | null {
  const q = query.trim()
  if (q.length < 2) return null
  return SETTINGS_TARGETS.find((target) => targetMatches(target, q)) ?? null
}

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: 'whats-new',
    label: "What's new",
    icon: 'sparkle',
    description: 'Short notes on recent LoomSpace updates',
    keywords: ['changelog', 'updates', 'release', 'notes', 'tldr', 'version', 'shipped'],
  },
  {
    id: 'profile',
    label: 'Profile',
    icon: 'user',
    description: 'Your public profile information',
    keywords: ['name', 'bio', 'display', 'about', 'discoverable', 'discovery', 'directory'],
  },
  {
    id: 'privacy',
    label: 'Privacy & Safety',
    icon: 'lock',
    description: 'Control who can see your content',
    keywords: ['mute', 'block', 'locked', 'private', 'approve', 'safety', 'hide', 'domain', 'domains'],
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: 'bell',
    description: 'Manage your notification preferences',
    keywords: ['alerts', 'mentions', 'email', 'activity', 'server', 'push', 'policy'],
  },
  {
    id: 'appearance',
    label: 'Appearance',
    icon: 'palette',
    description: 'Customize how LoomSpace looks',
    keywords: ['theme', 'dark', 'light', 'font', 'dyslexic', 'density', 'radius', 'ui', 'contrast', 'motion', 'css', 'size', 'corners', 'chrome', 'flip', 'lines'],
  },
  {
    id: 'posting',
    label: 'Posting Defaults',
    icon: 'pen',
    description: 'Default settings for new posts',
    keywords: ['visibility', 'public', 'unlisted', 'followers', 'sensitive', 'cw', 'compose', 'photo', 'photos', 'upload', 'quality', 'image', 'media'],
  },
  {
    id: 'filters',
    label: 'Filters',
    icon: 'ban',
    description: 'Content filters and muted words',
    keywords: ['mute', 'keyword', 'hide', 'words', 'phrases'],
  },
  {
    id: 'account',
    label: 'Account',
    icon: 'settings',
    description: 'Account settings and data',
    keywords: ['logout', 'sign out', 'clear', 'data', 'export', 'backup', 'opml', 'instance', 'linked', 'accounts'],
  },
  {
    id: 'humans',
    label: 'Bots & human badges',
    icon: 'heart',
    description: 'Why LoomSpace highlights real people — and how bot labels work',
    keywords: [
      'human',
      'humans',
      'bot',
      'bots',
      'intent',
      'mission',
      'values',
      'ai',
      'reality',
      'photo',
      'verify',
      'proof',
      'edward',
    ],
  },
]
