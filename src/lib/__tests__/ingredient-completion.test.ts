import catalog from '@/features/graph-explorer/data/ingredientCompletionProfiles.json'
import {
	completionProfilesFor,
	resolveCompletionSelection,
	selectCompletionProfile,
} from '../ingredient-completion'

it('offers specific source profiles for all nine remaining canonical ingredients', () => {
	const names = new Set(catalog.profiles.map(profile => profile.ingredient))
	expect(names.size).toBe(9)
	expect(catalog.profiles).toHaveLength(13)
	for (const name of names)
		expect(completionProfilesFor(name).length).toBeGreaterThan(0)
	expect(catalog.profiles.every(profile => profile.fdcId === null)).toBe(true)
})

it('requires explicit selection bound to ingredient, context and profile version', () => {
	const profile = completionProfilesFor('flax eggs')[0]
	expect(resolveCompletionSelection('flax eggs')).toBeUndefined()
	const selection = selectCompletionProfile(
		profile.id,
		'flax eggs',
		'recipe A',
	)!
	expect(
		resolveCompletionSelection('flax eggs', 'recipe A', selection)?.id,
	).toBe(profile.id)
	expect(
		resolveCompletionSelection('flax eggs', 'recipe B', selection),
	).toBeUndefined()
	expect(
		resolveCompletionSelection('chia eggs', 'recipe A', selection),
	).toBeUndefined()
	expect(
		resolveCompletionSelection('flax eggs', 'recipe A', {
			...selection,
			profilesSha256: 'wrong',
		}),
	).toBeUndefined()
	expect(selectCompletionProfile(profile.id, 'oat cream')).toBeUndefined()
})

it('rejects incompatible forms and extra components instead of inheriting a profile', () => {
	expect(completionProfilesFor('roasted thai basil')).toEqual([])
	expect(completionProfilesFor('cashew cream + sugar')).toEqual([])
	expect(completionProfilesFor('basil')).toEqual([])
})

it('keeps ingredient-input totals and unresolved processes outside reported food profiles', () => {
	const flax = completionProfilesFor('flax eggs')[0]
	expect(flax.stage).toBe('ingredient_input_total')
	expect(flax.finalMassGrams).toBeNull()
	expect(flax.components?.map(row => row.grams)).toEqual([7, 45])
	const reduced = completionProfilesFor('tomato sauce (reduced)')[0]
	expect(reduced.stage).toBe('process_reference')
	expect(reduced.outputGrams).toBeNull()
	expect(reduced.nutrients).toEqual([])
})
