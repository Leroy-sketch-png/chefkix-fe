import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import { localizedStepText } from './localized-step'
import { swapGuidance } from './swap-guidance'

type ChoiceStep = {
	stepNumber: number
	title?: string
	description: string
	ingredients?: Array<{ name: string }>
}

const unsafeContinuation =
	/\b(?:another|separate|remaining|reserve|reserved|fresh|second|new|if|optional|without|not|never|or)\b|\b\w+n['’]t\b|(?:nếu|riêng|không|tùy chọn)/iu

/** Recognize only a filling, its immediately following wrap, and that same wrapped item. */
export function screenedFillingContinuation(
	sourceNumber: number,
	targetNumber: number,
	steps: ChoiceStep[],
	original: string,
): { kind: 'fold' | 'pan'; item: string } | null {
	const source = steps.find(step => step.stepNumber === sourceNumber)
	const fold = steps.find(step => step.stepNumber === sourceNumber + 1)
	const target = steps.find(step => step.stepNumber === targetNumber)
	if (
		!source ||
		!fold ||
		!target ||
		!/^(?:prepare|make) (?:the )?filling$/iu.test(source.title?.trim() ?? '') ||
		unsafeContinuation.test(source.description) ||
		unsafeContinuation.test(fold.description) ||
		unsafeContinuation.test(target.description)
	)
		return null
	const key = ingredientIdentityKey(original)
	const escaped = key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	// The authored text may say "pork" for a structured "ground pork" slot.
	const ingredient = key === 'ground pork' ? '(?:ground )?pork' : escaped
	if (
		!key ||
		!new RegExp(
			`(?:^|[.!?]\\s+)(?:mix|combine)\\s+(?:with\\s+)?${ingredient}(?=\\s*[,!.])`,
			'iu',
		).test(source.description)
	)
		return null
	const item = fold.title?.trim().match(/^fold (?:the )?([\p{L}]+)$/iu)?.[1]
	if (
		!item ||
		!/\b(?:place|spoon)\b[^.!?]{0,80}\bfilling\b[^.!?]{0,40}\bwrappers?\b/iu.test(
			fold.description,
		) ||
		!/\bfold\b/iu.test(fold.description) ||
		!/\bpleat\b/iu.test(fold.description)
	)
		return null
	if (targetNumber === sourceNumber + 1) return { kind: 'fold', item }
	if (targetNumber !== sourceNumber + 2) return null
	const escapedItem = item.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	if (
		!new RegExp(
			`\\bplace\\s+(?:the\\s+)?${escapedItem}\\b[^.!?]{0,30}\\bflat-side down\\b`,
			'iu',
		).test(target.description) ||
		!/\bpan\b/iu.test(target.description) ||
		!/\b(?:cook|fry|steam)\b/iu.test(target.description)
	)
		return null
	return { kind: 'pan', item }
}

/** Keep the authored quantities and method; add only the confirmed filling identity. */
export function screenedFillingInstruction(
	continuation: { kind: 'fold' | 'pan'; item: string },
	description: string,
	candidate: string,
	locale: string,
): string | null {
	const language = locale.toLowerCase().split('-')[0]
	if (language !== 'en' && language !== 'vi') return null
	const localized = localizedStepText(description, locale)
	if (language === 'vi' && localized === description) return null
	// An unqualified pantry name does not establish firmness.
	const tofu = candidate.normalize('NFC').trim().toLowerCase()
	if (
		!['tofu', 'firm tofu', 'extra firm tofu', 'extra-firm tofu'].includes(tofu)
	)
		return null
	const extraFirm = tofu.startsWith('extra')
	const identity =
		language === 'vi'
			? extraFirm
				? 'đậu phụ rất cứng'
				: tofu === 'firm tofu'
					? 'đậu phụ cứng'
					: 'đậu phụ'
			: extraFirm
				? 'extra-firm tofu'
				: tofu === 'firm tofu'
					? 'firm tofu'
					: 'tofu'
	if (continuation.kind === 'fold') {
		const word = language === 'vi' ? 'nhân' : 'filling'
		if (localized.toLowerCase().split(word).length !== 2) return null
		const instruction = localized.replace(
			new RegExp(word, 'iu'),
			language === 'vi' ? `nhân ${identity}` : `${identity} filling`,
		)
		return tofu === 'tofu'
			? `${language === 'vi' ? 'Chỉ dùng nếu đậu phụ chắc.' : 'Use only if the tofu is firm.'} ${instruction}`
			: instruction
	}
	const escaped = continuation.item.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	const pattern = new RegExp(
		`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
		'giu',
	)
	if ([...localized.matchAll(pattern)].length !== 1) return null
	const instruction = localized.replace(
		pattern,
		language === 'vi'
			? `${continuation.item} nhân ${identity}`
			: `${continuation.item} with ${identity} filling`,
	)
	return tofu === 'tofu'
		? `${language === 'vi' ? 'Chỉ dùng nếu đậu phụ chắc.' : 'Use only if the tofu is firm.'} ${instruction}`
		: instruction
}

/** Require the same reviewed source guidance for either AI or pantry choices. */
export function verifiedFillingSourceGuidance(
	sourceNumber: number,
	steps: ChoiceStep[],
	original: string,
	candidate: string,
	recipeTitle: string,
	locale: string,
) {
	const source = steps.find(step => step.stepNumber === sourceNumber)
	if (
		!source ||
		!screenedFillingContinuation(
			sourceNumber,
			sourceNumber + 1,
			steps,
			original,
		)
	)
		return null
	return swapGuidance({
		original,
		candidate,
		step: `${source.title}. ${source.description}`,
		recipeTitle,
		amount: '',
		unit: '',
		locale,
	})
}

export function verifiedFillingContinuationInstruction(
	sourceNumber: number,
	targetNumber: number,
	steps: ChoiceStep[],
	original: string,
	candidate: string,
	recipeTitle: string,
	locale: string,
) {
	const continuation = screenedFillingContinuation(
		sourceNumber,
		targetNumber,
		steps,
		original,
	)
	const target = steps.find(step => step.stepNumber === targetNumber)
	if (
		!continuation ||
		!target ||
		!verifiedFillingSourceGuidance(
			sourceNumber,
			steps,
			original,
			candidate,
			recipeTitle,
			locale,
		)
	)
		return null
	return screenedFillingInstruction(
		continuation,
		target.description,
		candidate,
		locale,
	)
}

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

/** Propagate only exact references or the verified filling/wrap/pan sequence. */
export function screenedChoiceStepNumbers(
	sourceStepNumber: number,
	original: string,
	steps: ChoiceStep[],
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
					(key === 'fresh lime juice' && /\blime juice\b/iu.test(step.description) && !/\b(?:lemon|bottled|concentrate)\b/iu.test(step.description)) ||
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
			if (
				screenedFillingContinuation(
					sourceStepNumber,
					step.stepNumber,
					steps,
					original,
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
