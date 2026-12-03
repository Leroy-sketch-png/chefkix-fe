import {
	getExactIngredientFit,
	getRecipeIngredientNamesForFit,
} from '@/lib/exactIngredientFit'

describe('getExactIngredientFit', () => {
	it('matches exact names case-insensitively and keeps the recipe wording', () => {
		expect(
			getExactIngredientFit([' garlic ', 'EGGS'], ['Garlic', 'Eggs', 'Oil']),
		).toEqual({
			provided: ['garlic', 'EGGS'],
			matched: ['Garlic', 'Eggs'],
			missing: ['Oil'],
		})
	})

	it('does not turn similar ingredient names into a match', () => {
		expect(getExactIngredientFit(['rice'], ['Day-old rice', 'Oil'])).toEqual({
			provided: ['rice'],
			matched: [],
			missing: ['Day-old rice', 'Oil'],
		})
	})

	it('deduplicates names without changing the input order', () => {
		expect(
			getExactIngredientFit(['Rice', 'rice', 'Eggs'], ['Eggs', 'eggs', 'Oil']),
		).toEqual({
			provided: ['Rice', 'Eggs'],
			matched: ['eggs'],
			missing: ['Oil'],
		})
	})

	it('matches canonical-equivalent Vietnamese names but preserves distinct accents', () => {
		const nfc = 'cà rốt'
		const nfd = nfc.normalize('NFD')
		expect(getExactIngredientFit([nfd], [nfc, 'cà tím', 'ca rot'])).toEqual({
			provided: [nfd],
			matched: [nfc],
			missing: ['cà tím', 'ca rot'],
		})
	})

	it('keeps every recipe ingredient in the missing list when nothing matches', () => {
		expect(getExactIngredientFit(['Tofu'], ['Rice', 'Oil'])).toEqual({
			provided: ['Tofu'],
			matched: [],
			missing: ['Rice', 'Oil'],
		})
	})
})

describe('getRecipeIngredientNamesForFit', () => {
	it.each([undefined, null, [], [{}], [{ name: 'Rice' }, { name: ' ' }]])(
		'returns unavailable for absent, empty, or incomplete recipe ingredient data: %p',
		value => {
			expect(getRecipeIngredientNamesForFit(value)).toBeNull()
		},
	)

	it('preserves a complete list of names and ignores amounts for exact-name fit', () => {
		expect(
			getRecipeIngredientNamesForFit([
				{ name: ' Parsnip, peeled ', quantity: '1', unit: 'cup' },
				{ name: 'Carrot', quantity: '2', unit: 'pieces' },
			]),
		).toEqual(['Parsnip, peeled', 'Carrot'])
	})
})
