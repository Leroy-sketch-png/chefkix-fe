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
	positiveTechnique?: TechniqueKey
	confirmedPantry?: boolean
}

export type TechniqueKey = 'finish' | 'bake' | 'fry' | 'simmer' | 'whip' | 'mix'

const JOB_WORDS: Record<TechniqueKey, string[]> = {
	// Finishing off heat is distinct from heating or mixing in the pan.
	finish: ['off heat', 'off the heat', 'remove from heat', 'ngoài bếp', 'tắt bếp'],
	bake: ['bake', 'baking', 'oven', 'roast', 'roasting', 'nướng'],
	fry: ['fry', 'frying', 'saute', 'sauté', 'chiên', 'xào', 'rán'],
	simmer: ['simmer', 'simmering', 'boil', 'hầm', 'ninh', 'canh'],
	whip: ['whip', 'whisk', 'beat', 'foam', 'đánh', 'bọt'],
	mix: ['mix', 'stir', 'blend', 'batter', 'trộn', 'khuấy'],
}

function isNegativeFor(candidateText: string, word: string) {
	const lower = candidateText.toLowerCase()
	const target = word.toLowerCase()
	const index = lower.indexOf(target)
	if (index < 0) return false
	const prefix = lower.slice(Math.max(0, index - 56), index)
	const suffix = lower.slice(index + target.length, index + target.length + 40)
	return Boolean(
		/(?:not|no|avoid|without|unsuitable|contraindicated)\s+(?:\w+\s+){0,3}$/u.test(
			prefix,
		) ||
		/(?:không|tránh|chưa|đừng)(?:\s+[^\s]+){0,4}\s*$/u.test(prefix) ||
		/^(?:\s+(?:is|are|be|was|were))?\s+(?:not|unsuitable|contraindicated|avoid)/u.test(
			suffix,
		) ||
		/^\s*(?:không|không phù hợp|tránh|đừng)/u.test(suffix)
	)
}

function hasPositiveCue(value: string | undefined, words: string[]) {
	const text = (value ?? '').toLowerCase().normalize('NFC')
	return words.find(word => {
		const index = text.indexOf(word)
		return index >= 0 && !isNegativeFor(text, word)
	})
}

function positiveTechnique(item: Substitution, context: PresentationRankingContext) {
	for (const [technique, words] of Object.entries(JOB_WORDS) as [TechniqueKey, string[]][]) {
		const stepCue = hasPositiveCue(context.stepContext, words)
		const candidateCue = hasPositiveCue(item.notes, words)
		if (stepCue && candidateCue) return technique
	}
	return undefined
}

function score(item: Substitution, context: PresentationRankingContext) {
	const technique = positiveTechnique(item, context)
	const pantryMatch = context.pantry?.some(
		name => name.trim().toLowerCase() === item.name.trim().toLowerCase(),
	)
	return {
		value: (technique ? 8 : 0) + (pantryMatch ? 3 : 0),
		technique,
		pantryMatch,
	}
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
		.map((item, originalIndex) => {
			const ranked = score(item, context)
			return {
				item,
				originalIndex,
				score: ranked.value,
				positiveTechnique: ranked.technique,
				confirmedPantry: ranked.pantryMatch,
			}
		})
		.sort((left, right) => right.score - left.score || left.originalIndex - right.originalIndex)
}
