import { rankSubstitutionsForPresentation } from '../presentation-ranking'

const candidate = (name: string, notes: string) => ({
	name,
	ratio: null,
	notes,
	confidenceScore: null,
})

describe('presentation-only substitution ranking', () => {
	it('prefers a familiar confirmed ingredient only for a supported cooking job', () => {
		// Synthetic notes test ordering, not interchangeability or safety.
		const items = [
			candidate('sunflower seed butter', 'Useful for baking.'),
			candidate('butter', 'Useful for baking.'),
		]
		const context = {
			stepContext: 'Bake the batter in the oven.',
			pantry: ['sunflower seed butter', 'butter'],
			allergenFlags: [],
		}
		const ranked = rankSubstitutionsForPresentation(items, context)
		expect(ranked.map(row => [row.item.name, row.originalIndex])).toEqual([
			['butter', 1],
			['sunflower seed butter', 0],
		])
		expect(items.map(item => item.name)).toEqual([
			'sunflower seed butter',
			'butter',
		])
		expect(
			rankSubstitutionsForPresentation(items, {
				...context,
				pantry: undefined,
			}).map(row => row.originalIndex),
		).toEqual([0, 1])
		expect(
			rankSubstitutionsForPresentation(items, {
				...context,
				allergenFlags: undefined,
			}).map(row => row.originalIndex),
		).toEqual([0, 1])
		expect(
			rankSubstitutionsForPresentation(items, {
				...context,
				allergenFlags: ['milk'],
			}).map(row => row.originalIndex),
		).toEqual([0, 1])
		expect(
			rankSubstitutionsForPresentation(items, {
				...context,
				stepContext: 'Fry the onions.',
			}).map(row => row.originalIndex),
		).toEqual([0, 1])
	})

	it('does not promote a blocked, reference-only, or negatively described familiar item', () => {
		const other = candidate('sunflower seed butter', 'Useful for baking.')
		const familiar = candidate('butter', 'Not suitable for baking.')
		const context = {
			stepContext: 'Bake the batter.',
			pantry: [other.name, familiar.name],
			allergenFlags: [],
		}
		expect(
			rankSubstitutionsForPresentation([other, familiar], context)[0].item,
		).toBe(other)
		for (const excluded of [
			{ ...familiar, notes: 'Useful for baking.', allergenSafe: false },
			{
				...familiar,
				notes: 'Useful for baking.',
				namedOilOriginScope: 'codex_named_oil' as const,
			},
		]) {
			expect(
				rankSubstitutionsForPresentation([other, excluded], context)[0].item,
			).toBe(other)
		}
	})

	it('matches reviewed Vietnamese names and job notes without changing identities', () => {
		const items = [
			candidate('unlisted sauce', 'Phù hợp khi ninh.'),
			candidate('fish sauce', 'Phù hợp khi ninh.'),
		]
		const ranked = rankSubstitutionsForPresentation(items, {
			stepContext: 'Ninh nước dùng.',
			pantry: ['unlisted sauce', 'fish sauce'],
			allergenFlags: [],
		})
		expect(ranked.map(row => row.item.name)).toEqual([
			'fish sauce',
			'unlisted sauce',
		])
		expect(ranked[0].positiveTechnique).toBe('simmer')
	})

	it('distinguishes finishing off heat from frying using explicit notes', () => {
		// Synthetic candidate notes exercise ranking only. These are not substitution advice.
		const items = [
			candidate('first', 'Useful for frying.'),
			candidate('second', 'Use off heat.'),
		]
		const finish = rankSubstitutionsForPresentation(items, {
			stepContext: 'Off heat: fold in butter, parmesan.',
			pantry: ['first', 'second'],
		})
		const fry = rankSubstitutionsForPresentation(items, {
			stepContext: 'Fry the onions in a pan.',
			pantry: ['first', 'second'],
		})
		expect(finish.map(row => [row.item.name, row.score])).toEqual([
			['second', 11],
			['first', 3],
		])
		expect(fry.map(row => [row.item.name, row.score])).toEqual([
			['first', 11],
			['second', 3],
		])
	})

	it('does not award finishing points for a negative note', () => {
		const ranked = rankSubstitutionsForPresentation(
			[
				candidate('first', 'Not suitable off heat.'),
				candidate('second', 'Use off heat.'),
			],
			{ stepContext: 'Off heat: fold in butter, parmesan.' },
		)
		expect(ranked.map(row => [row.item.name, row.score])).toEqual([
			['second', 8],
			['first', 0],
		])
	})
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
		const bakeReversed = rankSubstitutionsForPresentation(
			[...items].reverse(),
			{
				stepContext: 'Bake the potatoes.',
				pantry: ['coconut oil', 'butter'],
			},
		)
		const fryReversed = rankSubstitutionsForPresentation([...items].reverse(), {
			stepContext: 'Fry the potatoes.',
			pantry: ['coconut oil', 'butter'],
		})

		expect(bake.map(row => row.item.name)).toEqual(['butter', 'coconut oil'])
		expect(fry.map(row => row.item.name)).toEqual(['coconut oil', 'butter'])
		expect(bakeReversed.map(row => row.item.name)).toEqual([
			'butter',
			'coconut oil',
		])
		expect(fryReversed.map(row => row.item.name)).toEqual([
			'coconut oil',
			'butter',
		])
	})

	it('is stable against API order permutations when scores differ and preserves no-signal order', () => {
		const items = [
			candidate('coconut oil', 'Useful for frying.'),
			candidate('butter', 'Useful for baking.'),
		]
		const context = { stepContext: 'Bake the batter in the oven.' }
		const forward = rankSubstitutionsForPresentation(items, context)
		const reverse = rankSubstitutionsForPresentation(
			[...items].reverse(),
			context,
		)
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
		expect(ranked.map(row => row.item.name)).toEqual([
			'butter',
			'baking powder',
		])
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
