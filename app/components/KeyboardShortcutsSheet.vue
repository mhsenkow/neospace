<script setup lang="ts">
import { useKeyboardShortcutsHelp } from '~/composables/useBoardNav'

const { shortcutsOpen, hideKeyboardShortcuts } = useKeyboardShortcutsHelp()
const panelEl = ref<HTMLElement | null>(null)

useFocusTrap(panelEl, shortcutsOpen, { onEscape: hideKeyboardShortcuts })

const rows = [
  { keys: '⌘K / Ctrl+K', action: 'Command palette' },
  { keys: '⌘N / Ctrl+N', action: 'New post' },
  { keys: '⌘1–5', action: 'Home, Activity, Messages, Search, Groups' },
  { keys: '⌘, / Ctrl+,', action: 'Settings' },
  { keys: 'J / K', action: 'Next / previous post in feed' },
  { keys: 'L / B / R', action: 'Like / boost / reply' },
  { keys: '[ / ]', action: 'Previous / next board column (desktop)' },
  { keys: 'i', action: 'Toggle media info (lightbox)' },
  { keys: '+ / −', action: 'Zoom in / out (lightbox)' },
  { keys: '/', action: 'Focus search (Search page)' },
  { keys: 'Esc', action: 'Close dialogs' },
]
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="shortcutsOpen"
        class="kbd-backdrop"
        role="presentation"
        @click.self="hideKeyboardShortcuts"
      >
        <div
          ref="panelEl"
          class="kbd-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kbd-sheet-title"
          tabindex="-1"
        >
          <header class="kbd-sheet__head">
            <h2 id="kbd-sheet-title">Keyboard shortcuts</h2>
            <button type="button" class="kbd-sheet__close" aria-label="Close" @click="hideKeyboardShortcuts">
              Close
            </button>
          </header>
          <ul class="kbd-sheet__list">
            <li v-for="row in rows" :key="row.keys" class="kbd-sheet__row">
              <kbd>{{ row.keys }}</kbd>
              <span>{{ row.action }}</span>
            </li>
          </ul>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.kbd-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--neo-z-modal, 1200);
  background: var(--neo-scrim);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(12vh, 96px) 1rem 1rem;
}

.kbd-sheet {
  width: min(480px, 100%);
  max-height: min(70dvh, 520px);
  overflow: auto;
  background: var(--neo-bg-card, var(--neo-bg-primary));
  border: 1px solid var(--neo-border-color);
  border-radius: var(--neo-radius-md, 12px);
  box-shadow: var(--neo-shadow-lg);
}

.kbd-sheet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--neo-border-color);

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 650;
  }
}

.kbd-sheet__close {
  border: none;
  background: transparent;
  color: var(--neo-accent);
  font-weight: 600;
  cursor: pointer;
}

.kbd-sheet__list {
  list-style: none;
  margin: 0;
  padding: 0.5rem 0;
}

.kbd-sheet__row {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  padding: 0.45rem 1rem;
  font-size: 0.875rem;

  kbd {
    flex-shrink: 0;
    min-width: 7rem;
    font-family: var(--neo-font-family-mono, monospace);
    font-size: 0.75rem;
    padding: 0.15rem 0.4rem;
    border-radius: 4px;
    border: 1px solid var(--neo-border-color);
    background: var(--neo-bg-secondary);
  }
}
</style>