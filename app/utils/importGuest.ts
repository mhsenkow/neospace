/**
 * Guest-safe remaps for shared packs / algorithms (home needs a signed-in account).
 */
import type { ColumnConfig } from '~/stores/columns'
import type { AlgorithmRecipe, AlgorithmSharePayload } from '~/utils/algorithms'
import type { FeedPack } from '~/utils/packs'

export function remapAlgorithmSourceForGuest(
  source: AlgorithmSharePayload['s'],
  signedIn: boolean,
): AlgorithmSharePayload['s'] {
  if (signedIn || source !== 'home') return source
  return 'federated'
}

export function remapRecipeForGuest(recipe: AlgorithmRecipe, signedIn: boolean): AlgorithmRecipe {
  if (signedIn || recipe.source !== 'home') return recipe
  return { ...recipe, source: 'federated' }
}

export function remapPackForGuest(pack: FeedPack, signedIn: boolean): FeedPack {
  if (signedIn) return pack
  const columns = pack.columns.map((c) => remapColumnForGuest(c, signedIn))
  return { ...pack, columns }
}

export function remapColumnForGuest(col: ColumnConfig, signedIn: boolean): ColumnConfig {
  if (signedIn || col.feedType !== 'home') return col
  return { ...col, feedType: 'federated' }
}