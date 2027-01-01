import { deriveSwapGuidance } from '../swap-guidance'
import { stepIngredientMeasure } from '../step-ingredient-measure'

// Snapshot of the public local Banana Bread recipe, not a laboratory validation.
const butter = { name: 'Butter', quantity: '115', unit: 'g' }
const steps = [
	{ stepNumber: 1, description: 'The blacker and mushier the bananas, the better. Mash until mostly smooth with some chunks.' },
	{ stepNumber: 2, description: 'Melted butter, sugar, eggs, mashed banana.' },
	{ stepNumber: 3, description: 'Gently fold flour, baking soda, salt. Do NOT overmix - lumpy is fine.' },
	{ stepNumber: 4, description: 'Pour into greased loaf pan. Bake 350F for 50-55 min until skewer comes out with moist crumbs.' },
]

describe('Banana Bread local reference', () => {
	it('shows the measured butter amount and cited coconut-oil guidance in step 2', () => {
		const measure = stepIngredientMeasure(butter, steps, 2)
		expect(measure).toEqual({ quantity: '115', unit: 'g' })
		const guidance = deriveSwapGuidance({
			original: butter.name,
			replacement: 'coconut oil',
			step: steps[1].description,
			recipeTitle: 'Banana Bread',
			quantity: measure?.quantity,
			unit: measure?.unit,
			locale: 'vi',
		})
		expect(guidance?.amount).toBe('115 g')
		expect(guidance?.action).toBe('Đun chảy dầu dừa rồi trộn vào ở bước dùng bơ.')
		expect(guidance?.source).toBe('https://www.kingarthurbaking.com/blog/2018/05/10/how-to-bake-dairy-free')
	})

	it('withholds this baking rule for a frying step', () => {
		expect(deriveSwapGuidance({
			original: 'Butter',
			replacement: 'coconut oil',
			step: 'Fry onions in butter.',
			recipeTitle: 'Banana Bread',
			quantity: '115',
			unit: 'g',
			locale: 'vi',
		})).toBeNull()
	})
})
