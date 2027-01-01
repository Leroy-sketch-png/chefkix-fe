import { isExplicitlyExcluded } from '../pantry-exclusions'

describe('isExplicitlyExcluded', () => {
	it('respects generic Vietnamese unavailability without merging specific varieties', () => {
		const note = 'hết chanh rồi, nhà mình còn giấm ăn với dầu mè thôi'
		for (const name of ['lemon juice', 'lime juice', 'fresh lemon juice'])
			expect(isExplicitlyExcluded(name, note)).toBe(true)
		expect(isExplicitlyExcluded('vinegar', note)).toBe(false)
		expect(
			isExplicitlyExcluded(
				'lemon juice',
				'hết chanh xanh nhưng còn chanh vàng',
			),
		).toBe(false)
	})
	it('blocks lemon juice when yellow lemon is gone from a salad', () => {
		expect(
			isExplicitlyExcluded(
				'lemon juice',
				'nhà hết chanh vàng rồi, chỉ còn giấm',
			),
		).toBe(true)
	})

	it('does not block lemon juice when yellow lemon is remaining', () => {
		expect(
			isExplicitlyExcluded(
				'lemon juice',
				'nhà hết giấm rồi, hình như còn chanh vàng',
			),
		).toBe(false)
	})

	it('does not infer positive stock for vinegar', () => {
		expect(
			isExplicitlyExcluded('vinegar', 'nhà hết chanh vàng rồi, chỉ còn giấm'),
		).toBe(false)
	})

	it('handles soy sauce outside a salad', () => {
		expect(
			isExplicitlyExcluded('soy sauce', 'hết nước tương, chỉ còn giấm'),
		).toBe(true)
	})

	it('keeps noun and juice forms distinct', () => {
		expect(isExplicitlyExcluded('lemon', 'hết nước cốt chanh vàng')).toBe(false)
		expect(isExplicitlyExcluded('lemon juice', 'hết chanh vàng')).toBe(true)
	})

	it('does not let negation bleed into the next contrast clause', () => {
		expect(
			isExplicitlyExcluded('lemon juice', 'hết giấm nhưng còn chanh vàng'),
		).toBe(false)
		expect(
			isExplicitlyExcluded('vinegar', 'hết chanh vàng nhưng còn giấm'),
		).toBe(false)
	})
})
