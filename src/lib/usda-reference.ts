import sourceRules from '@/features/graph-explorer/data/ingredientSourceRules.json'
import graphCkiBindings from '@/features/graph-explorer/data/graphUsdaCkiBindings.json'
import {
	parseIngredientReference,
	sourceHasQualifiers,
	ingredientQualifiersInContext,
	normalizeIngredientReference,
} from './ingredient-reference'
import {
	findExactFoundationFood,
	hasMeasuredRawGarlicContext,
	resolveFoundationFood,
	type UsdaFoundationFood,
} from './usda-foundation'

export type ReviewedUsdaReference = {
	source: string
	id: number
	description: string
	archiveSha256: string
	recordSha256: string
	requiresConfirmation: boolean
	basis: UsdaFoundationFood['basis']
	dataType: string
}
type SourceRule = {
	automaticId?: number
	references: ReviewedUsdaReference[]
	qualifiedReferences?: Array<{ qualifiers: string[]; id: number }>
	baseReferences?: ReviewedUsdaReference[]
	resolution?: string
}
type RecipeRule = {
	quantitySource: string | null
	components: Array<{
		name: string
		quantity: { amount: number; unit: string } | null
		references: ReviewedUsdaReference[]
	}>
}
const rules = sourceRules.usda as Record<string, SourceRule>
const recipes = sourceRules.recipes as Record<string, RecipeRule>

export type UsdaReferenceSelection = {
	fdcId: number
	archiveSha256: string
	recordSha256: string
	scope: string
}
export type UsdaReferenceResolution = {
	status:
		| 'resolved'
		| 'needs_form'
		| 'needs_product'
		| 'mixture'
		| 'related_only'
		| 'requires_yield'
		| 'unavailable'
	food?: UsdaFoundationFood
	candidates: UsdaFoundationFood[]
	components: string[]
	baseCandidates?: UsdaFoundationFood[]
	recipe?: {
		quantitySource: string | null
		components: Array<{
			name: string
			quantity: { amount: number; unit: string } | null
			candidates: UsdaFoundationFood[]
		}>
	}
	matchKind?:
		| 'automatic'
		| 'qualified'
		| 'explicit_source'
		| 'confirmed_reference'
	identityConflict?: boolean
}

// CKI chooses the graph binding. Form qualifiers still go through the existing
// USDA resolver and its pinned record checks. A mismatched ID never falls back.
function graphUsdaBinding(ckiId: string, label: string) {
	const normalized = normalizeIngredientReference(label).replace(
		/^(?:\d+(?:\.\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])\s*(?:(?:kg|g|mg|ml|l|oz|lb|tsp|tbsp|cups?|grams?|cloves?)\b\.?\s*(?:of\s+)?)?/i,
		'',
	).trim()
	const forms = /^(?:raw|uncooked|cooked|boiled|steamed|dry|dried|dehydrated|canned|roasted|frozen|unsalted|salted|unsweetened|sweetened|nonfat|low fat|fresh)\s+|\s+(?:raw|uncooked|cooked|boiled|steamed|dry|dried|dehydrated|canned|roasted|frozen|unsalted|salted|unsweetened|sweetened|nonfat|low fat|fresh)$/i
	const labels = new Set([normalized])
	let reduced = normalized
	for (let i = 0; i < 4 && forms.test(reduced); i++) {
		reduced = reduced.replace(forms, '').trim()
		labels.add(reduced)
	}
	return graphCkiBindings.bindings.find(binding =>
		binding.ckiId === ckiId && labels.has(normalizeIngredientReference(binding.graphName)),
	)
}

function selectionScope(label: string, context?: string) {
	return JSON.stringify([normalizeIngredientReference(label), context ?? ''])
}

export function createUsdaReferenceSelection(
	food: UsdaFoundationFood,
	label: string,
	context?: string,
): UsdaReferenceSelection | undefined {
	if (!food.source?.recordSha256) return undefined
	return {
		fdcId: food.fdcId,
		archiveSha256: food.source.archiveSha256,
		recordSha256: food.source.recordSha256,
		scope: selectionScope(label, context),
	}
}

export function canResolveUsdaReference(label: string, context?: string) {
	const parsed = parseIngredientReference(label)
	if (parsed.components.length) return false
	const rule = rules[parsed.name]
	if (rule) {
		return (
			rule.automaticId !== undefined ||
			(Boolean(rule.qualifiedReferences?.length) &&
				(parsed.qualifiers.length > 0 ||
					ingredientQualifiersInContext(parsed.name, context).length > 0)) ||
			(parsed.name === 'garlic' && hasMeasuredRawGarlicContext(context))
		)
	}
	return Object.values(rules).some(row =>
		row.references.some(
			ref =>
				!ref.requiresConfirmation &&
				ref.description.trim().replace(/\s+/g, ' ').toLowerCase() ===
					label.trim().toLowerCase(),
		),
	)
}

export function resolveUsdaReference(
	foods: UsdaFoundationFood[],
	label: string,
	context?: string,
	selection?: UsdaReferenceSelection,
	ckiId?: string,
): UsdaReferenceResolution {
	const parsed = parseIngredientReference(label)
	const binding = ckiId ? graphUsdaBinding(ckiId, label) : undefined
	if (ckiId && (!binding || (binding.ruleKey !== null && binding.ruleKey !== parsed.name)))
		return { status: 'unavailable', candidates: [], components: [], identityConflict: true }
	const ruleKey = binding?.ruleKey ?? parsed.name
	const byId = new Map<number, UsdaFoundationFood[]>()
	for (const food of foods)
		byId.set(food.fdcId, [...(byId.get(food.fdcId) ?? []), food])
	const reviewed = (references: ReviewedUsdaReference[]) =>
		references.flatMap(ref => {
			const matches = byId.get(ref.id) ?? []
			const food = matches[0]
			return matches.length === 1 &&
				food.description === ref.description &&
				food.basis === ref.basis &&
				food.source?.dataType === ref.dataType &&
				food.source?.archiveSha256 === ref.archiveSha256 &&
				food.source?.recordSha256 === ref.recordSha256
				? [food]
				: []
		})
	if (parsed.components.length > 0) {
		// A literal USDA title can contain "and" without being a recipe mixture.
		const exact = findExactFoundationFood(foods, label)
		if (exact?.source?.dataType === 'Foundation' && !exact.product) {
			return {
				status: 'resolved',
				food: exact,
				candidates: [exact],
				components: [],
				matchKind: 'explicit_source',
			}
		}
		const recipe = recipes[ruleKey]
		return {
			status: 'mixture',
			candidates: [],
			components: parsed.components,
			...(recipe
				? {
						recipe: {
							quantitySource: recipe.quantitySource,
							components: recipe.components.map(component => ({
								name: component.name,
								quantity: component.quantity,
								candidates: reviewed(component.references),
							})),
						},
					}
				: {}),
		}
	}
	const rule = rules[ruleKey]
	if (
		rule?.resolution === 'related_only' ||
		rule?.resolution === 'requires_yield'
	) {
		return {
			status: rule.resolution,
			candidates: [],
			components: [],
			baseCandidates: reviewed(rule.baseReferences ?? []),
		}
	}
	let qualifiers = parsed.qualifiers.length
		? parsed.qualifiers
		: ingredientQualifiersInContext(parsed.name, context)
	if (
		parsed.name === 'garlic' &&
		!qualifiers.length &&
		hasMeasuredRawGarlicContext(context)
	) {
		qualifiers = ['raw']
	}
	let candidates = reviewed(rule?.references ?? []).filter(food =>
		sourceHasQualifiers(food.description, qualifiers),
	)
	// Source titles can collide across releases and brands. Never resolve a product by title alone.
	if (!rule) {
		const normalized = label.trim().toLowerCase()
		candidates = foods.filter(
			food =>
				food.description.trim().replace(/\s+/g, ' ').toLowerCase() ===
					normalized && byId.get(food.fdcId)?.length === 1,
		)
		const exact = findExactFoundationFood(candidates, label)
		if (exact && exact.source?.dataType !== 'Branded' && !exact.product) {
			return {
				status: 'resolved',
				food: exact,
				candidates,
				components: [],
				matchKind: 'explicit_source',
			}
		}
	}
	if (selection?.scope === selectionScope(label, context)) {
		const selected = candidates.find(
			food =>
				food.fdcId === selection.fdcId &&
				food.source?.archiveSha256 === selection.archiveSha256 &&
				food.source?.recordSha256 === selection.recordSha256,
		)
		if (selected)
			return {
				status: 'resolved',
				food: selected,
				candidates,
				components: [],
				matchKind: 'confirmed_reference',
			}
	}
	if (rule?.automaticId !== undefined && qualifiers.length === 0) {
		const food = candidates.find(row => row.fdcId === rule.automaticId)
		if (food)
			return {
				status: 'resolved',
				food,
				candidates,
				components: [],
				matchKind: 'automatic',
			}
	}
	const qualified = (rule?.qualifiedReferences ?? []).filter(
		ref =>
			ref.qualifiers.length === qualifiers.length &&
			ref.qualifiers.every(q => qualifiers.includes(q)),
	)
	if (qualified.length === 1) {
		const food = candidates.find(row => row.fdcId === qualified[0].id)
		if (food)
			return {
				status: 'resolved',
				food,
				candidates,
				components: [],
				matchKind: 'qualified',
			}
	}
	if (!rule && !candidates.length && qualifiers.length === 0) {
		const food = resolveFoundationFood(foods, label, context)
		if (food && !food.product && byId.get(food.fdcId)?.length === 1) {
			return {
				status: 'resolved',
				food,
				candidates: [food],
				components: [],
				matchKind: 'explicit_source',
			}
		}
	}
	return {
		status: candidates.length
			? candidates.some(food => Boolean(food.product))
				? 'needs_product'
				: 'needs_form'
			: 'unavailable',
		candidates,
		components: [],
	}
}
