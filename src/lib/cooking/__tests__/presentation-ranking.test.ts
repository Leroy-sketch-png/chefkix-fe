import { rankSubstitutionsForPresentation } from '../presentation-ranking'

const candidate = (name: string, notes: string) => ({
	name,
	ratio: null,
	notes,
	confidenceScore: null,
})

describe('presentation-only substitution ranking', () => {
	it('reverses the same pantry candidates when the cooking job reverses', () => {
		const items = [
			candidate('coconut oil', 'Useful for frying.'),
			candidate('butter', 'Useful for baking.'),
		]

		expect(
			rankSubstitutionsForPresentation(items, {
				stepContext: 'Bake the batter in the oven.',
				pantry: ['coconut oil', 'butter'],
			}).map(row => row.item.name),
		).toEqual(['butter', 'coconut oil'])
		expect(
			rankSubstitutionsForPresentation(items, {
				stepContext: 'Fry the onions in a pan.',
				pantry: ['coconut oil', 'butter'],
			}).map(row => row.item.name),
		).toEqual(['coconut oil', 'butter'])
	})

	it('reverses only on the explicit technique cue with identical pantry and notes', () => {
		const items = [
			candidate('coconut oil', 'Useful for frying.'),
			candidate('butter', 'Useful for baking.'),
		]
		const bake = rankSubstitutionsForPresentation(items, {
			stepContext: 'Bake the potatoes.',
			pantry: ['coconut oil', 'butter'],
		})
		const fry = rankSubstitutionsForPresentation(items, {
			stepContext: 'Fry the potatoes.',
			pantry: ['coconut oil', 'butter'],
		})
		const bakeReversed = rankSubstitutionsForPresentation([...items].reverse(), {
			stepContext: 'Bake the potatoes.',
			pantry: ['coconut oil', 'butter'],
		})
		const fryReversed = rankSubstitutionsForPresentation([...items].reverse(), {
			stepContext: 'Fry the potatoes.',
			pantry: ['coconut oil', 'butter'],
		})

		expect(bake.map(row => row.item.name)).toEqual(['butter', 'coconut oil'])
		expect(fry.map(row => row.item.name)).toEqual(['coconut oil', 'butter'])
		expect(bakeReversed.map(row => row.item.name)).toEqual(['butter', 'coconut oil'])
		expect(fryReversed.map(row => row.item.name)).toEqual(['coconut oil', 'butter'])
	})

	it('is stable against API order permutations when scores differ and preserves no-signal order', () => {
		const items = [
			candidate('coconut oil', 'Useful for frying.'),
			candidate('butter', 'Useful for baking.'),
		]
		const context = { stepContext: 'Bake the batter in the oven.' }
		const forward = rankSubstitutionsForPresentation(items, context)
		const reverse = rankSubstitutionsForPresentation([...items].reverse(), context)
		expect(forward.map(row => row.item.name)).toEqual(['butter', 'coconut oil'])
		expect(reverse.map(row => row.item.name)).toEqual(['butter', 'coconut oil'])
		expect(
			rankSubstitutionsForPresentation(
				[candidate('first', ''), candidate('second', '')],
				{},
			).map(row => row.item.name),
		).toEqual(['first', 'second'])
	})

	it('does not treat contraindicated English or Vietnamese job notes as positive evidence', () => {
		const items = [
			candidate('oil', 'Not suitable for frying.'),
			candidate('butter', 'Phù hợp để chiên.'),
		]
		expect(
			rankSubstitutionsForPresentation(items, {
				stepContext: 'Fry the onions in a pan.',
			}).map(row => row.item.name),
		).toEqual(['butter', 'oil'])
	})

	it('does not treat a named baking powder or generic step overlap as technique evidence', () => {
		const items = [
			candidate('baking powder', 'A leavening ingredient.'),
			candidate('butter', 'Useful for baking.'),
		]
		const ranked = rankSubstitutionsForPresentation(items, {
			stepContext: 'Bake the batter in the oven.',
		})
		expect(ranked.map(row => row.item.name)).toEqual(['butter', 'baking powder'])
		expect(ranked[0].positiveTechnique).toBe('bake')
		expect(ranked[1].positiveTechnique).toBeUndefined()
	})

	it('does not let a negative candidate note regain score through raw cue overlap', () => {
		const ranked = rankSubstitutionsForPresentation(
			[
				candidate('oil', 'Not suitable for frying.'),
				candidate('salt', 'Use for seasoning.'),
			],
			{ stepContext: 'Fry the onions in a pan.' },
		)
		expect(ranked[0].item.name).toBe('oil')
		expect(ranked[0].score).toBe(0)
		expect(ranked[0].positiveTechnique).toBeUndefined()
	})
})
