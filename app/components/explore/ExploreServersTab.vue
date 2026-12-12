<script setup lang="ts">
/**
 * Explore — servers tab empty state (code-split chunk).
 */
import type { CuratedInstance } from '~/composables/useCuratedInstances'

defineProps<{
  categories: { id: string; label: string }[]
  selectedCategory: string
  filteredInstances: CuratedInstance[]
  featuredServers: CuratedInstance[]
  isSignedIn: boolean
}>()

const emit = defineEmits<{
  selectCategory: [id: string]
  visit: [domain: string]
  watched: [domain: string]
  addAccount: []
  login: []
}>()
</script>

<template>
  <section class="explore-join" aria-labelledby="explore-join-h">
    <h2 id="explore-join-h" class="explore-join__title">Pick a server to join Mastodon</h2>
    <p class="explore-join__lede">
      Your account lives on one home server — you can still follow people everywhere.
      Browse curated communities below, or use Mastodon’s full directory.
    </p>
    <div class="explore-join__actions">
      <a
        href="https://joinmastodon.org/servers"
        target="_blank"
        rel="noopener"
        class="neo-btn neo-btn--primary"
      >
        Open server directory
      </a>
      <button
        v-if="isSignedIn"
        type="button"
        class="neo-btn neo-btn--ghost"
        @click="emit('addAccount')"
      >
        Add an account you already have
      </button>
      <NuxtLink v-else to="/login" class="neo-btn neo-btn--ghost" @click="emit('login')">
        I already have an account
      </NuxtLink>
    </div>
  </section>

  <nav class="explore-cats" aria-label="Categories">
    <button
      v-for="cat in categories"
      :key="cat.id"
      type="button"
      :class="['explore-cat', { active: selectedCategory === cat.id }]"
      :aria-pressed="selectedCategory === cat.id"
      @click="emit('selectCategory', cat.id)"
    >
      {{ cat.label }}
    </button>
  </nav>

  <section class="explore-grid" aria-labelledby="explore-servers-heading">
    <h2 id="explore-servers-heading" class="sr-only">Servers</h2>
    <TransitionGroup name="card">
      <InstanceCard
        v-for="instance in filteredInstances"
        :key="instance.domain"
        :instance="instance"
        @visit="emit('visit', $event)"
        @watched="emit('watched', $event)"
      />
    </TransitionGroup>
  </section>

  <p class="explore-join__host-line">
    Prefer to run your own?
    <a href="https://joinmastodon.org/hosting" target="_blank" rel="noopener">Official hosting</a>
    ·
    <a href="https://masto.host/" target="_blank" rel="noopener">Masto.host</a>
    ·
    <a href="https://docs.joinmastodon.org/user/run-your-own/" target="_blank" rel="noopener">Self-host</a>
  </p>
</template>