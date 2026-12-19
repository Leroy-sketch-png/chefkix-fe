import type { Substitution } from '@/services/ai'

export interface PresentationRankingContext {
	stepContext?: string
	recipeTitle?: string
	pantry?: string[]
}

export interface PresentedSubstitution {
	item: Substitution
	originalIndex: number
	score: number
}

const JOB_WORDS: Record<string, string[]> = {
	bake: ['bake', 'baking', 'oven', 'roast', 'roasting', 'nướng'],
	fry: ['fry', 'frying', 'saute', 'sauté', 'chiên', 'xào', 'rán'],
	simmer: ['simmer', 'simmering', 'boil', 'broth', 'soup', 'hầm', 'ninh', 'canh'],
	whip: ['whip', 'whisk', 'beat', 'foam', 'đánh', 'bọt'],
	mix: ['mix', 'stir', 'blend', 'batter', 'trộn', 'khuấy', 'bột'],
}

function isNegativeFor(candidateText: string, word: string) {
	const lower = candidateText.toLowerCase()
	const target = word.toLowerCase()
	const index = lower.indexOf(target)
	if (index < 0) return false
	const prefix = lower.slice(Math.max(0, index - 56), index)
	return (
		/(?:not|no|avoid|without|unsuitable|contraindicated)\s+(?:\w+\s+){0,3}$/u.test(
			prefix,
		) ||
		/(?:không|tránh|chưa|đừng)(?:\s+[^\s]+){0,4}\s*$/u.test(prefix)
	)
}

function tokens(value: string | undefined) {
	return new Set(
		(value ?? '')
			.toLowerCase()
			.normalize('NFC')
			.split(/[^\p{L}\p{N}]+/u)
			.filter(token => token.length > 2),
	)
}

function score(item: Substitution, context: PresentationRankingContext) {
	const candidateTokens = tokens(`${item.name} ${item.notes ?? ''}`)
	const stepTokens = tokens(context.stepContext)
	const recipeTokens = tokens(context.recipeTitle)
	const candidateText = `${item.name} ${item.notes ?? ''}`
	let value = 0

	for (const words of Object.values(JOB_WORDS)) {
		const stepHasJob = words.some(word => stepTokens.has(word))
		if (
			stepHasJob &&
			words.some(
				word =>
					candidateTokens.has(word) &&
					!isNegativeFor(candidateText, word),
			)
		)
			value += 8
	}
	for (const token of stepTokens) if (candidateTokens.has(token)) value += 2
	for (const token of recipeTokens) if (candidateTokens.has(token)) value += 1
	if (context.pantry?.some(name => name.trim().toLowerCase() === item.name.trim().toLowerCase())) value += 3
	return value
}

/**
 * Presentation-only ranking. It never mutates the API array and retains each
 * candidate's original index for signed choice/audit paths.
 */
export function rankSubstitutionsForPresentation(
	items: Substitution[],
	context: PresentationRankingContext,
): PresentedSubstitution[] {
	return items
		.map((item, originalIndex) => ({
			item,
			originalIndex,
			score: score(item, context),
		}))
		.sort((left, right) => right.score - left.score || left.originalIndex - right.originalIndex)
}
