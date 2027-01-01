import {
	recipeGroundedDiscovery,
	recipeModelCandidates,
	validatedSwapCandidates,
} from '../recipe-grounded-discovery'

describe('recipe-grounded discovery', () => {
	it('keeps step-matched graph options and marks only exact confirmed pantry matches', () => {
		const result = recipeGroundedDiscovery(
			[
				{
					alternative: 'fresh lime juice',
					context: 'Use for a mixed dressing.',
					ratio: null,
				},
				{
					alternative: 'water',
					context: 'Use for soup.',
					ratio: null,
				},
			],
			{
				stepContext: 'Mix the dressing with lemon juice.',
				pantry: ['fresh lime juice'],
				locale: 'en',
			},
		)

		expect(result).toHaveLength(1)
		expect(result[0]).toMatchObject({
			name: 'fresh lime juice',
			screenedPantry: true,
			source: 'knowledge_graph',
		})
	})

	it('does not expose unrelated graph relations or duplicate candidates', () => {
		const result = recipeGroundedDiscovery(
			[
				{ alternative: 'oil', context: 'For frying.', ratio: null },
				{ alternative: 'oil', context: 'For frying.', ratio: null },
			],
			{ stepContext: 'Whisk the dressing.', pantry: [], locale: 'en' },
		)
		expect(result).toEqual([])
	})

	it('does not mark a pantry-only candidate as screened or admit it as a substitution', () => {
		const result = recipeGroundedDiscovery(
			[{ alternative: 'water', context: 'Use for soup.', ratio: null }],
			{
				stepContext: 'Whisk lime juice, sesame oil and honey for the dressing.',
				pantry: ['water'],
				locale: 'en',
			},
		)

		expect(result).toEqual([])
	})

	it('blocks an explicit role conflict even when the candidate shares a generic mix cue', () => {
		const result = recipeGroundedDiscovery(
			[
				{
					alternative: 'water',
					context: 'Mix into soup broth.',
					ratio: null,
				},
			],
			{
				stepContext: 'Mix the dressing with lime juice.',
				pantry: ['water'],
				locale: 'en',
			},
		)

		expect(result).toEqual([])
	})

	it('deduplicates after ranking so a compatible later relation survives a neutral first relation', () => {
		const result = recipeGroundedDiscovery(
			[
				{
					alternative: 'soy sauce',
					context: 'General seasoning.',
					ratio: null,
				},
				{
					alternative: 'soy sauce',
					context: 'Use to season simmering broth.',
					ratio: null,
				},
			],
			{
				stepContext: 'Season the simmering broth with fish sauce.',
				pantry: ['soy sauce'],
				locale: 'vi',
			},
		)

		expect(result).toHaveLength(1)
		expect(result[0]).toMatchObject({
			name: 'soy sauce',
			notes: 'Use to season simmering broth.',
			screenedPantry: true,
		})
	})

	it('leaves neutral graph candidates to the independent AI path', () => {
		const result = recipeGroundedDiscovery(
			[{ alternative: 'salt', context: 'General seasoning.', ratio: null }],
			{
				stepContext: 'Season the dish.',
				pantry: ['salt'],
				locale: 'en',
			},
		)

		expect(result).toEqual([])
	})

	it('builds the AI slate from graph alternative/context fields, including neutral rows', () => {
		expect(
			recipeModelCandidates(
				[{ alternative: 'salt', context: 'General seasoning.', ratio: null }],
				{ stepContext: 'Season the dish.', pantry: [], locale: 'en' },
			),
		).toEqual([
			{
				name: 'salt',
				notes: 'General seasoning.',
				ratio: null,
				confidenceScore: null,
				source: 'knowledge_graph',
			},
		])
	})

	it('uses only reviewed form-aware guidance when the graph has no rows', () => {
		const result = validatedSwapCandidates('fresh lime juice', {
			stepContext:
				'Whisk fresh lime juice, sesame oil, honey and salt in a small cup until blended.',
			recipeTitle: 'Cucumber Lime Ribbon Salad',
			locale: 'en',
			quantity: '1',
			unit: 'tablespoon',
		})

		expect(result.map(item => item.name)).toEqual(['lemon juice', 'vinegar'])
		expect(result.every(item => item.ratio === null)).toBe(true)
		expect(result.every(item => item.notes.includes('1'))).toBe(true)

		const lemonResult = validatedSwapCandidates('lemon juice', {
			stepContext:
				'Whisk lemon juice, olive oil, honey and salt for the dressing.',
			recipeTitle: 'Citrus Salad',
			locale: 'en',
			quantity: '1',
			unit: 'tablespoon',
		})
		expect(lemonResult.map(item => item.name)).toContain('vinegar')
	})

	it('keeps milk peers in the measured bechamel slate without asserting label safety', () => {
		const result = validatedSwapCandidates('milk', {
			stepContext:
				'Đun chảy bơ, đánh bột mì vào, từ từ thêm sữa ấm. Nấu đến khi đặc.',
			recipeTitle: 'Moussaka Hy Lạp',
			locale: 'vi',
			quantity: '500',
			unit: 'ml',
		})

		expect(result.map(item => item.name)).toEqual([
			'soy milk',
			'rice milk',
			'oat milk',
		])
		expect(result.every(item => item.notes.includes('500 ml'))).toBe(true)
		expect(result.every(item => item.notes.includes('nhãn'))).toBe(true)
	})

	it('returns no fallback candidate for an unsupported or ambiguous step', () => {
		expect(
			validatedSwapCandidates('lime juice', {
				stepContext: 'Use any citrus or skip it if desired.',
				recipeTitle: 'Cucumber salad',
				locale: 'en',
			}),
		).toEqual([])
	})
})
