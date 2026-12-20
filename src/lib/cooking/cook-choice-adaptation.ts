import { ingredientIdentityKey } from '@/lib/ingredient-identity'

/**
 * A confirmed choice can be shown on a later step only when that step has one
 * exact ingredient occurrence and explicitly cites the source step in the same
 * phrase. This deliberately rejects fresh batches, aliases, substrings,
 * repeated batches, and vague continuity wording.
 */
export function choiceAppliesToLaterStep(
	sourceStepNumber: number,
	targetStepNumber: number,
	ingredients: Array<{ name: string }> | undefined,
	originalIngredient: string,
	targetStepDescription?: string,
) {
	if (targetStepNumber <= sourceStepNumber || !ingredients) return false
	const target = ingredientIdentityKey(originalIngredient)
	if (!target) return false
	const escapedTarget = target.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	const directSourceReference = new RegExp(
		`(?<![\\p{L}\\p{N}])${escapedTarget}(?![\\p{L}\\p{N}])\\s+from\\s+step\\s*${sourceStepNumber}\\b|(?<![\\p{L}\\p{N}])${escapedTarget}(?![\\p{L}\\p{N}])\\s+từ\\s+bước\\s*${sourceStepNumber}\\b`,
		'iu',
	)
	if (!directSourceReference.test(targetStepDescription ?? '')) return false
	return (
		ingredients.filter(
			ingredient => ingredientIdentityKey(ingredient.name) === target,
		).length === 1
	)
}
