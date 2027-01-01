import { appliedRemainingInstructions } from '../applied-remaining-instructions'

const steps = [
	{
		stepNumber: 1,
		description: 'Melt butter.',
		ingredients: [{ name: 'butter' }],
	},
	{
		stepNumber: 2,
		description: 'Add 2 tbsp butter from step 1.',
		ingredients: [{ name: 'butter' }],
	},
	{
		stepNumber: 3,
		description: 'Add salt to a separate bowl.',
		ingredients: [{ name: 'salt' }],
	},
	{
		stepNumber: 4,
		description: 'Add 1 cup butter from step 1.',
		ingredients: [{ name: 'butter' }],
	},
	{
		stepNumber: 5,
		description: 'Add 1 cup butter from step 1.',
		ingredients: [{ name: 'butter' }],
	},
]

const choice = {
	sourceStepNumber: 1,
	original: 'butter',
	substitute: 'vegetable oil',
	amountsByStep: { 2: '3 tablespoons' },
}

it('changes only eligible remaining steps and replaces the old quantity per step', () => {
	const original = JSON.stringify(steps)
	const result = appliedRemainingInstructions({
		steps,
		choice,
		locale: 'en',
		completedStepNumbers: new Set([1, 4]),
	})
	expect(result).toEqual({
		2: 'Add 3 tablespoons vegetable oil from step 1.',
		5: 'Add vegetable oil from step 1. No replacement amount is confirmed for this step.',
	})
	expect(JSON.stringify(steps)).toBe(original)
	// Undo discards this derived overlay; the original instructions remain intact.
	expect(steps[1].description).toBe('Add 2 tbsp butter from step 1.')
})

it('uses reviewed Vietnamese step text and ingredient names when available', () => {
	const result = appliedRemainingInstructions({
		steps: [
			steps[0],
			{
				stepNumber: 2,
				description:
					'Combine tadka with lentils. Add cream and butter. Simmer on lowest heat for 2-4 hours, stirring occasionally.',
				ingredients: [{ name: 'butter' }],
			},
		],
		choice: { ...choice, amountsByStep: {} },
		locale: 'vi',
		completedStepNumbers: new Set([1]),
	})
	expect(result[2]).toContain('Thêm kem và dầu thực vật')
	expect(result[2]).not.toContain('bơ')
})

it('does not rewrite ambiguous quantities, repeated names or separate batches', () => {
	const result = appliedRemainingInstructions({
		steps: [
			steps[0],
			{
				stepNumber: 2,
				description: 'Add 2-3 tbsp butter from step 1.',
				ingredients: [{ name: 'butter' }],
			},
			{
				stepNumber: 3,
				description: 'Add butter, then stir butter.',
				ingredients: [{ name: 'butter' }],
			},
			{
				stepNumber: 4,
				description: 'Add fresh butter.',
				ingredients: [{ name: 'butter' }],
			},
		],
		choice,
		locale: 'en',
		completedStepNumbers: new Set([1]),
	})
	expect(result).toEqual({})
})
