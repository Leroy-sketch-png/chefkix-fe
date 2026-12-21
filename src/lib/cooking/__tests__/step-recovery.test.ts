import {
	collectRecoveryIngredients,
	parseRecoveryPantry,
	parseRecoveryProposal,
	validRecoveryContext,
} from '../step-recovery'

const context = {
	recipeId: 'recipe',
	sessionId: 'session',
	currentIndex: 0,
	steps: [
		{ step_index: 0, instruction: 'Mix.' },
		{ step_index: 1, instruction: 'Add salt.' },
	],
	ingredients: ['salt'],
	allergenFlags: [],
}

it('collects only declared recipe and step ingredients without losing identity', () => {
	expect(
		collectRecoveryIngredients(
			[{ name: ' Salt ' }],
			[{ ingredients: [{ name: 'salt' }, { name: 'Olive oil' }] }],
		),
	).toEqual(['Salt', 'Olive oil'])
	expect(
		collectRecoveryIngredients(undefined, [
			{ ingredients: [{ name: 'Water' }] },
		]),
	).toEqual(['Water'])
})

it('rejects out-of-contract context instead of truncating it', () => {
	expect(validRecoveryContext(context)).toBe(true)
	expect(validRecoveryContext({ ...context, ingredients: [] })).toBe(false)
	expect(
		validRecoveryContext({ ...context, ingredients: ['x'.repeat(201)] }),
	).toBe(false)
	expect(
		validRecoveryContext({
			...context,
			allergenFlags: Array(101).fill('milk'),
		}),
	).toBe(false)
	expect(
		validRecoveryContext({
			...context,
			steps: [{ step_index: 1, instruction: 'Mix.' }],
		}),
	).toBe(false)
	expect(
		validRecoveryContext({
			...context,
			steps: [{ step_index: 0, instruction: 'x'.repeat(1201) }],
		}),
	).toBe(false)
	expect(
		validRecoveryContext({
			...context,
			steps: Array.from({ length: 41 }, (_, step_index) => ({
				step_index,
				instruction: 'Mix.',
			})),
		}),
	).toBe(false)
})

it('enforces pantry and proposal limits and ordered future indices', () => {
	expect(
		parseRecoveryPantry(
			Array.from({ length: 60 }, (_, i) => `item${i}`).join(','),
		),
	).toHaveLength(60)
	expect(parseRecoveryPantry('x'.repeat(201))).toBeNull()
	expect(parseRecoveryPantry('Water, water')).toBeNull()
	const proposal = {
		status: 'proposed',
		proposal: {
			summary: 'Adjust',
			steps: [
				{ step_index: 2, instruction: 'Stir.' },
				{ step_index: 1, instruction: 'Mix.' },
			],
		},
	}
	expect(parseRecoveryProposal(proposal, 0, 3, new Set())).toBeNull()
})
