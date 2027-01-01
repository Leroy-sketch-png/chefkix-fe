import { unlistedInstructionMentions } from '../recipe-instruction-mentions'

describe('instruction list consistency cues', () => {
	it('does not infer omissions when the ingredient list is unavailable', () => {
		expect(unlistedInstructionMentions(null, ['Add soy sauce.'])).toEqual([])
	})
	it('reports literal unlisted mentions without inferring amounts', () => {
		expect(
			unlistedInstructionMentions(
				['Pork', 'Garlic'],
				['Mix with pork, garlic, soy, sesame oil.'],
			),
		).toEqual(['sesameOil', 'soy'])
	})
	it('recognizes listed names and Vietnamese mentions', () => {
		expect(
			unlistedInstructionMentions(
				['Nước tương', 'Dầu mè'],
				['Thêm nước tương và dầu mè.'],
			),
		).toEqual([])
		expect(unlistedInstructionMentions(['Pork'], ['Thêm dầu mè.'])).toEqual([
			'sesameOil',
		])
	})
	it('does not assert optional, negative or alternative mentions', () => {
		expect(
			unlistedInstructionMentions(
				[],
				[
					'Do not add soy sauce.',
					'Sesame oil is optional.',
					'Không thêm dầu mè.',
					'Add soy sauce or salt.',
				],
			),
		).toEqual([])
	})
})
