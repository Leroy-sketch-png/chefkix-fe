import { deriveSwapGuidance } from '../swap-guidance'

describe('deriveSwapGuidance', () => {
	it('uses edible mass and doneness rather than copying a breast timer', () => {
		const input = {
			original: 'chicken breast', replacement: 'chicken thigh',
			step: 'Grill 6 min per side.', quantity: 400, unit: 'g', locale: 'vi',
		}
		const result = deriveSwapGuidance(input)
		expect(result?.amount).toBe('400 g')
		expect(result?.action).toContain('lọc xương')
		expect(result?.action).toContain('74°C')
		expect(result?.action).not.toContain('6 min')
		for (const change of [{ unit: 'cup' }, { step: 'Reheat grilled chicken' }, { replacement: 'tofu' }]) {
			expect(deriveSwapGuidance({ ...input, ...change })).toBeNull()
		}
	})
	it('derives a source-backed melted butter to coconut oil baking instruction in English', () => {
		expect(
			deriveSwapGuidance({
				original: 'butter',
				replacement: 'coconut oil',
				step: 'Melt the butter and whisk it into the cake batter.',
				quantity: 2,
				unit: 'tablespoons',
				locale: 'en',
			}),
		).toEqual({
			amount: '2 tablespoons',
			change:
				'Coconut oil can replace butter 1:1 in baking, with slight flavor and texture differences.',
			action: 'Melt the coconut oil, then mix it in at the butter step.',
			source:
				'https://www.kingarthurbaking.com/blog/2018/05/10/how-to-bake-dairy-free',
		})
	})

	it('localizes the same exact-form guidance in Vietnamese', () => {
		const result = deriveSwapGuidance({
			original: 'butter',
			replacement: 'coconut oil',
			step: 'Trộn bơ vào bột bánh rồi nướng.',
			quantity: '1/2',
			unit: 'cup',
			locale: 'vi',
		})
		expect(result?.amount).toBe('1/2 cốc')
		expect(result?.change).toContain('hương vị và kết cấu')
		expect(result?.action).toContain('Cho dầu dừa')
	})

	it('supports a 1:1 lemon juice to lime juice dressing substitution', () => {
		const result = deriveSwapGuidance({
			original: 'lemon juice',
			replacement: 'lime juice',
			step: 'Whisk the lemon juice into the salad dressing.',
			quantity: '2',
			unit: 'tsp',
			locale: 'en-US',
		})
		expect(result?.amount).toBe('2 teaspoons')
		expect(result?.change).toContain('1:1')
		expect(result?.source).toBe(
			'https://www.thekitchn.com/the-8-best-lemon-substitutes-23023167',
		)
	})

	it('supports the cited reverse lime-to-lemon direction', () => {
		const result = deriveSwapGuidance({
			original: 'lime juice',
			replacement: 'lemon juice',
			step: 'Whisk the lime juice into the vinaigrette.',
			quantity: 1,
			unit: 'tablespoon',
			locale: 'en',
		})
		expect(result?.change).toContain('distinct lemon flavor')
		expect(result?.source).toBe(
			'https://www.thekitchn.com/short-on-limes-try-these-substitutes-202782',
		)
	})

	it('keeps the measured cornbread oil case narrow', () => {
		const result = deriveSwapGuidance({
			original: 'butter',
			replacement: 'vegetable oil',
			step: 'Whisk the melted butter into the cornbread mixture.',
			quantity: '57',
			unit: 'g',
			locale: 'en',
		})
		expect(result?.amount).toBe('50 g')
		expect(result?.change).toContain('50 g vegetable oil')
	})

	it('uses a concise step plus recipe title only as baking-job evidence', () => {
		const result = deriveSwapGuidance({
			original: 'butter',
			replacement: 'coconut oil',
			step: 'Melted butter, sugar, eggs, mashed banana.',
			recipeTitle: 'Banana Bread',
			quantity: 115,
			unit: 'g',
			locale: 'en',
		})
		expect(result?.amount).toBe('115 g')
	})

	it.each([
		['Fry onions in butter.', 'Bread'],
		['Fry onions in butter for the cake batter.', 'Bread'],
		['Do not melt butter into the batter.', 'Bread'],
		["Don't melt butter into the batter.", 'Bread'],
		['Không đun chảy bơ vào bột bánh.', 'Bánh mì'],
		['Đừng đun chảy bơ vào bột bánh.', 'Bánh mì'],
		['Chiên hành với bơ.', 'Bánh mì'],
		['Set aside the butter.', 'Bread'],
	])('does not infer a baking action from %s under %s', (step, recipeTitle) => {
		expect(
			deriveSwapGuidance({
				original: 'butter',
				replacement: 'coconut oil',
				step,
				recipeTitle,
				quantity: 2,
				unit: 'tablespoons',
				locale: 'en',
			}),
		).toBeNull()
	})

	it.each([
		[1, 'ounce', '1 ounce'],
		[2, 'ounces', '2 ounces'],
	] as const)(
		'formats %s %s without an invalid unit label',
		(quantity, unit, amount) => {
			expect(
				deriveSwapGuidance({
					original: 'butter',
					replacement: 'coconut oil',
					step: 'Melt butter into the cake batter.',
					quantity,
					unit,
					locale: 'en',
				})?.amount,
			).toBe(amount)
		},
	)

	it('abstains on wrong jobs, ambiguous instructions, altered forms, and unsafe quantities', () => {
		const base = {
			original: 'butter',
			replacement: 'coconut oil',
			quantity: 2,
			unit: 'tablespoons',
			locale: 'en',
		} as const
		expect(
			deriveSwapGuidance({ ...base, step: 'Fry the onions in butter.' }),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				step: 'If available, bake the butter into the cake.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				original: 'salted butter',
				step: 'Bake the butter into the cake.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				quantity: '2 tablespoons' as never,
				step: 'Bake the butter into the cake.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				quantity: 2,
				unit: null,
				step: 'Bake the butter into the cake.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				step: 'Bake the butter and coconut oil into the cake.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				step: 'Cream the butter and sugar until fluffy.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				step: 'Melt the butter, then chill the pastry.',
			}),
		).toBeNull()
		expect(
			deriveSwapGuidance({
				...base,
				step: 'Melted butter, sugar, eggs, mashed banana.',
				recipeTitle: 'Banana Bread or Muffins',
			}),
		).toBeNull()
	})

	it('can provide job guidance without inventing an amount when no amount was sourced', () => {
		const result = deriveSwapGuidance({
			original: 'lemon juice',
			replacement: 'lime juice',
			step: 'Whisk the lemon juice into the dressing.',
			locale: 'en',
		})
		expect(result?.amount).toBeNull()
		expect(result?.action).toBe(
			'Whisk the lime juice with the dressing ingredients at the lemon-juice step.',
		)
	})
})
