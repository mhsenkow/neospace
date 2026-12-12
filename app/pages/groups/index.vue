<script setup lang="ts">
/**
 * Groups Page — Threads-style discovery hub.
 * Horizontal “your groups” + “suggested” rails, then browse by category.
 */

import { useGroupsStore, GROUP_CATEGORIES } from '~/stores/groups'
import { useInstancesStore } from '~/stores/instances'
import { categoryTint } from '~/utils/groupCategory'
import { useHorizontalRail } from '~/composables/useHorizontalRail'
import { useGroupSearch } from '~/composables/useGroupSearch'
import { useIncrementalReveal } from '~/composables/useIncrementalReveal'

const groupsStore = useGroupsStore()
const instancesStore = useInstancesStore()
const router = useRouter()
const route = useRoute()

function categoryFromQuery(raw: unknown): string {
  const id = typeof raw === 'string' ? raw : 'all'
  return GROUP_CATEGORIES.some((c) => c.id === id) ? id : 'all'
}

const selectedCategory = ref(categoryFromQuery(route.query.cat))

watch(
  () => route.query.cat,
  (cat) => {
    selectedCategory.value = categoryFromQuery(cat)
  },
)

watch(selectedCategory, (cat) => {
  const query = { ...route.query }
  if (cat === 'all') delete query.cat
  else query.cat = cat
  router.replace({ query })
})
const searchQuery = ref('')

/** Results filter live — on touch, Enter just puts the keyboard away */
const dismissKeyboardOnTouch = (e: KeyboardEvent) => {
  if (window.matchMedia('(pointer: fine)').matches) return
  ;(e.target as HTMLInputElement | null)?.blur()
}
// Debounced + race-guarded; pending timer cleared on unmount
const {
  results: searchResults,
  isSearching,
  searchError,
  retry: retrySearch,
} = useGroupSearch(searchQuery, { delayMs: 300 })

onMounted(async () => {
  await groupsStore.initializeGroups()
})

const filteredGroups = computed(() => groupsStore.getByCategory(selectedCategory.value))

const { visibleItems: browseGroupsShown } = useIncrementalReveal(filteredGroups, {
  initial: 24,
  batch: 24,
})
const joinedGroups = computed(() => groupsStore.joinedGroups)
const recommendedGroups = computed(() => groupsStore.suggestedFeaturedGroups)
const trendingGroups = computed(() => groupsStore.trendingGroups.slice(0, 10))

/** The host the trends were actually fetched from (guests get a public fallback server, not "your server") */
const trendingServerLabel = computed(() => {
  if (groupsStore.trendingHost) return groupsStore.trendingHost
  const url = instancesStore.activeAccount?.url || instancesStore.instances[0]?.url || ''
  if (!url) return 'your server'
  try {
    return new URL(url).hostname
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/\/+$/, '') || 'your server'
  }
})

const viewGroup = (tag: string) => {
  router.push(`/groups/${encodeURIComponent(tag)}`)
}

const hasSearch = computed(() => searchQuery.value.trim().length > 0)

/** One persistent polite region — inserted-with-content regions often go unannounced */
const searchStatus = computed(() => {
  if (!hasSearch.value) return ''
  if (isSearching.value) return 'Searching groups…'
  if (searchError.value) return searchError.value
  const n = searchResults.value.length
  if (!n) return `No groups match “${searchQuery.value.trim()}”`
  return `${n} ${n === 1 ? 'group' : 'groups'} found`
})

const suggestedRailRef = ref<HTMLElement | null>(null)
const trendingRailRef = ref<HTMLElement | null>(null)
const suggestedRail = useHorizontalRail(suggestedRailRef)
const trendingRail = useHorizontalRail(trendingRailRef)
const joinedRailRef = ref<HTMLElement | null>(null)
const joinedRail = useHorizontalRail(joinedRailRef)

const retryGroups = () => void groupsStore.initializeGroups(true)

useHead({
  title: 'Groups | LoomSpace',
  meta: [
    { name: 'description', content: 'Join communities and discover groups on LoomSpace.' },
  ],
})
</script>

<template>
  <div class="groups-page">
    <header class="groups-hero">
      <div class="hero-content">
        <h1>Groups</h1>
        <p class="groups-lede">
          Groups are hashtags. Join one to see its posts in Home. Post with #tag to take part.
        </p>
      </div>
    </header>

    <div v-if="!instancesStore.isAuthenticated" class="login-notice login-notice--top">
      <div class="notice-content">
        <span class="notice-icon"><NeoIcon name="lock" :size="22" :stroke="1.75" /></span>
        <div>
          <h2>Sign in to join groups</h2>
          <p>
            Browse freely — sign in to join and see group posts in your home feed.
          </p>
        </div>
        <NuxtLink to="/login" class="notice-btn">Sign in</NuxtLink>
      </div>
    </div>

    <div class="groups-main">
      <!-- Search -->
      <div class="groups-search neo-sticky-bar">
        <div class="search-input-wrapper">
          <span class="search-icon" aria-hidden="true">
            <NeoIcon name="search" :size="18" :stroke="1.75" />
          </span>
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Search any hashtag — baking, horror, vinyl…"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            class="search-input"
            aria-label="Search groups"
            enterkeyhint="search"
            @keydown.enter="dismissKeyboardOnTouch"
          />
          <span v-if="isSearching" class="search-loading" aria-hidden="true">Searching…</span>
        </div>
        <p class="sr-only" role="status" aria-live="polite">{{ searchStatus }}</p>
      </div>

      <!-- Search Results -->
      <section v-if="hasSearch && isSearching && searchResults.length === 0" class="groups-section">
        <div class="loading-state" aria-busy="true">
          <FunLoader fill label="Searching groups" />
        </div>
      </section>

      <section v-else-if="hasSearch && !isSearching && searchError" class="groups-section">
        <div class="empty-state" role="alert">
          <span class="empty-emoji" aria-hidden="true">📡</span>
          <p class="empty-state__text">{{ searchError }}</p>
          <button type="button" class="neo-btn neo-btn--ghost" @click="retrySearch">Retry</button>
        </div>
      </section>

      <section v-else-if="hasSearch && !isSearching && searchResults.length === 0" class="groups-section">
        <div class="empty-state">
          <span class="empty-emoji" aria-hidden="true">🔍</span>
          <p class="empty-state__text">No groups match “{{ searchQuery.trim() }}”.</p>
        </div>
      </section>

      <section v-else-if="searchResults.length > 0" class="groups-section">
        <h2 class="section-title">Search results</h2>
        <div
          class="groups-grid"
          :class="{ 'groups-grid--busy': isSearching }"
          :aria-busy="isSearching || undefined"
        >
          <GroupCard
            v-for="group in searchResults"
            :key="group.tag"
            :group="group"
          />
        </div>
      </section>

      <template v-if="!hasSearch">
        <div
          v-if="instancesStore.isAuthenticated && groupsStore.followedTagsError"
          class="groups-error"
          role="alert"
        >
          <span>Couldn’t load your groups.</span>
          <button type="button" class="neo-btn neo-btn--ghost" @click="retryGroups">Retry</button>
        </div>

        <!-- Your groups — quick jump (Threads hub style) -->
        <section
          v-if="instancesStore.isAuthenticated && !joinedGroups.length && !groupsStore.isLoading"
          class="groups-rail-section groups-joined-empty"
        >
          <h2 class="section-title">Your groups</h2>
          <p class="groups-joined-empty__text">
            Hashtag groups show up in Home. Search a tag to join, or start posting with <strong>#yourtag</strong>.
          </p>
          <div class="groups-joined-empty__actions">
            <button type="button" class="neo-btn neo-btn--primary neo-btn--sm" @click="searchQuery = 'introduction'">
              Try #introduction
            </button>
            <button type="button" class="neo-btn neo-btn--ghost neo-btn--sm" @click="viewGroup('loomspace')">
              Browse #loomspace
            </button>
          </div>
        </section>

        <section
          v-if="instancesStore.isAuthenticated && joinedGroups.length > 0"
          class="groups-rail-section"
        >
          <div class="section-heading">
            <h2 class="section-title">Your groups</h2>
            <span class="section-count">{{ joinedGroups.length }}</span>
          </div>
          <div class="groups-rail-wrap">
            <button
              v-if="joinedRail.canScrollBack.value"
              type="button"
              class="groups-rail-nav groups-rail-nav--prev"
              aria-label="Scroll your groups left"
              @click="joinedRail.scrollBy(-240)"
            >
              <NeoIcon name="chevron-left" :size="18" :stroke="2" />
            </button>
            <div
              ref="joinedRailRef"
              class="groups-jump"
              role="list"
              tabindex="0"
              aria-label="Your groups"
            >
              <div
                v-for="group in joinedGroups"
                :key="group.tag"
                class="jump-chip-item"
                role="listitem"
              >
                <NuxtLink
                  :to="`/groups/${encodeURIComponent(group.tag)}`"
                  class="jump-chip"
                  :title="`Open ${group.name}`"
                >
                  <span
                    class="jump-chip__icon"
                    :style="{ backgroundColor: categoryTint(group.category) }"
                    aria-hidden="true"
                  >
                    {{ group.icon }}
                  </span>
                  <span class="jump-chip__name">{{ group.name }}</span>
                </NuxtLink>
              </div>
            </div>
            <button
              v-if="joinedRail.canScrollForward.value"
              type="button"
              class="groups-rail-nav groups-rail-nav--next"
              aria-label="Scroll your groups right"
              @click="joinedRail.scrollBy(240)"
            >
              <NeoIcon name="chevron-right" :size="18" :stroke="2" />
            </button>
          </div>
        </section>

        <!-- Suggested for you -->
        <section
          v-if="recommendedGroups.length > 0"
          class="groups-rail-section"
        >
          <div class="section-heading">
            <h2 class="section-title">Suggested</h2>
          </div>
          <div class="groups-rail-wrap">
            <button
              v-if="suggestedRail.canScrollBack.value"
              type="button"
              class="groups-rail-nav groups-rail-nav--prev"
              aria-label="Scroll suggested groups left"
              @click="suggestedRail.scrollBy(-240)"
            >
              <NeoIcon name="chevron-left" :size="18" :stroke="2" />
            </button>
            <div
              ref="suggestedRailRef"
              class="groups-rail"
              role="list"
              tabindex="0"
              aria-label="Suggested groups"
            >
              <GroupCard
                v-for="group in recommendedGroups"
                :key="group.tag"
                :group="group"
                tile
                role="listitem"
              />
            </div>
            <button
              v-if="suggestedRail.canScrollForward.value"
              type="button"
              class="groups-rail-nav groups-rail-nav--next"
              aria-label="Scroll suggested groups right"
              @click="suggestedRail.scrollBy(240)"
            >
              <NeoIcon name="chevron-right" :size="18" :stroke="2" />
            </button>
          </div>
        </section>

        <!-- Trending on your server -->
        <section
          v-if="trendingGroups.length > 0"
          class="groups-rail-section"
        >
          <div class="section-heading">
            <h2 class="section-title">Trending on {{ trendingServerLabel }}</h2>
          </div>
          <div class="groups-rail-wrap">
            <button
              v-if="trendingRail.canScrollBack.value"
              type="button"
              class="groups-rail-nav groups-rail-nav--prev"
              aria-label="Scroll trending groups left"
              @click="trendingRail.scrollBy(-240)"
            >
              <NeoIcon name="chevron-left" :size="18" :stroke="2" />
            </button>
            <div ref="trendingRailRef" class="groups-rail" role="list">
              <GroupCard
                v-for="group in trendingGroups"
                :key="`trend-${group.tag}`"
                :group="group"
                tile
                role="listitem"
              />
            </div>
            <button
              v-if="trendingRail.canScrollForward.value"
              type="button"
              class="groups-rail-nav groups-rail-nav--next"
              aria-label="Scroll trending groups right"
              @click="trendingRail.scrollBy(240)"
            >
              <NeoIcon name="chevron-right" :size="18" :stroke="2" />
            </button>
          </div>
        </section>

        <section
          v-else-if="instancesStore.hasAuthenticatedInstance && !groupsStore.isLoading"
          class="groups-rail-section groups-trending-empty"
        >
          <p class="groups-trending-empty__text">
            {{ trendingServerLabel }} doesn't share trending tags. Search any hashtag above.
          </p>
        </section>

        <!-- Browse all -->
        <section class="groups-section">
          <div class="section-heading">
            <h2 class="section-title">Browse</h2>
          </div>

          <div class="category-nav" role="group" aria-label="Filter by category">
            <button
              v-for="cat in GROUP_CATEGORIES"
              :key="cat.id"
              type="button"
              :class="['category-btn', { active: selectedCategory === cat.id }]"
              :aria-pressed="selectedCategory === cat.id"
              @click="selectedCategory = cat.id"
            >
              <span class="cat-emoji" aria-hidden="true">{{ cat.emoji }}</span>
              <span class="cat-label">{{ cat.label }}</span>
            </button>
          </div>

          <!-- Featured groups are seeded up front: only block the grid when there is nothing to show -->
          <div v-if="groupsStore.isLoading && filteredGroups.length === 0" class="loading-state" aria-busy="true">
            <FunLoader fill label="Loading groups" />
          </div>

          <div v-else-if="filteredGroups.length === 0" class="empty-state">
            <span class="empty-emoji" aria-hidden="true">😕</span>
            <p class="empty-state__text">
              {{
                selectedCategory === 'all'
                  ? 'No groups here yet — search any hashtag above to find or create one.'
                  : 'No groups found in this category — try another or search a hashtag.'
              }}
            </p>
            <div class="empty-state__actions">
              <button type="button" class="neo-btn neo-btn--primary neo-btn--sm" @click="searchQuery = 'fediverse'">
                Search #fediverse
              </button>
              <button type="button" class="neo-btn neo-btn--ghost neo-btn--sm" @click="searchQuery = 'introduction'">
                Search #introduction
              </button>
            </div>
          </div>

          <p v-if="groupsStore.isLoading && filteredGroups.length > 0" class="groups-refreshing" role="status">
            Updating groups…
          </p>

          <TransitionGroup
            v-if="filteredGroups.length > 0"
            name="card"
            tag="div"
            class="groups-grid"
          >
            <GroupCard
              v-for="group in browseGroupsShown"
              :key="group.tag"
              :group="group"
            />
          </TransitionGroup>
        </section>
      </template>

    </div>
  </div>
</template>

<style lang="scss" scoped>
.groups-page {
  width: 100%;
  max-width: min(100%, 1100px);
  margin: 0 auto;
  padding: 0 0.75rem 4rem;
  box-sizing: border-box;

  @media (min-width: 480px) {
    padding: 0 1.25rem 5rem;
  }

  @media (min-width: 1024px) {
    padding: 0 1.5rem 4rem;
  }
}

.groups-hero {
  padding: 1rem 0 0.75rem;
  margin-bottom: 0.35rem;
}

.hero-content {
  max-width: 36rem;
}

.groups-hero h1 {
  font-size: 1.5rem;
  font-weight: 650;
  color: var(--neo-text-primary);
  margin: 0;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

.groups-lede {
  margin: 0.35rem 0 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--neo-text-secondary);
}

.groups-error,
.groups-refreshing {
  margin: 0 0 1rem;
  font-size: 0.8125rem;
  color: var(--neo-text-secondary);
}

.groups-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.6rem 0.85rem;
  background: var(--neo-bg-secondary);
  border: 1px solid var(--neo-border-color);
  border-radius: 12px;
}

.groups-main {
  min-width: 0;
  width: 100%;
  padding-top: 1.15rem;
}

.groups-search {
  margin: 0 0 1.35rem;
  padding: 0.15rem 0 0.65rem;
  background: var(--neo-bg-primary);
}

.search-input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  max-width: 36rem;
}

.search-icon {
  position: absolute;
  left: 0.9rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--neo-text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  min-height: 44px;
  padding: 0.75rem 2.5rem 0.75rem 2.5rem;
  font-size: 1rem;
  background: var(--neo-bg-secondary);
  border: 1px solid var(--neo-border-color);
  border-radius: 999px;
  color: var(--neo-text-primary);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:focus {
    outline: none;
    border-color: var(--neo-accent);
    box-shadow: 0 0 0 3px var(--neo-accent-soft);
  }

  &::placeholder {
    color: var(--neo-text-muted);
  }
}

.search-input-wrapper:has(.search-loading) .search-input {
  padding-right: 6.5rem;
}

.search-loading {
  position: absolute;
  right: 1rem;
  font-size: 0.75rem;
  color: var(--neo-text-muted);
  animation: pulse 1s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.section-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.65rem;
  margin-bottom: 0.85rem;
}

.section-title {
  margin: 0;
  min-width: 0;
  font-size: 1.0625rem;
  font-weight: 700;
  color: var(--neo-text-primary);
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.section-count {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--neo-text-muted);
  background: var(--neo-bg-tertiary);
  border-radius: 999px;
  padding: 0.1rem 0.45rem;
}

.groups-rail-section {
  margin-bottom: 1.75rem;
}

.groups-trending-empty__text {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--neo-text-secondary);
  line-height: 1.45;
}

.groups-rail-wrap {
  position: relative;
}

.groups-rail-nav {
  position: absolute;
  top: 50%;
  z-index: 2;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: 1px solid var(--neo-border-color);
  border-radius: 50%;
  background: var(--neo-bg-primary);
  color: var(--neo-text-primary);
  cursor: pointer;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--neo-text-primary) 12%, transparent);

  /* Phones swipe the rail — overlay arrows just cover tiles */
  @media (pointer: coarse) {
    display: none;
  }

  &:focus-visible {
    outline: 2px solid var(--neo-accent);
    outline-offset: 2px;
  }

  &--prev {
    left: 0.25rem;
  }

  &--next {
    right: 0.25rem;
  }
}

.groups-jump,
.groups-rail {
  display: flex;
  gap: 0.75rem;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  margin: 0 -0.75rem;
  padding: 0.15rem 0.75rem 0.35rem;
  // Snap to the page gutter, not the bleed edge
  scroll-padding-inline: 0.75rem;

  &::-webkit-scrollbar {
    display: none;
  }

  @media (min-width: 480px) {
    margin: 0 -1.25rem;
    padding-left: 1.25rem;
    padding-right: 1.25rem;
    scroll-padding-inline: 1.25rem;
  }

  @media (min-width: 1024px) {
    margin: 0;
    padding-left: 0;
    padding-right: 0;
    scroll-padding-inline: 0;
  }
}

.groups-rail {
  gap: 0.85rem;
  padding-bottom: 0.5rem;

  // Phones: ~2.3 tiles so the next one peeks in — a cue the rail swipes sideways
  @media (max-width: 599px) {
    > :deep(.group-card--tile) {
      flex-basis: 42%;
    }
  }
}

/* listitem wrapper — the button inside stays a plain button */
.jump-chip-item {
  display: flex;
  flex: 0 0 auto;
  scroll-snap-align: start;
}

.jump-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  width: 4.75rem;
  flex: 0 0 auto;
  padding: 0.25rem;
  border: none;
  background: transparent;
  cursor: pointer;
  color: inherit;
  text-decoration: none;
  scroll-snap-align: start;
  -webkit-tap-highlight-color: transparent;

  &:hover .jump-chip__icon,
  &:focus-visible .jump-chip__icon {
    transform: scale(1.05);
    border-color: var(--neo-accent);
  }
}

.jump-chip__icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  border: 2px solid var(--neo-border-color);
  background: var(--neo-bg-secondary);
  transition: transform 0.15s ease, border-color 0.15s ease;
}

.jump-chip__name {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--neo-text-primary);
  text-align: center;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.2;
}

.groups-section {
  margin-bottom: 1.5rem;
}

.category-nav {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.5rem;
  margin: 0 -0.75rem 1.15rem;
  padding: 0 0.75rem 0.35rem;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  overscroll-behavior-x: contain;

  &::-webkit-scrollbar {
    display: none;
  }

  @media (min-width: 720px) {
    flex-wrap: wrap;
    overflow-x: visible;
    margin: 0 0 1.25rem;
    padding: 0;
  }
}

.category-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 44px;
  padding: 0.375rem 0.875rem;
  background: var(--neo-bg-secondary);
  border: 1px solid var(--neo-border-color);
  border-radius: 999px;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  font-size: 0.8125rem;
  flex: 0 0 auto;
  white-space: nowrap;

  .cat-emoji {
    font-size: 0.875rem;
    line-height: 1;
  }

  .cat-label {
    color: var(--neo-text-primary);
    font-weight: 500;
  }

  @media (hover: hover) {
    &:hover {
      border-color: var(--neo-accent);
    }
  }

  &.active {
    background: var(--neo-accent);
    border-color: var(--neo-accent);

    .cat-label {
      color: var(--neo-text-inverse);
    }
  }
}

.groups-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
  transition: opacity 0.15s ease;

  &--busy {
    opacity: 0.55;
    pointer-events: none;
  }

  @media (min-width: 560px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }

  @media (min-width: 960px) {
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  }
}

.card-enter-active,
.card-leave-active {
  transition: all 0.3s ease;
}

.card-enter-from {
  opacity: 0;
  transform: scale(0.95) translateY(10px);
}

.card-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.card-move {
  transition: transform 0.3s ease;
}

.loading-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
  text-align: center;
  min-height: min(55dvh, 28rem);
  padding: 1.25rem;
  box-sizing: border-box;
  color: var(--neo-text-muted);
}

.empty-state {
  align-items: center;
  padding: 2.5rem 1.5rem;
}

.empty-state__text {
  max-width: 100%;
  overflow-wrap: anywhere;
}

.empty-state__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: center;
  margin-top: 0.75rem;
}

.groups-joined-empty {
  margin-bottom: 1.25rem;
  padding: 0.5rem 0 1rem;

  &__text {
    margin: 0.35rem 0 0.75rem;
    max-width: 28rem;
    font-size: 0.875rem;
    line-height: 1.45;
    color: var(--neo-text-muted);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
}

.empty-emoji {
  font-size: 2.5rem;
  display: block;
  margin-bottom: 0.75rem;
}

.login-notice {
  margin-top: 1.5rem;

  &--top {
    margin-top: 0;
    margin-bottom: 1rem;
  }
  padding: 1rem;
  background: var(--neo-bg-secondary);
  border: 1px solid var(--neo-border-color);
  border-radius: 12px;
}

.notice-content {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  flex-wrap: wrap;

  @media (min-width: 720px) {
    align-items: center;
    flex-wrap: nowrap;
  }
}

.notice-icon {
  font-size: 1.5rem;
  flex-shrink: 0;
}

.notice-content h2 {
  margin: 0 0 0.125rem;
  font-size: 0.9375rem;
  color: var(--neo-text-primary);
}

.notice-content p {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--neo-text-secondary);
  line-height: 1.5;
}

.notice-btn {
  flex-shrink: 0;
  width: 100%;
  padding: 0.55rem 1.25rem;
  background: var(--neo-accent);
  color: var(--neo-text-inverse);
  text-decoration: none;
  border-radius: 999px;
  font-weight: 600;
  font-size: 0.875rem;
  text-align: center;

  @media (min-width: 720px) {
    width: auto;
  }

  @media (hover: hover) {
    &:hover {
      filter: brightness(1.08);
    }
  }
}
</style>
