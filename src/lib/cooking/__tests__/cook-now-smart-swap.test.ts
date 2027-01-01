import { confirmedPantryName } from '../confirmed-pantry-names'
import { stepIngredientMeasure } from '../step-ingredient-measure'
import { swapGuidance } from '../swap-guidance'
import { reviewedCurrentCitrusInstruction } from '../applied-remaining-instructions'

it('maps complete Vietnamese pantry names without inferring forms', () => {
	expect(confirmedPantryName('sữa chua không đường')).toBe('plain yogurt')
	expect(confirmedPantryName('nước cốt chanh vàng')).toBe('lemon juice')
	expect(confirmedPantryName('dầu dừa')).toBe('coconut oil')
	expect(confirmedPantryName('đậu phụ')).toBe('tofu')
	expect(confirmedPantryName('đậu hũ')).toBe('tofu')
	expect(confirmedPantryName('đậu hủ')).toBe('tofu')
	expect(confirmedPantryName('nước chanh')).toBeNull()
	expect(typeof confirmedPantryName('constructor')).toBe('string')
	expect(confirmedPantryName('đậu phụ cứng')).toBe('firm tofu')
	expect(confirmedPantryName('sữa chua đặc không rõ loại')).toBeNull()
})

it('carries the salad step measure and Vietnamese input into reviewed guidance', () => {
	const ingredient = {
		name: 'fresh lime juice',
		quantity: '1',
		unit: 'tablespoon',
	}
	const steps = [
		{
			stepNumber: 1,
			description:
				'Wash the cucumber, trim the ends and peel it lengthwise into thin ribbons.',
		},
		{
			stepNumber: 2,
			description:
				'Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.',
		},
	]
	const measure = stepIngredientMeasure(ingredient, steps, 2)
	expect(measure).toEqual({ quantity: '1', unit: 'tablespoon' })
	const guidance = swapGuidance({
		original: ingredient.name,
		candidate: confirmedPantryName('nước cốt chanh vàng')!,
		step: steps[1].description,
		recipeTitle: 'Cucumber Lime Ribbon Salad',
		amount: String(measure?.quantity),
		unit: measure?.unit ?? '',
		locale: 'vi',
	})
	expect(guidance?.amount).toBe('1 muỗng canh')
	expect(guidance?.action).toContain('nước cốt chanh vàng')
	expect(
		reviewedCurrentCitrusInstruction(
			steps[1].description,
			'en',
			ingredient.name,
			'lemon juice',
		),
	).toBe(
		'Whisk the lemon juice, sesame oil, honey and salt in a small cup until blended.',
	)
	expect(
		reviewedCurrentCitrusInstruction(
			'Đánh nước cốt chanh, dầu mè, mật ong và muối trong một cốc nhỏ đến khi hòa quyện.',
			'vi',
			ingredient.name,
			'lemon juice',
		),
	).toBe(
		'Khuấy đều nước cốt chanh vàng, dầu mè, mật ong và muối trong một cốc nhỏ đến khi hòa quyện.',
	)
})

it('uses the reviewed cold-dressing guidance before adapting vinegar in EN and VI', () => {
	const english = 'Whisk fresh lime juice, sesame oil and honey in a small cup.'
	const vietnamese = 'Đánh nước cốt chanh, dầu mè và mật ong trong một cốc nhỏ.'
	expect(
		reviewedCurrentCitrusInstruction(
			english,
			'en',
			'fresh lime juice',
			'culinary vinegar',
			{
				recipeTitle: 'Cucumber Lime Ribbon Salad',
				step: english,
				amount: '1',
				unit: 'tbsp',
			},
		),
	).toBe('Whisk culinary vinegar, sesame oil and honey in a small cup.')
	expect(
		reviewedCurrentCitrusInstruction(
			vietnamese,
			'vi',
			'fresh lime juice',
			'vinegar',
			{
				recipeTitle: 'Salad dressing',
				step: vietnamese,
				amount: '1',
				unit: 'tbsp',
			},
		),
	).toBeNull()
	expect(
		reviewedCurrentCitrusInstruction(
			'Khuấy nước cốt chanh, dầu mè và mật ong trong một cốc nhỏ.',
			'vi',
			'fresh lime juice',
			'vinegar',
			{
				recipeTitle: 'Cucumber Lime Ribbon Salad',
				step: 'Whisk fresh lime juice, sesame oil and honey in a small cup.',
				amount: '1',
				unit: 'tbsp',
			},
		),
	).toBe('Khuấy giấm ăn, dầu mè và mật ong trong một cốc nhỏ.')
	expect(
		reviewedCurrentCitrusInstruction(
			'Boil fresh lime juice with sugar.',
			'en',
			'fresh lime juice',
			'vinegar',
			{
				recipeTitle: 'Salad dressing',
				step: 'Boil fresh lime juice with sugar.',
				amount: '1',
				unit: 'tbsp',
			},
		),
	).toBeNull()
	expect(
		reviewedCurrentCitrusInstruction(
			english,
			'en',
			'fresh lime juice',
			'vinegar',
		),
	).toBeNull()
})

it('does not assign a batch total to a split or partial step', () => {
	const oil = { name: 'Cooking oil', quantity: '4', unit: 'tbsp' }
	expect(
		stepIngredientMeasure(
			oil,
			[
				{ stepNumber: 1, description: 'Add cooking oil to the batter.' },
				{
					stepNumber: 2,
					description: 'Use remaining cooking oil to grease the pan.',
				},
			],
			2,
		),
	).toBeNull()
	expect(
		stepIngredientMeasure(
			oil,
			[{ stepNumber: 2, description: 'Add some cooking oil to the pan.' }],
			2,
		),
	).toBeNull()
	expect(
		stepIngredientMeasure(
			{ name: 'fresh lime juice', quantity: '1', unit: 'tablespoon' },
			[
				{
					stepNumber: 2,
					description: 'Whisk bottled lime juice into the dressing.',
				},
			],
			2,
		),
	).toBeNull()
	expect(
		stepIngredientMeasure(
			{ name: 'butter', quantity: '1', unit: 'cup' },
			[
				{
					stepNumber: 2,
					description: 'Mix the batter.',
					ingredients: [{ name: 'butter', quantity: '1/4', unit: 'cup' }],
				},
			],
			2,
		),
	).toEqual({ quantity: '1/4', unit: 'cup' })
})
