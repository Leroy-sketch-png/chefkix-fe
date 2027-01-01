import { parsePantryInput } from '../pantry-input'

describe('parsePantryInput', () => {
	it('keeps plain English and Vietnamese positive lists as confirmed names', () => {
		expect(parsePantryInput('I have butter, garlic and eggs')).toEqual({
			names: ['butter', 'garlic', 'egg'],
			uncertain: [],
		})
		expect(parsePantryInput('Trong bếp có bơ, tỏi với nước mắm')).toEqual({
			names: ['butter', 'garlic', 'fish sauce'],
			uncertain: [],
		})
	})

	it('understands maintained Southern Vietnamese forms and preserves diacritics', () => {
		expect(
			parsePantryInput('Có đậu hũ, dầu dừa và nước cốt chanh xanh'),
		).toEqual({
			names: ['tofu', 'coconut oil', 'lime juice'],
			uncertain: [],
		})
	})

	it('keeps bounded typo matches as unconfirmed hints only', () => {
		expect(parsePantryInput('Mình có dau dua và tỏi')).toEqual({
			names: ['garlic'],
			uncertain: ['coconut oil'],
		})
	})

	it('rejects negation, allergy, questions, alternatives, and contradictions', () => {
		expect(parsePantryInput('I do not have butter')).toEqual({
			names: [],
			uncertain: ['butter'],
		})
		expect(parsePantryInput('Dị ứng đậu phộng, không chắc có bơ?')).toEqual({
			names: [],
			uncertain: ['butter'],
		})
		expect(parsePantryInput('Có bơ hoặc dầu dừa')).toEqual({
			names: [],
			uncertain: ['butter', 'coconut oil'],
		})
	})

	it('does not guess ambiguous chanh or an unspecified form', () => {
		expect(parsePantryInput('Có chanh và dầu ăn')).toEqual({
			names: [],
			uncertain: ['chanh', 'dầu ăn'],
		})
		expect(parsePantryInput('maybe chicken')).toEqual({
			names: [],
			uncertain: [],
		})
	})

	it('keeps question, exception, list-negation, and contradiction scopes fail-closed', () => {
		expect(parsePantryInput('chanh vàng?')).toEqual({
			names: [],
			uncertain: ['lemon'],
		})
		expect(parsePantryInput('anything except lemon juice')).toEqual({
			names: [],
			uncertain: ['lemon juice'],
		})
		expect(parsePantryInput('hết sữa, trứng và bơ')).toEqual({
			names: [],
			uncertain: ['milk', 'egg', 'butter'],
		})
		expect(parsePantryInput('có chanh vàng, à hết chanh vàng rồi')).toEqual({
			names: [],
			uncertain: ['lemon'],
		})
		expect(parsePantryInput('có giấm nhưng con không thích mùi giấm')).toEqual({
			names: [],
			uncertain: ['vinegar'],
		})
	})

	it('does not promote conversational Vietnamese exhaustion or ambiguity', () => {
		expect(
			parsePantryInput('nhà hết giấm rồi, hình như còn chanh vàng'),
		).toEqual({
			names: [],
			uncertain: ['vinegar', 'lemon'],
		})
		expect(parsePantryInput('chanh thì hết, giấm vẫn còn')).toEqual({
			names: ['vinegar'],
			uncertain: ['chanh'],
		})
		expect(parsePantryInput('không thích giấm nhưng có chanh')).toEqual({
			names: [],
			uncertain: ['vinegar', 'chanh'],
		})
	})

	it('prefers full direct stock names over embedded generic identities', () => {
		expect(parsePantryInput('soy milk')).toEqual({
			names: ['soy milk'],
			uncertain: [],
		})
		expect(parsePantryInput('Virgin coconut oil')).toEqual({
			names: ['virgin coconut oil'],
			uncertain: [],
		})
		expect(parsePantryInput('Lard')).toEqual({
			names: ['lard'],
			uncertain: [],
		})
		expect(parsePantryInput('pure vanilla extract')).toEqual({
			names: ['pure vanilla extract'],
			uncertain: [],
		})
		expect(parsePantryInput('I have soy milk')).toEqual({
			names: ['soy milk'],
			uncertain: [],
		})
		expect(parsePantryInput('Tôi có sữa đậu nành')).toEqual({
			names: ['soy milk'],
			uncertain: [],
		})
	})

	it('does not promote a negated qualified compound', () => {
		expect(parsePantryInput('không có soy milk')).toEqual({
			names: [],
			uncertain: ['soy milk'],
		})
		expect(parsePantryInput('Không có sữa đậu nành')).toEqual({
			names: [],
			uncertain: ['soy milk'],
		})
	})

	it('keeps exhausted citrus separate from positively stated vinegar and sesame oil', () => {
		expect(
			parsePantryInput('Hết chanh rồi, nhà mình còn giấm ăn với dầu mè thôi'),
		).toEqual({
			names: ['vinegar', 'sesame oil'],
			uncertain: ['chanh'],
		})
	})
})
