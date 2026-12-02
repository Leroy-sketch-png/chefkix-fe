import { getSavedUseIngredientDisplay } from '../saved-use-source-translation'

const viValues: Record<string, string> = {
	savedUseAlternativeGheeDisplay: 'Bơ ghee',
	savedUseAlternativeCoconutOilDisplay: 'Dầu dừa',
	savedUseIngredientButterDisplay: 'bơ',
}

const translateVi = (key: string) => viValues[key] ?? key

describe('getSavedUseIngredientDisplay', () => {
	it.each([
		['Ghee', 'Bơ ghee'],
		[' BUTTER ', 'bơ'],
		['Coconut Oil', 'Dầu dừa'],
	])('uses an exact reviewed Vietnamese term for %s', (source, expected) => {
		expect(getSavedUseIngredientDisplay('vi', source, translateVi)).toBe(expected)
	})

	it('preserves unknown source names and all English display names', () => {
		expect(
			getSavedUseIngredientDisplay('vi', 'Margarine blend', translateVi),
		).toBe('Margarine blend')
		expect(getSavedUseIngredientDisplay('en', 'Ghee', translateVi)).toBe('Ghee')
	})
})
