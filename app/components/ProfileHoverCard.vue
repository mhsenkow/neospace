<script setup lang="ts">
/**
 * Desktop Hover Profile Card (X pattern): singleton floating card near the hovered author.
 * Shows avatar, display name, handle, bio snippet, follower/following counts, and quick Open Profile.
 */
import { useProfileHoverCard } from '~/composables/useProfileHoverCard'
import { useColumnsStore } from '~/stores/columns'
import { useInstancesStore } from '~/stores/instances'
import { useRelationshipCache } from '~/composables/useRelationshipCache'
import { stripHtml } from '~/utils/stripHtml'
import { formatCompactCount } from '~/utils/formatCount'

const router = useRouter()
const columnsStore = useColumnsStore()
const instancesStore = useInstancesStore()
const { activeTarget, cancelClose, scheduleClose, closeNow } = useProfileHoverCard()
const { relationshipOf, ensure: ensureRelationship, follow: followAccount } = useRelationshipCache()

const authorId = computed(() => activeTarget.value?.account.id || null)
const authorRelationship = relationshipOf(authorId)

watch(
  authorId,
  (id) => {
    if (id && instancesStore.hasAuthenticatedInstance) ensureRelationship(id)
  },
  { immediate: true },
)

const bioSnippet = computed(() => {
  const note = activeTarget.value?.account.note || ''
  const plain = stripHtml(note).trim()
  return plain.length > 140 ? `${plain.slice(0, 140)}…` : plain
})

const cardStyle = computed(() => {
  const r = activeTarget.value?.anchorRect
  if (!r || typeof window === 'undefined') return {}
  const width = 288
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, r.left))
  const showAbove = r.bottom + 220 > window.innerHeight && r.top > 220
  const top = showAbove ? Math.max(12, r.top - 210) : Math.min(window.innerHeight - 210, r.bottom + 8)
  return { left: `${left}px`, top: `${top}px` }
})

const showFollowAction = computed(() => {
  if (!instancesStore.hasAuthenticatedInstance || !authorId.value) return false
  return authorId.value !== instancesStore.currentUser?.id
})

const followBusy = ref(false)

async function onFollowClick() {
  const id = authorId.value
  if (!id || followBusy.value) return
  if (authorRelationship.value?.following || authorRelationship.value?.requested) return
  followBusy.value = true
  try {
    await followAccount(id)
  } finally {
    followBusy.value = false
  }
}

function openProfile() {
  const acct = activeTarget.value?.account.acct
  closeNow()
  if (!acct) return
  const handle = acct.startsWith('@') ? acct.slice(1) : acct
  const columnId = activeTarget.value?.columnId
  if (
    columnId &&
    columnsStore.columns.length > 1 &&
    typeof columnsStore.peekProfileInColumn === 'function'
  ) {
    columnsStore.peekProfileInColumn(columnId, handle)
    return
  }
  if (columnsStore.columns.length > 1 && columnsStore.focusedColumnId) {
    columnsStore.peekProfileInColumn(columnsStore.focusedColumnId, handle)
    return
  }
  void router.push({ path: '/profile', query: { user: handle } })
}

const onScrollClose = () => {
  if (activeTarget.value) closeNow()
}

onMounted(() => {
  if (typeof window === 'undefined') return
  window.addEventListener('scroll', onScrollClose, true)
})

onUnmounted(() => {
  if (typeof window === 'undefined') return
  window.removeEventListener('scroll', onScrollClose, true)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <aside
        v-if="activeTarget"
        class="profile-hover-card"
        :style="cardStyle"
        aria-label="Author preview"
        @pointerenter="cancelClose"
        @pointerleave="scheduleClose()"
      >
        <div class="profile-hover-card__top">
          <img
            :src="activeTarget.account.avatar"
            alt=""
            class="profile-hover-card__avatar"
            loading="lazy"
            decoding="async"
          />
          <div class="profile-hover-card__actions">
            <button
              v-if="showFollowAction"
              type="button"
              class="neo-btn neo-btn--primary neo-btn--sm"
              :disabled="followBusy || authorRelationship?.following || authorRelationship?.requested"
              @click="onFollowClick"
            >
              {{
                authorRelationship?.following
                  ? 'Following'
                  : authorRelationship?.requested
                    ? 'Requested'
                    : 'Follow'
              }}
            </button>
            <button
              type="button"
              class="neo-btn neo-btn--ghost neo-btn--sm"
              @click="openProfile"
            >
              Profile
            </button>
          </div>
        </div>
        <p class="profile-hover-card__name">
          {{ activeTarget.account.displayName || activeTarget.account.username }}
        </p>
        <p class="profile-hover-card__handle">@{{ activeTarget.account.acct }}</p>
        <p v-if="bioSnippet" class="profile-hover-card__bio">{{ bioSnippet }}</p>
        <div class="profile-hover-card__stats">
          <span><strong>{{ formatCompactCount(activeTarget.account.followingCount ?? 0) }}</strong> Following</span>
          <span><strong>{{ formatCompactCount(activeTarget.account.followersCount ?? 0) }}</strong> Followers</span>
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.profile-hover-card {
  position: fixed;
  z-index: var(--neo-z-popover, 1100);
  width: 288px;
  padding: 0.9rem;
  border-radius: 14px;
  background: var(--neo-bg-card, var(--neo-bg-primary));
  border: 1px solid var(--neo-border-color);
  box-shadow: var(--neo-shadow-lg, 0 14px 36px rgba(0, 0, 0, 0.28));
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.profile-hover-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.15rem;
}

.profile-hover-card__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.35rem;
}

.profile-hover-card__avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--neo-bg-tertiary);
}

.profile-hover-card__name {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 700;
  color: var(--neo-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-hover-card__handle {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--neo-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-hover-card__bio {
  margin: 0.2rem 0 0;
  font-size: 0.8125rem;
  line-height: 1.4;
  color: var(--neo-text-secondary);
}

.profile-hover-card__stats {
  display: flex;
  gap: 0.9rem;
  margin-top: 0.35rem;
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  color: var(--neo-text-muted);

  strong {
    color: var(--neo-text-primary);
    font-weight: 700;
  }
}
</style>