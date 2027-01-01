import catalog from '@/features/graph-explorer/data/ingredientCompletionProfiles.json'
import {
	normalizeIngredientReference,
	parseIngredientReference,
	sourceHasQualifiers,
} from './ingredient-reference'

export type CompletionNutrient = {
	key: string
	label: string
	amount: number | null
	unit: string
	derivation: string
	sourceLabel?: string | null
}
export type CompletionProfile = {
	id: string
	ingredient: string
	title: string
	kind: string
	status: string
	basis: string
	stage:
		| 'source_reported_profile'
		| 'ingredient_input_total'
		| 'process_reference'
	note: string
	source: { url: string; file: string; sha256: string }
	nutrients: CompletionNutrient[]
	sourceNutrients?: Array<{ label: string; value: string; unit: string }>
	components?: Array<{
		name: string
		fdcId: number
		sourceDescription: string
		grams: number
		source: { url: string }
		massEvidence: { kind: string; portionId?: number }
	}>
	inputMassGrams?: number
	finalMassGrams?: number | null
	outputCups?: number
	outputGrams?: number | null
	inputSourceDescription?: string
	attribution?: string
}
export type CompletionSelection = {
	profileId: string
	profilesSha256: string
	scope: string
}
const profiles = catalog.profiles as CompletionProfile[]

export function completionProfilesFor(label: string) {
	const parsed = parseIngredientReference(label)
	return profiles.filter(
		profile =>
			profile.ingredient === parsed.name &&
			sourceHasQualifiers(profile.title, parsed.qualifiers),
	)
}

function scope(label: string, context?: string) {
	return JSON.stringify([normalizeIngredientReference(label), context ?? ''])
}

export function selectCompletionProfile(
	profileId: string,
	label: string,
	context?: string,
): CompletionSelection | undefined {
	if (!completionProfilesFor(label).some(profile => profile.id === profileId))
		return undefined
	return {
		profileId,
		profilesSha256: catalog.profilesSha256,
		scope: scope(label, context),
	}
}

export function resolveCompletionSelection(
	label: string,
	context?: string,
	selection?: CompletionSelection,
) {
	if (
		!selection ||
		selection.profilesSha256 !== catalog.profilesSha256 ||
		selection.scope !== scope(label, context)
	)
		return undefined
	return completionProfilesFor(label).find(
		profile => profile.id === selection.profileId,
	)
}
