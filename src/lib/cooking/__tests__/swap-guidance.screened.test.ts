import { swapGuidance } from '../swap-guidance'

const cases = [
	[
		'ground pork',
		'firm tofu',
		'Japanese Gyoza',
		'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.',
	],
	[
		'butter',
		'coconut oil',
		'Banana Bread',
		'Melted butter, sugar, eggs, mashed banana.',
	],
	[
		'lime juice',
		'lemon juice',
		'Cucumber Salad',
		'Whisk lime juice and olive oil for the dressing.',
	],
	[
		'mayonnaise',
		'plain yogurt',
		'Potato Salad',
		'Fold mayonnaise into the salad.',
	],
	[
		'mayonnaise',
		'plain Greek yogurt',
		'Herb Dressing',
		'Whisk mayonnaise into the dressing.',
	],
	[
		'mayonnaise',
		'sour cream',
		'Herb Dressing',
		'Whisk mayonnaise into the dressing.',
	],
	[
		'sour cream',
		'plain Greek yogurt',
		'Cucumber Dip',
		'Stir sour cream into the dip.',
	],
	[
		'sour cream',
		'plain yogurt',
		'Cucumber Dip',
		'Stir sour cream into the dip.',
	],
	[
		'fresh chives',
		'green onion tops',
		'Potato Soup',
		'Sprinkle chopped fresh chives over the soup.',
	],
	[
		'chives',
		'chopped green onion tops',
		'Potato Soup',
		'Sprinkle finely chopped chives over the soup.',
	],
	[
		'chicken broth',
		'vegetable broth',
		'Lentil Soup',
		'Add chicken broth to the pot.',
	],
	[
		'half-and-half',
		'evaporated milk',
		'Corn Chowder',
		'Stir half-and-half into the chowder.',
	],
	[
		'half and half',
		'undiluted evaporated milk',
		'Corn Soup',
		'Add half and half to the soup.',
	],
] as const

const input = (row: (typeof cases)[number], locale = 'en') => ({
	original: row[0],
	candidate: row[1],
	recipeTitle: row[2],
	step: row[3],
	amount: 'about 1 1/2',
	unit: 'cup',
	locale,
})

describe('swapGuidance for screened Cook Now jobs', () => {
	it.each(cases)(
		'gives concrete EN and VI guidance for %s -> %s in %s',
		(...row) => {
			for (const locale of ['en-US', 'vi-VN']) {
				const guidance = swapGuidance(
					input(row as unknown as (typeof cases)[number], locale),
				)
				expect(guidance).not.toBeNull()
				expect(guidance?.change.length).toBeGreaterThan(8)
				expect(guidance?.action.length).toBeGreaterThan(8)
				expect(guidance?.amount).toBe(
					row[0] === 'ground pork'
						? locale === 'en-US'
							? '1 tsp combined filling per wrapper'
							: '1 muỗng cà phê nhân trộn mỗi vỏ'
						: locale === 'en-US'
							? 'about 1 1/2 cup'
							: 'about 1 1/2 cốc',
				)
			}
		},
	)

	it('conditions the actual tofu choice on firmness and measures combined filling, not tofu', () => {
		const base = input(cases[0])
		expect(swapGuidance({ ...base, amount: '200', unit: 'g' })).toEqual({
			amount: '1 tsp combined filling per wrapper',
			change: 'Use firm tofu only. The filling will be softer.',
			action:
				'Drain and crumble the tofu, then mix with the vegetables and seasonings.',
		})
		expect(
			swapGuidance({ ...base, candidate: 'tofu', amount: '200', unit: 'g' }),
		).toEqual(swapGuidance({ ...base, amount: '200', unit: 'g' }))
		expect(
			swapGuidance({ ...base, candidate: 'tofu', locale: 'vi' })?.change,
		).toBe('Chỉ dùng đậu phụ cứng. Nhân sẽ mềm hơn.')
		expect(swapGuidance({ ...base, candidate: 'silken tofu' })).toBeNull()
	})

	it('preserves measured units and refuses ungrounded conversions', () => {
		const base = input(cases[10])
		expect(swapGuidance({ ...base, amount: '2', unit: 'tbsp' })?.amount).toBe(
			'2 tbsp',
		)
		expect(
			swapGuidance({ ...base, amount: '2', unit: 'tbsp', locale: 'vi' })
				?.amount,
		).toBe('2 muỗng canh')
		for (const [amount, unit] of [
			['115', 'g'],
			['2', ''],
			['', 'cup'],
			['1/0', 'cup'],
			['0', 'cup'],
			['2 cans', 'cup'],
		]) {
			expect(swapGuidance({ ...base, amount, unit })).toBeNull()
		}
	})

	it.each([
		['Do not fold mayonnaise into the salad.', 'Potato Salad'],
		['Fold mayonnaise into the salad if needed.', 'Potato Salad'],
		['The salad already has mayonnaise.', 'Potato Salad'],
		['Bake mayonnaise into the salad.', 'Potato Salad'],
		['Fold mayonnaise into the salad.', 'Cake'],
		['Fold mayonnaise into the salad with plain yogurt.', 'Potato Salad'],
	])('withholds ambiguous or wrong-job guidance: %s', (step, recipeTitle) => {
		expect(swapGuidance({ ...input(cases[3]), step, recipeTitle })).toBeNull()
	})

	it('does not infer another form, direction, job or language', () => {
		expect(
			swapGuidance({
				...input(cases[1]),
				step: 'Cream butter and sugar into the batter.',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...input(cases[2]),
				step: 'Simmer lime juice for the dressing.',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...input(cases[8]),
				step: 'Sprinkle dried chives over the soup.',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...input(cases[10]),
				step: 'Reduce chicken broth to a glaze.',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...input(cases[11]),
				step: 'Whip half-and-half into the soup.',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...input(cases[11]),
				candidate: 'sweetened condensed milk',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...input(cases[2]),
				original: 'lemon juice',
				candidate: 'lime juice',
			}),
		).toBeNull()
		expect(swapGuidance({ ...input(cases[2]), locale: 'fr' })).toBeNull()
	})
})
