import { screenedChoiceStepNumbers } from './cook-choice-adaptation'
import { cookingIngredientDisplay } from './ingredient-display'
import { localizedStepText } from './localized-step'
import { swapGuidance } from './swap-guidance'

type Step = {
	stepNumber: number
	title?: string
	description: string
	ingredients?: ReadonlyArray<{ name: string }>
}

type AppliedChoice = {
	sourceStepNumber: number
	original: string
	substitute: string
	/** Reviewed, localized amounts for individual steps, not the recipe total. */
	amountsByStep?: Readonly<Record<number, string>>
}

const key = (s: string) => s.normalize('NFC').trim().toLowerCase()
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
const word = (s: string) =>
	new RegExp(`(?<![\\p{L}\\p{N}_])${escape(s)}(?![\\p{L}\\p{N}_])`, 'giu')

type ReviewedCurrentInstructionContext = {
	recipeTitle: string
	step: string
	amount: string
	unit: string
}

/** Preserve the rest of a reviewed current-step instruction, including when
 * the recipe lists fresh lime juice but the instruction says lime juice. */
export function reviewedCurrentCitrusInstruction(
	text: string,
	locale: string,
	original: string,
	replacement: string,
	context?: ReviewedCurrentInstructionContext,
) {
	const originalKey = original.trim().toLowerCase()
	if (originalKey !== 'fresh lime juice' && originalKey !== 'lime juice')
		return null
	const replacementKey = replacement.trim().toLowerCase()
	const isLemon = replacementKey === 'lemon juice'
	const isVinegar =
		replacementKey === 'vinegar' || replacementKey === 'culinary vinegar'
	if (!isLemon && !isVinegar) return null
	const vi = locale.toLowerCase().startsWith('vi')
	if (isVinegar) {
		if (!context) return null
		const validated = swapGuidance({
			original: originalKey,
			candidate: 'vinegar',
			step: context.step,
			recipeTitle: context.recipeTitle,
			amount: context.amount,
			unit: context.unit,
			locale,
		})
		if (!validated) return null
	}
	const pattern = vi
		? /(?<![\p{L}\p{N}])nước cốt chanh(?: xanh)?(?![\p{L}\p{N}]|\s+vàng)/giu
		: /(?<![\p{L}\p{N}])(?:fresh )?lime juice(?![\p{L}\p{N}])/giu
	const matches = [...text.matchAll(pattern)]
	if (
		matches.length !== 1 ||
		/\b(?:not|except|instead|another|separate)\b|(?:không|riêng|thay vì)/iu.test(
			text,
		)
	)
		return null
	const adaptedReplacement = isLemon
		? vi
			? 'nước cốt chanh vàng'
			: 'lemon juice'
		: vi
			? 'giấm ăn'
			: replacement.trim()
	const adapted = text.replace(pattern, adaptedReplacement)
	// In a dressing, "whisk" means stirring the liquid until combined, not
	// beating it. Keep the rest of the reviewed instruction intact.
	return vi && /^Đánh /u.test(adapted)
		? adapted.replace(/^Đánh /u, 'Khuấy đều ')
		: adapted
}

// Only remove quantities whose number and unit immediately precede the ingredient.
const number = '(?:\\d+(?:\\.\\d+)?(?:\\s+\\d+\\/\\d+)?|\\d+\\/\\d+|[¼½¾⅓⅔])'
const unit =
	'(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|grams?|g|ml|oz|ounces?|cốc|muỗng canh|muỗng cà phê|gam)'
const quantityBefore = new RegExp(
	`(?<![\\p{L}\\p{N}/.,-])${number}\\s+(?:${unit}\\s+(?:of\\s+)?)?$`,
	'iu',
)
const validAmount = new RegExp(`^${number}\\s+${unit}$`, 'iu')

/**
 * Derive display-only future instructions from the original recipe. Recompute
 * after undo; never write these strings back into recipe or completed steps.
 * Amounts must be reviewed for the specific destination step and locale.
 */
export function appliedRemainingInstructions({
	steps,
	completedStepNumbers,
	choice,
	locale,
	recipeTitle,
	recipeDescription,
}: {
	steps: ReadonlyArray<Step>
	completedStepNumbers: ReadonlySet<number>
	choice: AppliedChoice
	locale: string
	recipeTitle?: string
	recipeDescription?: string
}): Record<number, string> {
	if (
		!Number.isInteger(choice.sourceStepNumber) ||
		choice.sourceStepNumber < 1 ||
		new Set(steps.map(step => step.stepNumber)).size !== steps.length ||
		!key(choice.original) ||
		!key(choice.substitute) ||
		key(choice.original) === key(choice.substitute)
	)
		return {}
	const vi = locale.toLowerCase().split(/[-_]/)[0] === 'vi'
	const eligible = new Set(
		screenedChoiceStepNumbers(
			choice.sourceStepNumber,
			choice.original,
			steps.map(step => ({
				...step,
				ingredients: step.ingredients?.map(i => ({ ...i })),
			})),
			new Set(completedStepNumbers),
		),
	)
	const result: Record<number, string> = {}
	for (const step of steps) {
		if (
			step.stepNumber <= choice.sourceStepNumber ||
			!eligible.has(step.stepNumber) ||
			completedStepNumbers.has(step.stepNumber)
		)
			continue
		const localized = localizedStepText(
			step.description,
			locale,
			recipeTitle,
			recipeDescription,
		)
		const translated = vi && localized !== step.description
		const source = translated
			? cookingIngredientDisplay('vi', choice.original)
			: choice.original
		const replacement = translated
			? cookingIngredientDisplay('vi', choice.substitute)
			: choice.substitute
		const matches = [...localized.matchAll(word(source))]
		if (matches.length !== 1) continue
		const match = matches[0]
		const index = match.index ?? 0
		// Do not rewrite a shorter name inside a different structured ingredient.
		if (
			step.ingredients?.some(item => {
				if (key(item.name) === key(choice.original)) return false
				const name = translated
					? cookingIngredientDisplay('vi', item.name)
					: item.name
				return word(name).test(
					localized.slice(
						Math.max(0, index - name.length),
						index + source.length + name.length,
					),
				)
			})
		)
			continue
		const before = localized.slice(0, index)
		const quantity = quantityBefore.exec(before)
		const after = localized.slice(index + match[0].length)
		const parenthetical = new RegExp(
			`^\\s*\\((${number}\\s+${unit})\\)`,
			'iu',
		).exec(after)
		const supplied = choice.amountsByStep?.[step.stepNumber]?.trim()
		const amount = supplied && validAmount.test(supplied) ? supplied : null
		// A range or an unrecognized numeric unit is not safe to partially rewrite.
		if (!quantity && /[\d¼½¾⅓⅔][\p{L}\p{N}\s/.,-]*$/u.test(before)) continue
		if (
			(!parenthetical && /^\s*\(?\s*\d/u.test(after)) ||
			(quantity && parenthetical)
		)
			continue
		const start = quantity ? before.length - quantity[0].length : index
		const prefix = localized.slice(0, start)
		const suffix = parenthetical ? after.slice(parenthetical[0].length) : after
		const rewritten =
			prefix + (amount ? amount + ' ' : '') + replacement + suffix
		result[step.stepNumber] =
			rewritten +
			((quantity || parenthetical) && !amount
				? vi
					? ' Chưa có định lượng thay thế được xác nhận cho bước này.'
					: ' No replacement amount is confirmed for this step.'
				: '')
	}
	return result
}
