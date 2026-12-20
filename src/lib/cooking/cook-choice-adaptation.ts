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

/** Only propagate a screened choice where the unfinished step names the same
 * ingredient or explicitly refers to the source batch. Never infer from a
 * generic reference such as "the filling". */
export function screenedChoiceStepNumbers(
	sourceStepNumber: number,
	original: string,
	steps: Array<{
		stepNumber: number
		description: string
		ingredients?: Array<{ name: string }>
	}>,
	completed: Set<number>,
) {
	const key = ingredientIdentityKey(original)
	if (!key) return []
	const escaped = key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	const exact = new RegExp(
		`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
		'iu',
	)
	const unsafeReference =
		/\b(?:another|separate|reserve|reserved|fresh|second|new|if|optional|without|not)\b|(?:nếu|riêng|không|tùy chọn)/iu
	return steps
		.filter(step => {
			if (step.stepNumber < sourceStepNumber || completed.has(step.stepNumber))
				return false
			if (unsafeReference.test(step.description)) return false
			if (step.stepNumber === sourceStepNumber) {
				return (
					step.ingredients?.some(
						item => ingredientIdentityKey(item.name) === key,
					) ||
					exact.test(step.description.normalize('NFC').toLowerCase()) ||
					(key === 'ground pork' &&
						/\b(?:mix|combine)\s+(?:with\s+)?pork\b(?=\s*[,!.])/iu.test(
							step.description,
						))
				)
			}
			if (
				choiceAppliesToLaterStep(
					sourceStepNumber,
					step.stepNumber,
					step.ingredients,
					original,
					step.description,
				)
			)
				return true
			// A repeated name can refer to a separate batch. Require a structured
			// occurrence as well as the text, and reject new-batch qualifiers.
			return (
				step.ingredients?.filter(
					item => ingredientIdentityKey(item.name) === key,
				).length === 1 &&
				exact.test(step.description.normalize('NFC').toLowerCase()) &&
				!/\b(?:another|separate|remaining|reserve|reserved|fresh|second|new|if|optional|without|not)\b|(?:nếu|riêng|không|tùy chọn)/iu.test(
					step.description,
				)
			)
		})
		.map(step => step.stepNumber)
}
