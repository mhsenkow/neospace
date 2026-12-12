<script setup lang="ts">
import type { mastodon } from 'masto'
import type { RouteLocationRaw } from 'vue-router'
import { formatAbsoluteTime } from '~/utils/relativeTime'

const props = defineProps<{
  account: mastodon.v1.Account
  safeDisplayName: string
  accountHandle: string
  cardLabelId: string
  createdAt: string
  editedAt?: string | null
  topicTag?: string | null
  threadTo?: RouteLocationRaw | null
  /** When false, link out to account.url instead of in-app profile */
  inAppProfile?: boolean
  /** Board column — hover card peeks in this column when set */
  columnId?: string
}>()

const emit = defineEmits<{
  profileClick: [acct: string, event: MouseEvent]
  editHistory: []
  topicClick: [tag: string]
}>()

const {
  scheduleOpen: scheduleProfileHover,
  scheduleClose: scheduleProfileHoverClose,
  onAuthorFocus,
  onAuthorBlur,
} = useProfileHoverCard()
</script>

<template>
  <header class="status-header">
    <button
      v-if="inAppProfile !== false"
      type="button"
      :id="cardLabelId"
      class="status-author"
      @pointerenter="scheduleProfileHover(account, $event.currentTarget as HTMLElement, 350, columnId)"
      @pointerleave="scheduleProfileHoverClose()"
      @focus="onAuthorFocus(account, $event.currentTarget as HTMLElement, columnId)"
      @blur="onAuthorBlur()"
      @click.stop="emit('profileClick', account.acct, $event)"
    >
      <span class="status-display-name" v-html="safeDisplayName" />
      <span class="status-handle">{{ accountHandle }}</span>
    </button>
    <a
      v-else
      :id="cardLabelId"
      :href="account.url"
      target="_blank"
      rel="noopener noreferrer"
      class="status-author"
    >
      <span class="status-display-name" v-html="safeDisplayName" />
      <span class="status-handle">{{ accountHandle }}</span>
    </a>
    <NuxtLink
      v-if="threadTo"
      :to="threadTo"
      class="status-time"
      @click.stop
    >
      <time
        :datetime="createdAt"
        :title="formatAbsoluteTime(createdAt)"
      >
        <NeoTimeAgo :date="createdAt" />
      </time>
    </NuxtLink>
    <time
      v-else
      class="status-time"
      :datetime="createdAt"
      :title="formatAbsoluteTime(createdAt)"
    >
      <NeoTimeAgo :date="createdAt" />
    </time>
    <button
      v-if="topicTag"
      type="button"
      class="status-topic-pill"
      :title="`Explore #${topicTag}`"
      @click.stop="emit('topicClick', topicTag)"
    >
      #{{ topicTag }}
    </button>
    <button
      v-if="editedAt"
      type="button"
      class="status-edited-pill"
      :title="`Edited ${formatAbsoluteTime(editedAt)} — view edit history`"
      aria-label="View edit history"
      @click.stop="emit('editHistory')"
    >
      Edited
    </button>
    <slot />
  </header>
</template>

<style lang="scss" scoped>
.status-header {
  // NeoTimeAgo goes compact when this row is narrow
  container-type: inline-size;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  max-width: 100%;
  overflow: visible;
}

.status-author {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  text-decoration: none;
  min-width: 0;
  flex: 1;
  overflow: hidden;
  min-height: 32px;
  padding: 0.15rem 0;
  border: none;
  background: transparent;
  cursor: pointer;
  font: inherit;
  color: inherit;
  text-align: left;
  -webkit-tap-highlight-color: transparent;

  @media (hover: hover) {
    &:hover .status-display-name {
      text-decoration: underline;
    }
  }
}

.status-display-name {
  font-weight: 600;
  font-size: 0.9375rem;
  color: var(--neo-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  // Don't shrink (fractional flex shrink ellipsized names that fit by <1px);
  // cap at the row instead so long names still truncate.
  flex: 0 0 auto;
  max-width: 100%;

  :deep(img.emoji) {
    height: 1em;
    width: auto;
    vertical-align: -0.15em;
    display: inline;
  }
}

.status-handle {
  // Handle yields all the squeeze to the display name
  flex: 0 1 auto;
  min-width: 0;
  font-size: 0.8125rem;
  font-weight: 400;
  color: var(--neo-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 12rem;

  // Quiet narrow-column header (Threads pattern): let display name + timestamp breathe
  @container (max-width: 280px) {
    display: none;
  }
}

.status-time {
  font-size: 0.8125rem;
  color: var(--neo-text-muted);
  white-space: nowrap;
  text-decoration: none;
  flex-shrink: 0;

  @media (hover: hover) {
    &:hover {
      text-decoration: underline;
    }
  }
}

.status-topic-pill {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--neo-text-secondary);
  background: var(--neo-bg-tertiary);
  border: none;
  border-radius: 999px;
  padding: 0.08rem 0.45rem;
  cursor: pointer;
  flex-shrink: 0;
  max-width: 7.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  @media (hover: hover) {
    &:hover {
      color: var(--neo-accent);
      background: var(--neo-accent-soft);
    }
  }
}

.status-edited-pill {
  font-size: 0.72rem;
  color: var(--neo-text-muted);
  background: transparent;
  border: 1px solid var(--neo-border-color);
  border-radius: 999px;
  padding: 0.05rem 0.4rem;
  cursor: pointer;
  flex-shrink: 0;
  line-height: 1.3;

  @media (hover: hover) {
    &:hover {
      color: var(--neo-text-primary);
      border-color: var(--neo-text-muted);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--neo-accent);
    outline-offset: 1px;
  }
}
</style>
