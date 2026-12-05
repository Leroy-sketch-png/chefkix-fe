import type { RecipeStepVariation } from '@/lib/types/recipe'

/** Older or partial recipe responses may serialize an absent optional array as null. */
export function normalizeRecipeStepVariations(
	variations: RecipeStepVariation[] | null | undefined,
): RecipeStepVariation[] {
	return Array.isArray(variations) ? variations : []
}
