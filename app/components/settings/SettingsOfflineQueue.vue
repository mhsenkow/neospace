<script setup lang="ts">
import { useOfflineQueue, type OfflineQueueItem } from '~/composables/useOfflineQueue'
import { useInstancesStore } from '~/stores/instances'
import { useToastStore } from '~/stores/toast'

const { items, flushing, flush, remove, clear } = useOfflineQueue()
const instances = useInstancesStore()
const toast = useToastStore()

const labelFor = (item: OfflineQueueItem) => {
  switch (item.kind) {
    case 'favourite':
      return 'Like'
    case 'unfavourite':
      return 'Unlike'
    case 'reblog':
      return 'Boost'
    case 'unreblog':
      return 'Undo boost'
    case 'bookmark':
      return 'Bookmark'
    case 'unbookmark':
      return 'Remove bookmark'
    case 'status':
      return item.inReplyToId ? 'Reply' : 'Post'
    default:
      return item.kind
  }
}

const handleLabel = (item: OfflineQueueItem) => {
  const inst = instances.instances.find((i) => i.id === item.instanceId)
  const user = inst?.user?.acct
  return user ? `@${user}` : item.instanceId.slice(0, 8)
}

const retryOne = async (item: OfflineQueueItem) => {
  await flush()
  if (items.value.some((i) => i.id === item.id)) {
    toast.show({
      message: 'Still queued — check your connection and try again',
      kind: 'error',
      duration: 3600,
    })
  } else {
    toast.show({ message: 'Sent from offline queue', duration: 2400 })
  }
}

const discardOne = (item: OfflineQueueItem) => {
  remove(item.id)
  toast.show({ message: 'Removed from offline queue', duration: 2200 })
}

const retryAll = () => void flush()
</script>

<template>
  <fieldset v-if="items.length" id="setting-offline-queue" class="settings-fieldset">
    <legend class="settings-subheading">Offline queue</legend>
    <p class="settings-hint">
      Actions saved while you were offline. LoomSpace retries when you’re back online.
      If you closed the installed app (PWA) before reconnecting, open LoomSpace once so
      the offline queue can flush — background sync nudges a send when the browser allows it.
    </p>
    <ul class="settings-offline-queue">
      <li v-for="item in items" :key="item.id" class="settings-offline-queue__row">
        <div class="settings-offline-queue__meta">
          <span class="settings-offline-queue__kind">{{ labelFor(item) }}</span>
          <span class="settings-offline-queue__acct">{{ handleLabel(item) }}</span>
          <span v-if="item.attempts && item.attempts >= 2" class="settings-offline-queue__warn">
            {{ item.attempts >= 3 ? 'Gave up after retries' : 'Retrying…' }}
          </span>
        </div>
        <div class="settings-offline-queue__actions">
          <button
            type="button"
            class="settings-btn settings-btn--small settings-btn--ghost"
            :disabled="flushing"
            @click="retryOne(item)"
          >
            Retry
          </button>
          <button
            type="button"
            class="settings-btn settings-btn--small settings-btn--danger"
            :disabled="flushing"
            @click="discardOne(item)"
          >
            Discard
          </button>
        </div>
      </li>
    </ul>
    <div class="settings-actions settings-actions--inline">
      <button
        type="button"
        class="settings-btn settings-btn--ghost"
        :disabled="flushing"
        @click="retryAll"
      >
        {{ flushing ? 'Retrying…' : 'Retry all' }}
      </button>
      <button
        type="button"
        class="settings-btn settings-btn--ghost"
        :disabled="flushing"
        @click="clear"
      >
        Clear queue
      </button>
    </div>
  </fieldset>
</template>

<style scoped lang="scss">
@use '~/assets/css/settingsPanel' as panel;

@include panel.shared;

.settings-offline-queue {
  list-style: none;
  margin: 0 0 0.75rem;
  padding: 0;
}

.settings-offline-queue__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0;
  border-top: 1px solid var(--neo-border-color);

  &:first-child {
    border-top: none;
  }
}

.settings-offline-queue__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.65rem;
  min-width: 0;
}

.settings-offline-queue__kind {
  font-weight: 600;
  font-size: 0.875rem;
}

.settings-offline-queue__acct {
  font-size: 0.8125rem;
  color: var(--neo-text-muted);
}

.settings-offline-queue__warn {
  font-size: 0.75rem;
  color: var(--neo-warning, var(--neo-text-muted));
}

.settings-offline-queue__actions {
  display: flex;
  gap: 0.35rem;
  flex-shrink: 0;
}
</style>