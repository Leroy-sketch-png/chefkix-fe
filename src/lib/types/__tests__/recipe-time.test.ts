import { getTotalTime } from '../recipe'

test.each([
	[15, 3, 5, 15],
	[0, 3, 5, 8],
	[undefined, 4, 0, 4],
	[0, undefined, undefined, 0],
	[NaN, -1, 5, 5],
])('recipe duration: total %s, prep %s, cook %s', (total, prep, cook, expected) => {
	expect(
		getTotalTime({
			totalTimeMinutes: total,
			prepTimeMinutes: prep,
			cookTimeMinutes: cook,
		}),
	).toBe(expected)
})
