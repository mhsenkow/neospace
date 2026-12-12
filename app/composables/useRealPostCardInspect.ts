import { computed, ref, type Ref } from 'vue'
import type { mastodon } from 'masto'
import { activeCredentials } from '~/composables/useMasto'
import { type ExtendedStatus } from '~/stores/instances'
import { hostnameOf } from '~/utils/instances'
import {
  inspectStatusSignals,
  signalsToJsonSummary,
  type StatusSignals,
} from '~/utils/signalInspector'
import { lazySignalInspectEnabled } from '~/utils/loomFeatureFlags'

export function useRealPostCardInspect(status: Ref<mastodon.v1.Status>) {
  const inspectOpen = ref(false)
  const inspectCopied = ref('')
  const inspectorMounted = ref(false)

  const statusSignals = computed((): StatusSignals => {
    let browsingHost: string | null = null
    try {
      browsingHost = hostnameOf(activeCredentials().url) || null
    } catch {
      browsingHost = null
    }
    const ext = status.value as ExtendedStatus
    if (!browsingHost && ext._instanceUrl) browsingHost = hostnameOf(ext._instanceUrl) || null
    return inspectStatusSignals(status.value, { browsingHost })
  })

  const toggleInspect = (closeMenu?: () => void) => {
    inspectOpen.value = !inspectOpen.value
    closeMenu?.()
    if (inspectOpen.value && lazySignalInspectEnabled()) inspectorMounted.value = true
  }

  const copyInspectJson = async () => {
    try {
      await navigator.clipboard.writeText(signalsToJsonSummary('status', statusSignals.value))
      inspectCopied.value = 'Copied'
    } catch {
      inspectCopied.value = 'Couldn’t copy'
    }
    window.setTimeout(() => {
      inspectCopied.value = ''
    }, 1600)
  }

  return {
    inspectOpen,
    inspectCopied,
    inspectorMounted,
    statusSignals,
    toggleInspect,
    copyInspectJson,
  }
}