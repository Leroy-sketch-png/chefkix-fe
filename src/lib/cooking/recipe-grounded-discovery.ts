import type { Substitution } from '@/services/ai'
import type { IngredientSubstitution } from '@/lib/types/search'
import { rankSubstitutionsForPresentation } from './presentation-ranking'
import { deriveSwapGuidance, swapGuidance } from './swap-guidance'

export type RecipeGroundedDiscoveryContext = {
	stepContext?: string
	recipeTitle?: string
	pantry?: string[]
	locale?: string
	quantity?: string | number | null
	unit?: string | null
}

// These are candidate names only. Each one must pass the existing reviewed,
// form-aware guidance rules below before it can enter the AI slate.
const VALIDATED_SWAP_CANDIDATES = [
	'tofu',
	'firm tofu',
	'extra firm tofu',
	'coconut oil',
	'lemon juice',
	'vinegar',
	'lime juice',
	'canola oil',
	'plain yogurt',
	'plain greek yogurt',
	'sour cream',
	'soy milk',
	'rice milk',
	'oat milk',
	'green onion tops',
	'chopped green onion tops',
	'vegetable broth',
	'evaporated milk',
	'undiluted evaporated milk',
] as const

type RecipeRole = 'soup' | 'dressing' | 'frying' | 'baking' | 'finishing'

const ROLE_TERMS: Readonly<Record<RecipeRole, readonly string[]>> = {
	soup: ['soup', 'broth', 'canh', 'nước dùng', 'hầm', 'ninh'],
	dressing: ['dressing', 'vinaigrette', 'salad', 'nước xốt', 'nước chấm'],
	frying: ['fry', 'frying', 'saute', 'sauté', 'pan-fry', 'chiên', 'xào', 'rán'],
	baking: ['bake', 'baking', 'oven', 'cake', 'bread', 'nướng', 'bột bánh'],
	finishing: [
		'off heat',
		'off the heat',
		'finish',
		'finishing',
		'remove from heat',
		'ngoài bếp',
		'tắt bếp',
	],
}

const normalizeRoleText = (value: string | undefined) =>
	(value ?? '').normalize('NFC').toLocaleLowerCase('vi-VN')

function rolesIn(value: string | undefined): Set<RecipeRole> {
	const text = normalizeRoleText(value)
	const roles = new Set<RecipeRole>()
	for (const [role, terms] of Object.entries(ROLE_TERMS) as [
		RecipeRole,
		readonly string[],
	][]) {
		if (terms.some(term => text.includes(term))) roles.add(role)
	}
	return roles
}

function hasExplicitRoleConflict(
	item: Substitution,
	context: RecipeGroundedDiscoveryContext,
) {
	const candidateRoles = rolesIn(item.notes)
	const stepRoles = rolesIn(context.stepContext)
	if (!candidateRoles.size || !stepRoles.size) return false
	for (const role of candidateRoles) {
		if (stepRoles.has(role)) return false
	}
	return true
}

function buildCandidates(entries: IngredientSubstitution[]): Substitution[] {
	return entries.flatMap(entry => {
		const name = entry.alternative.trim()
		if (!name) return []
		return [
			{
				name,
				ratio: entry.ratio == null ? null : String(entry.ratio),
				notes: entry.context?.trim() ?? '',
				confidenceScore: null,
				source: 'knowledge_graph' as const,
			},
		]
	})
}

function rankedCandidates(
	entries: IngredientSubstitution[],
	context: RecipeGroundedDiscoveryContext,
) {
	return rankSubstitutionsForPresentation(buildCandidates(entries), context)
}

function dedupeAfterRanking(
	rows: ReturnType<typeof rankSubstitutionsForPresentation>,
	limit: number,
) {
	const seen = new Set<string>()
	const result: Substitution[] = []
	for (const { item } of rows) {
		const key = item.name.normalize('NFC').toLocaleLowerCase('en-US')
		if (seen.has(key)) continue
		seen.add(key)
		result.push(item)
		if (result.length === limit) break
	}
	return result
}

/**
 * Returns graph candidates that are safe to pass to the independent AI path.
 * Neutral relations remain available, while explicit role conflicts are
 * withheld. This function never marks a candidate as screened pantry stock.
 */
export function recipeModelCandidates(
	entries: IngredientSubstitution[],
	context: RecipeGroundedDiscoveryContext,
): Substitution[] {
	const rows = rankedCandidates(entries, context).filter(
		({ item }) => !hasExplicitRoleConflict(item, context),
	)
	return dedupeAfterRanking(rows, 24).map(
		({ screenedPantry: _screened, ...item }) => item,
	)
}

/**
 * Supplies only the already-reviewed swap jobs when graph retrieval is empty
 * or incomplete. This never infers pantry availability and never broadens a
 * form: deriveSwapGuidance is the admission gate for every candidate.
 */
export function validatedSwapCandidates(
	original: string,
	context: RecipeGroundedDiscoveryContext,
): Substitution[] {
	const seen = new Set<string>()
	return VALIDATED_SWAP_CANDIDATES.flatMap(candidate => {
		const guidance =
			deriveSwapGuidance({
				original,
				replacement: candidate,
				step: context.stepContext ?? '',
				recipeTitle: context.recipeTitle,
				quantity: context.quantity,
				unit: context.unit,
				locale: context.locale ?? '',
			}) ??
			swapGuidance({
				original,
				candidate,
				step: context.stepContext ?? '',
				recipeTitle: context.recipeTitle ?? '',
				amount:
					context.quantity === null || context.quantity === undefined
						? ''
						: String(context.quantity),
				unit: context.unit ?? '',
				locale: context.locale ?? '',
			})
		if (!guidance) return []
		const key = candidate.normalize('NFC').toLocaleLowerCase('en-US')
		if (seen.has(key)) return []
		seen.add(key)
		return [
			{
				name: candidate,
				ratio: null,
				notes: `${guidance.change} ${guidance.action}`.trim(),
				confidenceScore: null,
			},
		]
	})
}

/**
 * Converts maintained knowledge-graph relations into presentation-only options.
 * It never invents availability or a quantity: a candidate is admitted only
 * when the graph note positively matches the current step. Pantry confirmation
 * can mark a role-compatible candidate as screened, but cannot admit a neutral
 * or role-conflicting graph relation by itself.
 */
export function recipeGroundedDiscovery(
	entries: IngredientSubstitution[],
	context: RecipeGroundedDiscoveryContext,
): Substitution[] {
	const seen = new Set<string>()
	const result: Substitution[] = []
	for (const { item, positiveTechnique, confirmedPantry } of rankedCandidates(
		entries,
		context,
	)) {
		if (!positiveTechnique || hasExplicitRoleConflict(item, context)) continue
		const key = item.name.normalize('NFC').toLocaleLowerCase('en-US')
		if (seen.has(key)) continue
		seen.add(key)
		result.push(
			confirmedPantry ? { ...item, screenedPantry: true as const } : item,
		)
		if (result.length === 3) break
	}
	return result
}
