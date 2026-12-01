import type { IngredientSubstitution } from '@/lib/types/search'

export type CulinaryUse = NonNullable<
	IngredientSubstitution['culinaryUses']
>[number]

export function partitionSavedSubstitutions(
	entries: IngredientSubstitution[],
	use: CulinaryUse | 'OTHER',
) {
	const matchesUse = (entry: IngredientSubstitution) =>
		use !== 'OTHER' && entry.culinaryUses?.includes(use) === true

	return {
		matching: entries.filter(matchesUse),
		unclassified: entries.filter(entry => !entry.culinaryUses?.length),
		taggedForOtherUses: entries.filter(
			entry => !!entry.culinaryUses?.length && !matchesUse(entry),
		),
	}
}
