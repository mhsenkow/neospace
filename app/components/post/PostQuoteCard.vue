<script setup lang="ts">
import type { QuotePreview } from '~/utils/quotePost'

/** Incoming quote embed (or FEP-044f tombstone) shown under a post's text. */
defineProps<{
  quote: QuotePreview
}>()

const emit = defineEmits<{
  open: []
}>()
</script>

<template>
  <div
    v-if="quote.kind === 'tombstone'"
    class="status-quote-card status-quote-card--tombstone"
    role="note"
  >
    <NeoIcon name="lock" :size="14" :stroke="1.75" aria-hidden="true" />
    <span>{{ quote.label }}</span>
  </div>
  <button
    v-else
    type="button"
    class="status-quote-card"
    :aria-label="`Quoted post by @${quote.handle}`"
    @click.stop="emit('open')"
  >
    <img
      v-if="quote.avatar"
      :src="quote.avatar"
      alt=""
      class="status-quote-card__avatar"
      loading="lazy"
      decoding="async"
    />
    <span class="status-quote-card__body">
      <span class="status-quote-card__meta">
        <strong>{{ quote.name }}</strong>
        <span>@{{ quote.handle }}</span>
        <NeoTimeAgo v-if="quote.createdAt" :date="quote.createdAt" class="status-quote-card__time" />
      </span>
      <span v-if="quote.spoilerText" class="status-quote-card__cw">
        CW: {{ quote.spoilerText }}
      </span>
      <span v-else-if="quote.sensitive" class="status-quote-card__cw">
        Sensitive content — open to view
      </span>
      <span v-else class="status-quote-card__text">{{ quote.text }}</span>
    </span>
    <img
      v-if="quote.mediaThumb && !quote.spoilerText"
      :src="quote.mediaThumb"
      alt=""
      class="status-quote-card__thumb"
      loading="lazy"
      decoding="async"
    />
  </button>
</template>

<style lang="scss" scoped>
.status-quote-card {
  display: flex;
  gap: 0.55rem;
  width: 100%;
  margin-top: 0.45rem;
  padding: 0.65rem 0.7rem;
  border: 1px solid var(--neo-border-color);
  border-radius: 12px;
  background: var(--neo-bg-secondary);
  color: inherit;
  text-align: left;
  cursor: pointer;
  font: inherit;

  &--tombstone {
    align-items: center;
    cursor: default;
    color: var(--neo-text-muted);
    font-size: 0.8125rem;
  }

  @media (hover: hover) {
    &:not(&--tombstone):hover {
      background: var(--neo-bg-hover);
    }
  }

  &:focus-visible {
    background: var(--neo-bg-hover);
    outline: 2px solid var(--neo-accent);
    outline-offset: 2px;
  }

  &__avatar {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
  }

  &__body {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.3rem;
    font-size: 0.8125rem;
    color: var(--neo-text-muted);

    strong {
      color: var(--neo-text-primary);
      font-weight: 600;
    }
  }

  &__time {
    margin-left: auto;
    font-size: 0.75rem;
  }

  &__cw {
    font-size: 0.8125rem;
    color: var(--neo-text-muted);
    font-style: italic;
  }

  &__text {
    font-size: 0.875rem;
    line-height: 1.35;
    color: var(--neo-text-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  &__thumb {
    width: 48px;
    height: 48px;
    border-radius: 8px;
    object-fit: cover;
    flex-shrink: 0;
    align-self: center;
  }
}
</style>
