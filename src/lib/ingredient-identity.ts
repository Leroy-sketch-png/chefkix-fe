/** Collapse spacing and canonical Unicode composition for ingredient identity. */
import type { IngredientIdentity } from '@/lib/types/recipe'

/** Only exact graph identities may select a graph node. A form variant is not its parent. */
export function graphCkiForLookup(identity?: IngredientIdentity | null): string | undefined {
	if (!identity) return undefined
	// The graph can contain a specific form that the older catalog treated as
	// an alias of a broader ingredient, such as basmati rice and rice.
	if (identity.graphCkiId?.trim()) return identity.graphCkiId.trim()
	if (!['canonical', 'graph_alias_only', 'native_exact'].includes(identity.resolution)) return undefined
	return identity.chefkixIdentityId?.trim() || undefined
}

export function ingredientIdentityKey(value: string): string {
	return cleanIngredientQuery(value).toLowerCase().normalize('NFC')
}

/** Canonicalize transport text without folding accents or changing letter case. */
export function cleanIngredientQuery(value: string): string {
	return value.trim().replace(/\s+/gu, ' ').normalize('NFC')
}
