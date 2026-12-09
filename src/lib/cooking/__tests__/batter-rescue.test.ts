import { matchesMeltedButterBatter } from '../batter-rescue'

const match = (...descriptions: string[]) =>
	matchesMeltedButterBatter(
		'Butter',
		descriptions.map(description => ({ description })),
	)

it('accepts the staging method independent of recipe title', () => {
	expect(
		match(
			'Melted butter, sugar, eggs, mashed banana.',
			'Gently fold flour, baking soda, salt.',
			'Bake in a loaf pan.',
		),
	).toBe(true)
})

it('leaves creamed butter, sautéing and uncertain order to the ordinary flow', () => {
	expect(match('Cream butter and sugar.', 'Fold flour.', 'Bake.')).toBe(false)
	expect(match('Sauté onions in melted butter.', 'Add flour.', 'Simmer.')).toBe(
		false,
	)
	expect(match('Fold flour.', 'Add melted butter.', 'Bake.')).toBe(false)
	expect(
		match('Melted butter.', 'Fold flour.', 'Bake.', 'Beat the butter.'),
	).toBe(false)
})
