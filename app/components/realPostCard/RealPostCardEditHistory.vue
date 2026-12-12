<script setup lang="ts">
import type { StatusEditRevision } from '~/utils/statusHistory'

defineProps<{
  open: boolean
  loading: boolean
  error: string | null
  revisions: StatusEditRevision[]
}>()

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div
    v-if="open"
    class="status-edit-history"
    role="region"
    aria-label="Edit history"
    @click.stop
  >
    <div class="status-edit-history__head">
      <strong>Edit history</strong>
      <button type="button" class="status-edit-history__close" @click="emit('close')">
        Close
      </button>
    </div>
    <p v-if="loading" class="status-edit-history__meta">Loading revisions…</p>
    <p v-else-if="error" class="status-edit-history__meta">{{ error }}</p>
    <ol v-else class="status-edit-history__list">
      <li
        v-for="(rev, idx) in revisions"
        :key="`${rev.createdAt}-${idx}`"
        class="status-edit-history__item"
      >
        <span class="status-edit-history__meta">
          {{ idx === 0 ? 'Original' : `Edit ${idx}` }} · <NeoTimeAgo :date="rev.createdAt" />
        </span>
        <p v-if="rev.spoilerText" class="status-edit-history__cw">CW: {{ rev.spoilerText }}</p>
        <p class="status-edit-history__text">{{ rev.plainText }}</p>
      </li>
    </ol>
  </div>
</template>

<style lang="scss" scoped>
.status-edit-history {
  margin-top: var(--neo-space-3, 0.75rem);
  padding: var(--neo-space-3, 0.75rem);
  border: 1px solid var(--neo-border-subtle, rgba(0, 0, 0, 0.08));
  border-radius: var(--neo-radius-md, 8px);
  background: var(--neo-bg-secondary, #f7f7f5);
}
.status-edit-history__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.status-edit-history__close {
  font: inherit;
  color: var(--neo-text-link, #a84c1e);
  background: none;
  border: none;
  cursor: pointer;
}
.status-edit-history__meta {
  font-size: 0.8125rem;
  color: var(--neo-text-muted, #666);
}
.status-edit-history__list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.status-edit-history__item + .status-edit-history__item {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--neo-border-subtle, rgba(0, 0, 0, 0.06));
}
.status-edit-history__text {
  margin: 0.35rem 0 0;
  white-space: pre-wrap;
}
.status-edit-history__cw {
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  font-weight: 600;
}
</style>