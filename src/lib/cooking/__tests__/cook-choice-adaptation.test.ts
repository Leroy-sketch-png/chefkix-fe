import { choiceAppliesToLaterStep } from '../cook-choice-adaptation'

describe('choiceAppliesToLaterStep', () => {
	it('applies an exact unique ingredient to a later dependent step', () => {
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter' }],
				'butter',
				'Add the butter from step 2 to the sauce.',
			),
		).toBe(true)
	})

	it('rejects the source step, fresh batches, aliases, substrings, and ambiguity', () => {
		expect(choiceAppliesToLaterStep(2, 2, [{ name: 'Butter' }], 'butter')).toBe(false)
		expect(choiceAppliesToLaterStep(3, 2, [{ name: 'Butter' }], 'butter')).toBe(false)
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter' }],
				'butter',
				'Return chicken to the pan and add butter.',
			),
		).toBe(false)
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter' }],
				'butter',
				'Return chicken from step 2, then add fresh butter.',
			),
		).toBe(false)
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter' }],
				'butter',
				'Add buttermilk from step 2.',
			),
		).toBe(false)
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter' }],
				'butter',
				'Use butter from step 6.',
			),
		).toBe(false)
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter blend' }],
				'butter',
				'Add the butter from step 2 to the sauce.',
			),
		).toBe(false)
		expect(
			choiceAppliesToLaterStep(
				2,
				4,
				[{ name: 'Butter' }, { name: 'butter' }],
				'butter',
				'Add the butter from step 2 to the sauce.',
			),
		).toBe(false)
	})
})
