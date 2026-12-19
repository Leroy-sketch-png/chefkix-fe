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
})
