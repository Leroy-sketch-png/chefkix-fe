import { swapGuidance } from '../swap-guidance'

const cases = [
	[
		'ground pork',
		'firm tofu',
		'Japanese Gyoza',
		'Prepare filling. Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.',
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
	it('offers lime for lemon in an explicitly cold dressing', () => {
		const base = {
			original: 'lemon juice',
			candidate: 'lime juice',
			recipeTitle: 'Cucumber salad',
			step: 'Whisk lemon juice with oil for the dressing.',
			amount: '2',
			unit: 'tbsp',
		}
		expect(swapGuidance({ ...base, locale: 'en' })?.amount).toBe('2 tbsp')
		expect(swapGuidance({ ...base, locale: 'vi' })).toEqual({
			amount: '2 muỗng canh',
			change:
				'Dùng nước cốt chanh xanh theo tỷ lệ 1:1 theo thể tích; hương vị sẽ khác.',
			action: 'Trộn nước cốt chanh xanh vào nước xốt hoặc nước chấm nguội.',
			source:
				'https://therecipecritic.com/wp-content/uploads/2025/05/Substitutions-List-1.pdf',
		})
		for (const step of [
			'Simmer lemon juice for the dressing.',
			'Mix lemon juice into the pickling brine.',
			'Do not whisk lemon juice into the dressing.',
		]) {
			expect(swapGuidance({ ...base, step, locale: 'en' })).toBeNull()
		}
	})

	it('uses the recipe volume for canola when oiling the bánh xèo pan', () => {
		// Vietnamese crispy rice crepes, 4 tbsp cooking oil; step 2.
		const base = {
			original: 'Cooking oil',
			candidate: 'canola oil',
			recipeTitle: 'Vietnamese crispy rice crepes',
			step: 'Heat a lightly oiled skillet. Swirl in a thin layer of batter.',
			amount: '4',
			unit: 'tbsp',
		}
		expect(swapGuidance({ ...base, locale: 'en' })?.amount).toBe('4 tbsp')
		expect(swapGuidance({ ...base, locale: 'vi' })?.amount).toBe('4 muỗng canh')
		expect(swapGuidance({ ...base, locale: 'vi' })?.action).toContain(
			'tráng nhẹ chảo',
		)
		for (const locale of ['en', 'vi']) {
			expect(
				swapGuidance({ ...base, step: 'Mix oil into the dressing.', locale }),
			).toBeNull()
			expect(
				swapGuidance({ ...base, candidate: 'sesame oil', locale }),
			).toBeNull()
			expect(swapGuidance({ ...base, unit: 'g', locale })).toBeNull()
		}
	})

	it('keeps the measured lime volume for the broken-rice dressing', () => {
		// Published editorial recipe, step 3. The ratio is for the dressing,
		// not the pork marinade or pickle brine.
		const base = {
			original: 'lime juice',
			candidate: 'lemon juice',
			recipeTitle: 'Broken rice with grilled pork chop',
			step: 'Grill pork until the center reaches 63°C; rest 3 minutes. Mix remaining fish sauce, sugar, lime juice and 4 tbsp water for dressing. Serve with rice, sliced cucumber and drained pickles.',
			amount: '1',
			unit: 'tbsp',
		}
		expect(swapGuidance({ ...base, locale: 'en' })?.amount).toBe('1 tbsp')
		expect(swapGuidance({ ...base, locale: 'vi' })?.amount).toBe('1 muỗng canh')
		expect(swapGuidance({ ...base, locale: 'vi' })?.change).toContain('1:1')
		expect(
			swapGuidance({
				...base,
				step: 'Simmer lime juice in the marinade.',
				locale: 'en',
			}),
		).toBeNull()
	})

	it('uses the measured volume in the published cucumber lime salad dressing step', () => {
		// Cucumber Lime Ribbon Salad, step 2; 1 tablespoon fresh lime juice.
		const base = {
			original: 'fresh lime juice',
			candidate: 'lemon juice',
			recipeTitle: 'Cucumber Lime Ribbon Salad',
			step: 'Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.',
			amount: '1',
			unit: 'tablespoon',
		}
		expect(swapGuidance({ ...base, locale: 'en' })).toEqual({
			amount: '1 tablespoon',
			change: 'Use lemon juice 1:1; the dressing will taste more lemony.',
			action: 'Whisk lemon juice with the dressing ingredients.',
			source:
				'https://www.thekitchn.com/short-on-limes-try-these-substitutes-202782',
		})
		expect(swapGuidance({ ...base, locale: 'vi' })).toEqual({
			amount: '1 muỗng canh',
			change:
				'Dùng nước cốt chanh vàng theo tỷ lệ 1:1; nước xốt sẽ có vị chanh vàng.',
			action: 'Đánh nước cốt chanh vàng cùng các nguyên liệu nước xốt.',
			source:
				'https://www.thekitchn.com/short-on-limes-try-these-substitutes-202782',
		})
		for (const locale of ['en', 'vi']) {
			for (const step of [
				'Simmer the lime juice and sesame oil.',
				'Do not whisk the lime juice and sesame oil.',
				'Whisk the lime juice with eggs.',
				'Pour the lime juice over the cucumber.',
			]) {
				expect(swapGuidance({ ...base, step, locale })).toBeNull()
			}
			expect(swapGuidance({ ...base, unit: 'g', locale })).toBeNull()
			expect(swapGuidance({ ...base, amount: '1/0', locale })).toBeNull()
			expect(
				swapGuidance({ ...base, candidate: 'lemon zest', locale }),
			).toBeNull()
		}
	})

	it('offers mild table vinegar for a cold lime dressing with the measured amount', () => {
		const base = {
			original: 'fresh lime juice',
			candidate: 'vinegar',
			recipeTitle: 'Cucumber Lime Ribbon Salad',
			step: 'Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.',
			amount: '1',
			unit: 'tablespoon',
		}
		expect(swapGuidance({ ...base, locale: 'en' })).toEqual({
			amount: '1 tablespoon',
			change:
				'Use mild table vinegar 1:1 by volume; it will taste sharper and less citrusy than the juice.',
			action: 'Whisk the vinegar into the cold dressing.',
			source:
				'https://www.ottawapublichealth.ca/en/Public-Health-Topics/resources/Documents/salad_dressing_en.pdf',
		})
		expect(swapGuidance({ ...base, locale: 'vi' })).toEqual({
			amount: '1 muỗng canh',
			change: 'Giấm ăn vị dịu tạo độ chua nhưng không có mùi thơm của chanh.',
			action: 'Khuấy từng ít một vào nước trộn, nếm rồi thêm nếu cần.',
			source:
				'https://www.ottawapublichealth.ca/en/Public-Health-Topics/resources/Documents/salad_dressing_en.pdf',
		})
		for (const step of [
			'Simmer the lime juice and sesame oil.',
			'Whisk the lime juice into pickling brine.',
			'Whisk the lime juice with eggs.',
			'Whisk the lime juice and oil, then preserve in jars.',
		]) {
			expect(swapGuidance({ ...base, step, locale: 'en' })).toBeNull()
		}
		expect(
			swapGuidance({
				...base,
				recipeTitle: 'Pickled Lime Salad',
				locale: 'en',
			}),
		).toBeNull()
	})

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
							? ''
							: ''
						: locale === 'en-US'
							? 'about 1 1/2 cup'
							: 'about 1 1/2 cốc',
				)
			}
		},
	)

	it('conditions the tofu choice on firmness without inventing a measure', () => {
		const base = input(cases[0])
		expect(swapGuidance({ ...base, amount: '200', unit: 'g' })).toEqual({
			amount: '',
			change: 'Use only if the tofu is firm; the filling may be softer.',
			action:
				'If firm, drain and crumble the tofu, then mix with the vegetables and seasonings.',
			source: 'https://www.justonecookbook.com/vegetable-gyoza/',
		})
		expect(
			swapGuidance({ ...base, candidate: 'tofu', amount: '200', unit: 'g' }),
		).toEqual(swapGuidance({ ...base, amount: '200', unit: 'g' }))
		expect(
			swapGuidance({ ...base, candidate: 'tofu', locale: 'vi' })?.change,
		).toBe('Chỉ dùng nếu đậu phụ chắc; nhân có thể mềm hơn.')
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
