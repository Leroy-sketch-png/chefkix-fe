import { stepIngredientMeasure } from '../step-ingredient-measure'

describe('stepIngredientMeasure partial-use guard', () => {
	it('uses an explicit English step amount instead of the recipe total', () => {
		expect(
			stepIngredientMeasure(
				{ name: 'lime juice', quantity: '4', unit: 'tbsp' },
				[
					{
						stepNumber: 2,
						description: 'Add 1 tbsp lime juice to the dressing.',
					},
				],
				2,
			),
		).toEqual({ quantity: '1', unit: 'tbsp' })
	})

	it('does not turn English or Vietnamese fractions into a full amount', () => {
		const ingredient = { name: 'lime juice', quantity: '4', unit: 'tbsp' }
		expect(
			stepIngredientMeasure(
				ingredient,
				[
					{
						stepNumber: 2,
						description: 'Add half of the lime juice to the dressing.',
					},
				],
				2,
			),
		).toBeNull()
		expect(
			stepIngredientMeasure(
				ingredient,
				[
					{
						stepNumber: 2,
						description: 'Cho một nửa nước cốt chanh vào phần sốt.',
					},
				],
				2,
			),
		).toBeNull()
	})

	it('rejects divided prose but keeps the existing unqualified salad total', () => {
		expect(
			stepIngredientMeasure(
				{ name: 'lime juice', quantity: '4', unit: 'tbsp' },
				[
					{
						stepNumber: 2,
						description:
							'Add lime juice, divided between the dressing and garnish.',
					},
				],
				2,
			),
		).toBeNull()
		expect(
			stepIngredientMeasure(
				{ name: 'fresh lime juice', quantity: '1', unit: 'tablespoon' },
				[
					{
						stepNumber: 2,
						description: 'Whisk the lime juice, sesame oil and honey.',
					},
				],
				2,
			),
		).toEqual({ quantity: '1', unit: 'tablespoon' })
	})
})
