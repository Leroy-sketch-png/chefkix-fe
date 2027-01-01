import { instructionPrecaution } from '../instruction-precaution'

const find = (
	instruction: string,
	flags = ['sesame'],
	locale = 'en',
	current = 0,
	protectedIndices = new Set<number>(),
) =>
	instructionPrecaution(
		[
			{ step_index: 0, instruction },
			{ step_index: 1, instruction: 'Serve.' },
		],
		current,
		flags,
		locale,
		protectedIndices,
	)
it.each([
	'Mix with pork, garlic, ginger, soy, sesame oil.',
	'Stir in sesame seeds.',
	'Rưới dầu mè lên trên.',
	'Cho dầu vừng vào chảo.',
])('warns on a current or earlier positive mention %s', s => {
	expect(find(s)).toEqual({ number: 1, allergen: 'sesame' })
	expect(find(s, ['sesame'], 'vi', 1)).toEqual({
		number: 1,
		allergen: 'mè (vừng)',
	})
	expect(find(s, ['sesame'], 'en', 1, new Set([0]))).toBeNull()
})
it.each([
	'Do not add sesame oil.',
	'Use sesame-free oil.',
	'Mix with oil without sesame.',
	'Add sesame oil (optional).',
	'Sprinkle sesame if desired.',
	'Add sesameseedling.',
	'Skip sesame oil.',
	'Use olive oil instead of sesame oil.',
	'Không thêm dầu mè.',
	'Cho dầu không chứa mè vào.',
	'Rưới dầu mè tùy thích.',
	'Nếu thích thì rắc vừng.',
	'Dùng dầu ô liu thay dầu mè.',
	'Trộn mẻ bột.',
	'Check sesame on label.',
])('does not presume use: %s', s => expect(find(s)).toBeNull())
it('keeps future, unrelated profile and ambiguous dairy names out of the notice', () => {
	expect(
		instructionPrecaution(
			[
				{ step_index: 0, instruction: 'Stir.' },
				{ step_index: 1, instruction: 'Add sesame oil.' },
			],
			0,
			['sesame'],
			'en',
			new Set(),
		),
	).toBeNull()
	expect(find('Mix in peanut butter and coconut milk.', ['milk'])).toBeNull()
	expect(find('Add sesame oil.', ['eggs'])).toBeNull()
	expect(find('Stir in soy and sesame oil.', ['soy', 'sesame'])?.allergen).toBe(
		'sesame, soy',
	)
	expect(find('Do not add milk. Mix in sesame oil.')).toBeTruthy()
})
