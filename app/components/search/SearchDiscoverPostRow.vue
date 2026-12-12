<script setup lang="ts">
/**
 * Compact post row for Explore discovery (trending / previews) — not full RealPostCard.
 */
import type { mastodon } from 'masto'
import { stripHtml } from '~/utils/stripHtml'
import { plainDisplayName } from '~/utils/displayName'
import { formatCompactRelativeTime } from '~/utils/relativeTime'

const props = defineProps<{
  status: mastodon.v1.Status
}>()

const src = computed(() => props.status.reblog || props.status)
const author = computed(() =>
  plainDisplayName(src.value.account?.displayName, src.value.account?.username),
)
const excerpt = computed(() => {
  const spoiler = src.value.spoilerText?.trim()
  if (spoiler) return spoiler
  const text = stripHtml(src.value.content || '')
  return text.length > 180 ? `${text.slice(0, 177)}…` : text
})
const thumb = computed(() => {
  const att = src.value.mediaAttachments?.[0]
  if (!att) return null
  return att.previewUrl || att.url || att.remoteUrl || null
})
const when = computed(() =>
  src.value.createdAt ? formatCompactRelativeTime(src.value.createdAt) : '',
)
const toStatus = computed(() => `/status/${props.status.id}`)
</script>

<template>
  <article class="discover-post">
    <NuxtLink :to="toStatus" class="discover-post__link">
      <img
        v-if="thumb"
        :src="thumb"
        alt=""
        class="discover-post__thumb"
        loading="lazy"
        decoding="async"
      />
      <span class="discover-post__body">
        <span class="discover-post__meta">
          <span class="discover-post__author">
            <img
              v-if="src.account?.avatar"
              :src="src.account.avatar"
              alt=""
              class="discover-post__avatar"
              loading="lazy"
              decoding="async"
            />
            <strong>{{ author }}</strong>
          </span>
          <time v-if="when" :datetime="src.createdAt || undefined">{{ when }}</time>
        </span>
        <span class="discover-post__excerpt">{{ excerpt }}</span>
      </span>
    </NuxtLink>
  </article>
</template>

<style scoped lang="scss">
.discover-post {
  border: 1px solid var(--neo-border-color);
  border-radius: var(--neo-radius-md, 12px);
  background: var(--neo-bg-card);
  overflow: hidden;

  @include hover {
    border-color: color-mix(in srgb, var(--neo-accent) 55%, var(--neo-border-color));
  }
}

.discover-post__link {
  display: flex;
  gap: 0.65rem;
  padding: 0.65rem 0.75rem;
  color: inherit;
  text-decoration: none;
  min-width: 0;
}

.discover-post__thumb {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: 8px;
  object-fit: cover;
  background: var(--neo-bg-tertiary);
}

.discover-post__body {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
  flex: 1;
}

.discover-post__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.5rem;
  font-size: 0.75rem;
  color: var(--neo-text-muted);

  time {
    white-space: nowrap;
  }
}

.discover-post__author {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--neo-text-primary);
  text-decoration: none;
  font-weight: 600;

  @include hover {
    text-decoration: underline;
  }
}

.discover-post__avatar {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  object-fit: cover;
}

.discover-post__excerpt {
  font-size: 0.875rem;
  line-height: 1.4;
  color: var(--neo-text-secondary);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
</style>