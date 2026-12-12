/**
 * Shell-specific appearance: sidebar rail, Look cycles, density labels.
 * Uses settingsStore for theme application — does not own the theme store.
 */

import { useSettingsStore } from '~/stores/settings'
import { useColumnsStore } from '~/stores/columns'
import { defaultSidebarRailForWidth } from '~/composables/useBreakpoint'
import {
  THEME_OPTIONS,
  UI_OPTIONS,
  RADIUS_OPTIONS,
  DENSITY_OPTIONS,
  LINE_OPTIONS,
  MOTION_OPTIONS,
  resolveTheme,
  resolveMotionPersonality,
  type NeoThemeId,
} from '~/utils/appearance'
import { osSchemeTick } from '~/utils/osScheme'

const SIDEBAR_RAIL_KEY = 'neospace_sidebar_rail'

/** Shared across layout + DesktopSidebar so rail class / data-rail stay in sync. */
const sidebarRail = ref(false)
const lookOpen = ref(false)
const lookAnnounce = ref('')

export function useShellAppearance() {
  const settingsStore = useSettingsStore()
  const columnsStore = useColumnsStore()

  const syncRailAttr = (on: boolean) => {
    if (typeof document === 'undefined') return
    document.documentElement.toggleAttribute('data-rail', on)
  }

  const loadSidebarRail = () => {
    if (typeof window === 'undefined') return
    try {
      const stored = localStorage.getItem(SIDEBAR_RAIL_KEY)
      if (stored === '1' || stored === '0') {
        sidebarRail.value = stored === '1'
      } else {
        // No explicit preference: default rail on tablet / mid widths (768–1180)
        sidebarRail.value = defaultSidebarRailForWidth(window.innerWidth)
      }
      if (sidebarRail.value) lookOpen.value = true
    } catch {
      sidebarRail.value = false
    }
    syncRailAttr(sidebarRail.value)
  }

  const toggleSidebarRail = () => {
    sidebarRail.value = !sidebarRail.value
    // Rail hides text labels — keep Look cycles reachable as icon buttons
    if (sidebarRail.value) lookOpen.value = true
    syncRailAttr(sidebarRail.value)
    try {
      localStorage.setItem(SIDEBAR_RAIL_KEY, sidebarRail.value ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const applyTheme = () => {
    settingsStore.applyLocalAppearance()
    if (import.meta.client) {
      void osSchemeTick.value
      const resolved = resolveTheme(settingsStore.localPreferences.theme)
      const isDark = resolved === 'dark' || resolved.includes('dark') || document.documentElement.dataset.theme?.includes('dark')
      void import('~/utils/nativeCapabilities').then(({ syncNativeStatusBar }) =>
        syncNativeStatusBar(!!isDark),
      )
    }
  }

  const announceLook = (kind: string, label: string) => {
    lookAnnounce.value = `${kind}: ${label}`
  }

  const currentThemeLabel = computed(() => {
    const theme = settingsStore.localPreferences.theme
    if (theme === 'auto') {
      // matchMedia isn't reactive — re-evaluate when the OS scheme / contrast flips
      void osSchemeTick.value
      const resolved = resolveTheme('auto')
      const name = THEME_OPTIONS.find((t) => t.id === resolved)?.label || resolved
      return `Auto · ${name}`
    }
    return THEME_OPTIONS.find((t) => t.id === theme)?.label || theme
  })
  const currentUiLabel = computed(
    () =>
      UI_OPTIONS.find((u) => u.id === settingsStore.localPreferences.ui)?.label
      || settingsStore.localPreferences.ui,
  )
  const currentRadiusLabel = computed(
    () =>
      RADIUS_OPTIONS.find((r) => r.id === settingsStore.localPreferences.radius)?.label
      || settingsStore.localPreferences.radius,
  )
  const currentDensityLabel = computed(
    () =>
      DENSITY_OPTIONS.find((d) => d.id === settingsStore.localPreferences.density)?.label
      || settingsStore.localPreferences.density,
  )
  const currentLineLabel = computed(
    () =>
      LINE_OPTIONS.find((l) => l.id === settingsStore.localPreferences.line)?.label
      || settingsStore.localPreferences.line,
  )
  const currentMotionLabel = computed(() => {
    const motion = settingsStore.localPreferences.motion
    if (motion === 'match') {
      const resolved = resolveMotionPersonality({
        motion,
        ui: settingsStore.localPreferences.ui,
        theme: settingsStore.localPreferences.theme,
        radius: settingsStore.localPreferences.radius,
        reduceMotion: settingsStore.localPreferences.reduceMotion,
      })
      const name = MOTION_OPTIONS.find((m) => m.id === resolved)?.label || resolved
      return `Match · ${name}`
    }
    return MOTION_OPTIONS.find((m) => m.id === motion)?.label || motion
  })

  const cycleTheme = () => {
    settingsStore.cycleTheme()
    nextTick(() => announceLook('Theme', currentThemeLabel.value))
  }

  /** Pick a theme directly (incl. Auto) — the picker; cycleTheme only steps forward. */
  const setTheme = (id: NeoThemeId) => {
    settingsStore.updateAppearance({ theme: id })
    nextTick(() => announceLook('Theme', currentThemeLabel.value))
  }

  const cycleUi = () => {
    settingsStore.cycleUi()
    nextTick(() => announceLook('Chrome', currentUiLabel.value))
  }

  const cycleRadius = () => {
    settingsStore.cycleRadius()
    nextTick(() => announceLook('Corners', currentRadiusLabel.value))
  }

  const cycleDensity = () => {
    settingsStore.cycleDensity()
    nextTick(() => announceLook('Spacing', currentDensityLabel.value))
  }

  const cycleLine = () => {
    settingsStore.cycleLine()
    nextTick(() => announceLook('Lines', currentLineLabel.value))
  }

  const cycleMotion = () => {
    settingsStore.cycleMotion()
    nextTick(() => announceLook('Motion', currentMotionLabel.value))
  }

  /** Board density (Packed / Roomy / Focused) — announced like the Look cycles */
  const cycleBoardDensity = () => {
    columnsStore.toggleDeskDensity()
    nextTick(() => announceLook('Columns', densityLabel.value))
  }

  const densityTitle = computed(() => {
    switch (columnsStore.deskDensity) {
      case 'tabs':
        return 'Focused tab — one wider feed at a time, with tabs for each column.'
      case 'roomy':
        return 'Roomy — about three to four views, scroll for the rest.'
      default:
        return 'Packed — up to six across (four on smaller desks), then scroll.'
    }
  })

  const densityLabel = computed(() => {
    switch (columnsStore.deskDensity) {
      case 'tabs':
        return 'Focused'
      case 'roomy':
        return 'Roomy'
      default:
        return 'Packed'
    }
  })

  return {
    sidebarRail,
    lookOpen,
    lookAnnounce,
    cycleBoardDensity,
    loadSidebarRail,
    toggleSidebarRail,
    syncRailAttr,
    applyTheme,
    announceLook,
    currentThemeLabel,
    currentUiLabel,
    currentRadiusLabel,
    currentDensityLabel,
    currentLineLabel,
    currentMotionLabel,
    cycleTheme,
    setTheme,
    cycleUi,
    cycleRadius,
    cycleDensity,
    cycleLine,
    cycleMotion,
    densityTitle,
    densityLabel,
  }
}
