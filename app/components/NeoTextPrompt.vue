<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useOverlayStore } from '~/stores/overlay'

const overlay = useOverlayStore()
const dialogRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const value = ref('')

const isOpen = computed(() => overlay.textPrompt.open)

watch(
  () => overlay.textPrompt.open,
  (open) => {
    if (open) value.value = overlay.textPrompt.defaultValue
  },
)

watch(isOpen, async (open) => {
  if (!open) return
  await nextTick()
  inputRef.value?.focus()
  inputRef.value?.select()
})

useFocusTrap(dialogRef, isOpen, {
  onEscape: () => overlay.resolveTextPrompt(null),
  initialFocus: '.neo-text-prompt__input',
})

const submit = () => {
  overlay.resolveTextPrompt(value.value)
}

const onInputKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    submit()
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="overlay.textPrompt.open"
      class="neo-text-prompt-root"
      @click.self="overlay.resolveTextPrompt(null)"
    >
      <form
        ref="dialogRef"
        class="neo-text-prompt"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="'neo-text-prompt-title'"
        :aria-describedby="overlay.textPrompt.body ? 'neo-text-prompt-body' : undefined"
        @submit.prevent="submit"
      >
        <h2 id="neo-text-prompt-title" class="neo-text-prompt__title">
          {{ overlay.textPrompt.title }}
        </h2>
        <p v-if="overlay.textPrompt.body" id="neo-text-prompt-body" class="neo-text-prompt__body">
          {{ overlay.textPrompt.body }}
        </p>
        <label class="sr-only" for="neo-text-prompt-input">{{ overlay.textPrompt.title }}</label>
        <input
          id="neo-text-prompt-input"
          ref="inputRef"
          v-model="value"
          type="text"
          class="neo-text-prompt__input"
          :placeholder="overlay.textPrompt.placeholder"
          autocomplete="off"
          @keydown="onInputKeydown"
        />
        <div class="neo-text-prompt__actions">
          <button
            type="button"
            class="neo-btn neo-btn--secondary"
            @click="overlay.resolveTextPrompt(null)"
          >
            Cancel
          </button>
          <button type="submit" class="neo-btn neo-btn--primary">
            {{ overlay.textPrompt.confirmLabel }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.neo-text-prompt-root {
  position: fixed;
  inset: 0;
  z-index: var(--neo-z-dialog-top, 1065);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--neo-spacing-6, 1.25rem);
  background: color-mix(in srgb, var(--neo-bg-primary) 35%, rgba(0, 0, 0, 0.45));
}

.neo-text-prompt {
  width: min(22rem, 100%);
  padding: var(--neo-spacing-6, 1.25rem);
  background: var(--neo-bg-card, var(--neo-bg-primary));
  border: 1px solid var(--neo-border-color);
  border-radius: var(--neo-radius-md);
  box-shadow: var(--neo-chrome-card-shadow, 0 12px 40px rgba(0, 0, 0, 0.2));
}

.neo-text-prompt__title {
  margin: 0 0 var(--neo-spacing-3, 0.5rem);
  font-size: var(--neo-font-size-lg, 1.1rem);
  font-weight: var(--neo-font-weight-semibold, 600);
  color: var(--neo-text-primary);
}

.neo-text-prompt__body {
  margin: 0 0 var(--neo-spacing-4, 0.75rem);
  font-size: var(--neo-font-size-sm);
  color: var(--neo-text-secondary);
  line-height: var(--neo-leading-body, 1.45);
  white-space: pre-line;
}

.neo-text-prompt__input {
  display: block;
  width: 100%;
  box-sizing: border-box;
  margin: 0 0 var(--neo-spacing-6, 1.25rem);
  padding: 0.55rem 0.65rem;
  font: inherit;
  font-size: var(--neo-font-size-sm);
  color: var(--neo-text-primary);
  background: var(--neo-bg-primary);
  border: 1px solid var(--neo-border-color);
  border-radius: var(--neo-radius-sm, 6px);

  &:focus {
    outline: 2px solid var(--neo-accent);
    outline-offset: 1px;
  }
}

.neo-text-prompt__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--neo-spacing-3, 0.5rem);
}
</style>