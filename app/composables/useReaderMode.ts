/**
 * Distraction-Free Reader Mode state for long posts & RSS articles (X Article pattern).
 * Threshold for offering Reader from share menus / inline CTAs: {@link READER_PLAIN_TEXT_THRESHOLD}.
 */
import { ref } from 'vue'

/** Plain-text length above which Reader view is offered on Mastodon posts. */
export const READER_PLAIN_TEXT_THRESHOLD = 480

export interface ReaderArticle {
  title?: string
  authorName: string
  authorHandle?: string
  authorAvatar?: string
  publishedAt?: string
  html: string
  sourceUrl?: string
  wordCount: number
  readMinutes: number
}

const article = ref<ReaderArticle | null>(null)
const fontScale = ref(1)

export function estimateReadingTime(plainText: string): { wordCount: number; readMinutes: number } {
  const words = plainText.trim().split(/\s+/).filter(Boolean).length
  return { wordCount: words, readMinutes: Math.max(1, Math.round(words / 220)) }
}

export function useReaderMode() {
  function openReader(input: Omit<ReaderArticle, 'wordCount' | 'readMinutes'> & { plainText: string }) {
    const stats = estimateReadingTime(input.plainText)
    article.value = {
      title: input.title,
      authorName: input.authorName,
      authorHandle: input.authorHandle,
      authorAvatar: input.authorAvatar,
      publishedAt: input.publishedAt,
      html: input.html,
      sourceUrl: input.sourceUrl,
      ...stats,
    }
  }

  function closeReader() {
    article.value = null
    fontScale.value = 1
  }

  function stepFontScale(delta: number) {
    fontScale.value = Math.min(1.4, Math.max(0.85, Math.round((fontScale.value + delta) * 20) / 20))
  }

  return {
    article,
    fontScale,
    openReader,
    closeReader,
    stepFontScale,
  }
}
