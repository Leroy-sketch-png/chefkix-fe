import { api } from '@/lib/axios'
import { checkPantry, type PantryRequest } from '../pantryMatch'

jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))
const request: PantryRequest = {
	recipeId: 'id',
	stepNumber: 1,
	ingredient: 'Original',
	available: ['Alternative'],
	diet: 'pork_allowed',
	actionState: 'unfinished',
}
const match = {
	status: 'matched',
	candidate: 'Alternative',
	changesVegetarian: true,
}
const lookup = (data: unknown, diet = request.diet) => {
	jest.mocked(api.post).mockResolvedValueOnce({ data: { success: true, data } })
	return checkPantry({ ...request, diet }, new AbortController().signal)
}
it.each(['none', 'vegetarian', 'vegan', 'no_pork'] as const)(
	'withholds a conflicting response for %s',
	async diet => {
		expect(await lookup(match, diet)).toEqual({ status: 'withheld' })
	},
)
it('sends none as a separate choice and accepts a non-conflicting catalog response', async () => {
	expect(await lookup({ ...match, changesVegetarian: false }, 'none')).toEqual({
		...match,
		changesVegetarian: false,
	})
	expect(jest.mocked(api.post)).toHaveBeenLastCalledWith(
		expect.any(String),
		{ ...request, diet: 'none' },
		expect.objectContaining({ signal: expect.any(AbortSignal) }),
	)
})
it.each(['withheld', 'no_match', 'unavailable'])(
	'discards candidate details for %s',
	async status => {
		expect(await lookup({ ...match, status })).toEqual({ status })
	},
)
it('rejects a candidate outside the exact list and never follows unsafe source links', async () => {
	expect(await lookup({ ...match, candidate: 'Other' })).toEqual({
		status: 'unavailable',
	})
	for (const sourceUrl of [
		'javascript:void(0)',
		'/local',
		'http://example.test',
		'https://name@example.test',
	]) {
		expect(await lookup({ ...match, sourceUrl })).toEqual(match)
	}
	expect(
		await lookup({ ...match, sourceUrl: 'https://example.test/recipe' }),
	).toEqual({ ...match, sourceUrl: 'https://example.test/recipe' })
})
