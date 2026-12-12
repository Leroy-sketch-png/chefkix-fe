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
it.each(['vegetarian', 'vegan', 'no_pork'] as const)(
	'withholds a conflicting response for %s',
	async diet => {
		expect(await lookup(match, diet)).toEqual({ status: 'withheld' })
	},
)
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
