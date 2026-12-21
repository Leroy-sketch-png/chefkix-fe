import {
	choiceAppliesToLaterStep,
	screenedChoiceStepNumbers,
	screenedFillingContinuation,
	screenedFillingInstruction,
} from '../cook-choice-adaptation'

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
		expect(choiceAppliesToLaterStep(2, 2, [{ name: 'Butter' }], 'butter')).toBe(
			false,
		)
		expect(choiceAppliesToLaterStep(3, 2, [{ name: 'Butter' }], 'butter')).toBe(
			false,
		)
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

describe('screened filling continuity', () => {
	const steps = [
		{
			stepNumber: 1,
			title: 'Prepare filling',
			description:
				'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.',
		},
		{
			stepNumber: 2,
			title: 'Fold gyoza',
			description:
				'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
		},
		{
			stepNumber: 3,
			title: 'Pan-fry',
			description:
				'Oil in hot pan, place gyoza flat-side down. Cook 2 min until golden. Add water, cover, steam 5 min. Uncover, cook until water evaporates and bottoms re-crisp.',
		},
	]

	it('carries only the verified adjacent filling and preserves the authored amounts and method', () => {
		expect(
			screenedChoiceStepNumbers(1, 'Ground pork', steps, new Set()),
		).toEqual([1, 2, 3])
		expect(
			screenedChoiceStepNumbers(1, 'Ground pork', steps, new Set([1, 2])),
		).toEqual([3])
		const fold = screenedFillingContinuation(1, 2, steps, 'Ground pork')!
		const pan = screenedFillingContinuation(1, 3, steps, 'Ground pork')!
		expect(
			screenedFillingInstruction(fold, steps[1].description, 'tofu', 'en'),
		).toBe(
			'Use only if the tofu is firm. Place 1 tsp tofu filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
		)
		expect(
			screenedFillingInstruction(pan, steps[2].description, 'tofu', 'en'),
		).toBe(
			'Use only if the tofu is firm. Oil in hot pan, place gyoza with tofu filling flat-side down. Cook 2 min until golden. Add water, cover, steam 5 min. Uncover, cook until water evaporates and bottoms re-crisp.',
		)
		expect(
			screenedFillingInstruction(fold, steps[1].description, 'tofu', 'vi'),
		).toContain('1 thìa cà phê nhân đậu phụ')
		expect(
			screenedFillingInstruction(pan, steps[2].description, 'tofu', 'vi'),
		).toContain('gyoza nhân đậu phụ')
		expect(
			screenedFillingInstruction(pan, steps[2].description, 'tofu', 'vi'),
		).toContain('hấp 5 phút')
	})

	it('does not infer a new batch, unrelated item, skipped step, or ambiguous instruction', () => {
		for (const replacement of [
			{
				...steps[1],
				description: 'Place fresh filling on wrapper. Fold and pleat.',
			},
			{ ...steps[1], description: 'Place filling on wrapper. Fold or pleat.' },
			{ ...steps[1], title: 'Fold wontons' },
		]) {
			const changed = [steps[0], replacement, steps[2]]
			expect(
				screenedFillingContinuation(1, 3, changed, 'Ground pork'),
			).toBeNull()
		}
		expect(
			screenedFillingContinuation(1, 3, [steps[0], steps[2]], 'Ground pork'),
		).toBeNull()
		expect(screenedFillingContinuation(1, 2, steps, 'Chicken')).toBeNull()
		expect(
			screenedFillingInstruction(
				{ kind: 'fold', item: 'gyoza' },
				'Unknown text',
				'tofu',
				'vi',
			),
		).toBeNull()
	})
})
