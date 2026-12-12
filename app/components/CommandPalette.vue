<script setup lang="ts">
/**
 * Global Cmd/Ctrl+K Command Palette — instant search & jump across routes,
 * settings panels, compose, appearance, and keyboard shortcuts.
 */
import { SETTINGS_CATEGORIES } from '~/data/settingsMetadata'
import { useSettingsStore } from '~/stores/settings'
import { useThemeStore } from '~/stores/theme'
import { useBoardNav, useKeyboardShortcutsHelp, useRequestFeedRefresh } from '~/composables/useBoardNav'
import { useInstancesStore } from '~/stores/instances'
import { toggleEdward } from '~/utils/edwardShell'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const router = useRouter()
const route = useRoute()
const settingsStore = useSettingsStore()
const themeStore = useThemeStore()
const instancesStore = useInstancesStore()
const { openCompose } = useBoardNav()
const { requestFeedRefresh } = useRequestFeedRefresh()
const { showKeyboardShortcuts } = useKeyboardShortcutsHelp()

const query = ref('')
const activeIdx = ref(0)
const panelEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const listId = 'cmdk-list'

const activeOptionId = computed(() => {
  const item = filtered.value[activeIdx.value]
  return item ? `cmdk-option-${item.id}` : undefined
})

useFocusTrap(panelEl, toRef(props, 'open'), { onEscape: () => emit('close') })

interface CommandItem {
  id: string
  label: string
  group: string
  shortcut?: string
  keywords?: string
  run: () => void
}

const commands = computed<CommandItem[]>(() => {
  let base: CommandItem[] = [
    {
      id: 'compose',
      label: 'New post / thread',
      group: 'Actions',
      shortcut: '⌘N',
      keywords: 'write toot compose thread',
      run: () => openCompose(),
    },
    {
      id: 'refresh-feed',
      label: 'Refresh feed',
      group: 'Actions',
      keywords: 'reload timeline pull refresh',
      run: () => {
        if (route.path !== '/') void router.push('/')
        requestFeedRefresh()
      },
    },
    {
      id: 'home',
      label: 'Go to Home Board',
      group: 'Navigation',
      shortcut: '⌘1',
      run: () => void router.push('/'),
    },
    {
      id: 'notifications',
      label: 'Go to Notifications',
      group: 'Navigation',
      shortcut: '⌘2',
      run: () => void router.push('/notifications'),
    },
    {
      id: 'messages',
      label: 'Go to Direct Messages',
      group: 'Navigation',
      shortcut: '⌘3',
      run: () => void router.push('/messages'),
    },
    {
      id: 'explore',
      label: 'Go to Explore & Search',
      group: 'Navigation',
      shortcut: '⌘4',
      run: () => void router.push('/explore'),
    },
    {
      id: 'groups',
      label: 'Go to Communities & Groups',
      group: 'Navigation',
      shortcut: '⌘5',
      run: () => void router.push('/groups'),
    },
    {
      id: 'profile',
      label: 'Go to your profile',
      group: 'Navigation',
      keywords: 'me account',
      run: () => {
        const acct = instancesStore.currentUser?.acct
        if (!acct) {
          void router.push('/login')
          return
        }
        void router.push({ path: '/profile', query: { user: acct } })
      },
    },
    {
      id: 'sign-in',
      label: 'Sign in',
      group: 'Navigation',
      keywords: 'login log in account',
      run: () => void router.push('/login'),
    },
    {
      id: 'shortcuts',
      label: 'Keyboard shortcuts',
      group: 'Help',
      keywords: 'keyboard shortcuts cheat sheet hotkeys',
      run: () => showKeyboardShortcuts(),
    },
    {
      id: 'theme-toggle',
      label: 'Toggle Dark / Light Theme',
      group: 'Appearance',
      keywords: 'dark mode light mode theme',
      run: () => themeStore.toggleMode(),
    },
    {
      id: 'edward',
      label: 'Toggle Edward 3D Stream',
      group: 'Actions',
      keywords: '3d bubbles webgl ambient',
      run: () => toggleEdward(),
    },
  ]

  for (const cat of SETTINGS_CATEGORIES) {
    base.push({
      id: `settings:${cat.id}`,
      label: `Settings · ${cat.label}`,
      group: 'Settings',
      keywords: `preferences ${cat.description}`,
      run: () => settingsStore.open(cat.id),
    })
  }

  if (instancesStore.isAuthenticated) {
    base = base.filter((c) => c.id !== 'sign-in')
  }

  return base
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return commands.value
  return commands.value.filter((c) => {
    const hay = `${c.label} ${c.group} ${c.keywords || ''}`.toLowerCase()
    return q.split(/\s+/).every((part) => hay.includes(part))
  })
})

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return
    query.value = ''
    activeIdx.value = 0
    await nextTick()
    inputEl.value?.focus()
  },
)

watch(filtered, () => {
  activeIdx.value = 0
})

function execute(item: CommandItem | undefined) {
  if (!item) return
  emit('close')
  item.run()
}

function onInputKeydown(e: KeyboardEvent) {
  const list = filtered.value
  if (!list.length) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIdx.value = (activeIdx.value + 1) % list.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIdx.value = (activeIdx.value - 1 + list.length) % list.length
  } else if (e.key === 'Enter') {
    e.preventDefault()
    execute(list[activeIdx.value])
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="open"
        class="cmdk-backdrop"
        role="presentation"
        @click.self="emit('close')"
      >
        <div
          ref="panelEl"
          class="cmdk-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          tabindex="-1"
        >
          <div class="cmdk-search">
            <NeoIcon name="search" :size="16" :stroke="1.75" aria-hidden="true" />
            <input
              ref="inputEl"
              v-model="query"
              type="search"
              class="cmdk-input"
              placeholder="Jump to page, setting, or action…"
              aria-label="Search commands"
              role="combobox"
              aria-autocomplete="list"
              :aria-controls="listId"
              :aria-expanded="filtered.length > 0"
              :aria-activedescendant="activeOptionId"
              @keydown="onInputKeydown"
            >
            <kbd class="cmdk-kbd">Esc</kbd>
          </div>

          <ul v-if="filtered.length" :id="listId" class="cmdk-list" role="listbox" aria-label="Commands">
            <li
              v-for="(item, idx) in filtered"
              :id="`cmdk-option-${item.id}`"
              :key="item.id"
              role="option"
              :aria-selected="idx === activeIdx"
              :tabindex="idx === activeIdx ? 0 : -1"
              class="cmdk-item"
              :class="{ 'cmdk-item--active': idx === activeIdx }"
              @mouseenter="activeIdx = idx"
              @click="execute(item)"
            >
              <span class="cmdk-item__group">{{ item.group }}</span>
              <span class="cmdk-item__label">{{ item.label }}</span>
              <kbd v-if="item.shortcut" class="cmdk-kbd">{{ item.shortcut }}</kbd>
            </li>
          </ul>
          <p v-else class="cmdk-empty">No matching commands.</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.cmdk-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--neo-z-modal, 1200);
  background: var(--neo-scrim);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(14vh, 110px) 1rem 1rem;
}

.cmdk-panel {
  width: min(540px, 100%);
  max-height: min(68dvh, 480px);
  display: flex;
  flex-direction: column;
  background: var(--neo-bg-card, var(--neo-bg-primary));
  border: 1px solid var(--neo-border-color);
  border-radius: var(--neo-radius-md, 12px);
  box-shadow: var(--neo-shadow-lg, 0 20px 50px rgba(0, 0, 0, 0.35));
  overflow: hidden;
}

.cmdk-search {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.75rem 0.9rem;
  border-bottom: 1px solid var(--neo-border-color);
  color: var(--neo-text-muted);
}

.cmdk-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--neo-text-primary);
  font: inherit;
  font-size: 0.9375rem;

  &:focus:not(:focus-visible) {
    outline: none;
  }

  &:focus-visible {
    outline: 2px solid var(--neo-focus, var(--neo-accent));
    outline-offset: 2px;
    border-radius: 4px;
  }
}

.cmdk-list {
  list-style: none;
  margin: 0;
  padding: 0.35rem;
  overflow-y: auto;
}

.cmdk-item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.7rem;
  border-radius: var(--neo-radius-sm, 6px);
  cursor: pointer;
  font-size: 0.875rem;
  color: var(--neo-text-primary);

  &--active {
    background: var(--neo-accent-soft);
    color: var(--neo-text-primary);
  }
}

.cmdk-item__group {
  font-size: 0.6875rem;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--neo-text-muted);
  min-width: 5.5rem;
}

.cmdk-item__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmdk-kbd {
  font-family: var(--neo-font-family-mono, monospace);
  font-size: 0.6875rem;
  padding: 0.12rem 0.38rem;
  border-radius: 4px;
  border: 1px solid var(--neo-border-color);
  background: var(--neo-bg-secondary);
  color: var(--neo-text-muted);
}

.cmdk-empty {
  padding: 1.5rem 1rem;
  text-align: center;
  color: var(--neo-text-muted);
  font-size: 0.875rem;
}
</style>
