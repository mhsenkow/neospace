/**
 * Pack create / rename / duplicate / delete / share — shared by desktop sidebar and mobile drawer.
 */

import { useColumnsStore } from '~/stores/columns'
import { useInstancesStore } from '~/stores/instances'
import { useAlgorithmsStore } from '~/stores/algorithms'
import { useOverlayStore } from '~/stores/overlay'
import { useToastStore } from '~/stores/toast'
import { encodePackShare, buildPackShareUrl } from '~/utils/packs'
import { shareViaNativeOrWeb } from '~/utils/nativeCapabilities'

export function usePackShare() {
  const columnsStore = useColumnsStore()
  const instancesStore = useInstancesStore()
  const algorithmsStore = useAlgorithmsStore()
  const overlayStore = useOverlayStore()
  const toastStore = useToastStore()

  const promptPackName = async (title: string, defaultValue: string) => {
    const name = await overlayStore.openTextPrompt({
      title,
      defaultValue,
      confirmLabel: 'Save',
    })
    if (name === null) return null
    const trimmed = name.trim()
    return trimmed || defaultValue.trim() || null
  }

  const createPack = async () => {
    const fallback = `Pack ${columnsStore.packs.length + 1}`
    const name = await promptPackName('Name this pack', fallback)
    if (name === null) return
    columnsStore.createPack(name)
  }

  const renameActivePack = async () => {
    const pack = columnsStore.activePack
    if (!pack) return
    const name = await promptPackName('Rename pack', pack.name)
    if (name === null) return
    columnsStore.renamePack(pack.id, name)
  }

  const duplicateActivePack = () => {
    const pack = columnsStore.activePack
    if (!pack) return
    const id = columnsStore.duplicatePack(pack.id)
    if (!id) {
      toastStore.show({ message: `You already have ${columnsStore.maxPacks} packs` })
      return
    }
    columnsStore.switchPack(id)
  }

  const deleteActivePack = async () => {
    const pack = columnsStore.activePack
    if (!pack || columnsStore.packs.length <= 1) return
    const ok = await overlayStore.openConfirm({
      title: `Delete “${pack.name}”?`,
      body: 'This can’t be undone.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    columnsStore.deletePack(pack.id)
  }

  const shareActivePack = async () => {
    const pack = columnsStore.activePack
    if (!pack) return
    algorithmsStore.hydrate()
    const active = instancesStore.activeAccount
    const encoded = encodePackShare(pack, {
      authorAcct: active?.user?.acct,
      authorName: active?.user?.displayName || active?.user?.username,
      algorithms: algorithmsStore.allRecipes,
    })
    const url = buildPackShareUrl(window.location.origin, encoded)
    const shared = await shareViaNativeOrWeb({
      title: pack.name,
      url,
      text: `LoomSpace pack: ${pack.name}`,
    })
    if (shared) return
    try {
      await navigator.clipboard.writeText(url)
      toastStore.show({ message: 'Pack link copied' })
    } catch {
      toastStore.show({ message: 'Couldn’t copy pack link' })
    }
  }

  return {
    createPack,
    renameActivePack,
    duplicateActivePack,
    deleteActivePack,
    shareActivePack,
  }
}