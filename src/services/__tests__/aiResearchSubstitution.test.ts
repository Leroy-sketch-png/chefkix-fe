import { aiApi } from '@/lib/axios'
import { API_ENDPOINTS } from '@/constants/api'
import { fetchResearchSubstitutionEvidence, suggestSubstitutions } from '../ai'

jest.mock('@/lib/axios', () => ({
	aiApi: { post: jest.fn() },
}))

const mockedPost = jest.mocked(aiApi.post)

describe('fetchResearchSubstitutionEvidence response envelope', () => {
	beforeEach(() => mockedPost.mockReset())

	it('returns the research DTO from the AI service ApiResponse envelope', async () => {
		const dto = {
			contractVersion: 'graph-preflight-v2',
			sourceIdentityStatus: 'ambiguous',
			sourceIngredientId: null,
			graphStatus: 'not_evaluated',
			disposition: 'abstain',
			abstentionReason: 'source_identity_ambiguous',
		}
		mockedPost.mockResolvedValue({
			data: { success: true, statusCode: 200, data: dto },
		} as Awaited<ReturnType<typeof aiApi.post>>)

		await expect(
			fetchResearchSubstitutionEvidence('celery leaf'),
		).resolves.toEqual(dto)
		expect(mockedPost).toHaveBeenCalledWith(
			API_ENDPOINTS.AI.RESEARCH_SUGGEST_SUBSTITUTIONS,
			{ ingredient: 'celery leaf' },
		)
	})

	it('fails closed for an unsuccessful or missing-data envelope', async () => {
		mockedPost.mockResolvedValue({
			data: { success: false, statusCode: 503, data: null },
		} as Awaited<ReturnType<typeof aiApi.post>>)

		await expect(
			fetchResearchSubstitutionEvidence('celery leaf'),
		).rejects.toThrow('Research substitution response envelope is invalid')
	})

	it('rejects a truthy non-boolean success marker', async () => {
		mockedPost.mockResolvedValue({
			data: {
				success: 'false',
				statusCode: 200,
				data: { contractVersion: 'graph-preflight-v2' },
			},
		} as Awaited<ReturnType<typeof aiApi.post>>)

		await expect(
			fetchResearchSubstitutionEvidence('celery leaf'),
		).rejects.toThrow('Research substitution response envelope is invalid')
	})
})

describe('suggestSubstitutions structured current-step request', () => {
	beforeEach(() => mockedPost.mockReset())

	it('keeps pantry provenance separate from compound sources', async () => {
		mockedPost.mockResolvedValue({
			data: {
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'ground pork',
					reason: 'unavailable',
					suggestionProvenance: 'screened_pantry_v1',
					substitutions: [
						{ name: 'tofu', source: 'screened_pantry', ratio: null, notes: '' },
					],
				},
			},
		} as Awaited<ReturnType<typeof aiApi.post>>)
		const result = await suggestSubstitutions(
			'ground pork',
			'unavailable',
			'Recipe: Gyoza\\nCook-reported bowl or pan state: Nothing yet',
			undefined,
			[],
			'session-1',
			'Mix pork and garlic.',
			['tofu'],
			'unfinished',
			true,
			'Gyoza',
		)
		expect(result.data?.substitutions[0]).toMatchObject({
			name: 'tofu',
			ratio: null,
			screenedPantry: true,
		})
		expect(result.data?.substitutions[0].source).toBeUndefined()
	})

	it('sends recipe title context and current step as separate fields', async () => {
		mockedPost.mockResolvedValue({
			data: {
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					substitutions: [],
					techniqueJobHypothesis: {
						job: 'UNKNOWN',
						supportingStepSpan: null,
						basis: 'MODEL_HYPOTHESIS',
						status: 'provisional',
					},
				},
			},
		} as Awaited<ReturnType<typeof aiApi.post>>)

		await suggestSubstitutions(
			'butter',
			'unavailable',
			'Recipe: Butter Chicken',
			undefined,
			[],
			undefined,
			'Heat oil, fry garlic and ginger, then add tomatoes.',
			['ghee'],
			'unfinished',
		)

		expect(mockedPost).toHaveBeenCalledWith(
			API_ENDPOINTS.AI.SUGGEST_SUBSTITUTIONS,
			{
				ingredient: 'butter',
				reason: 'unavailable',
				recipe_context: 'Recipe: Butter Chicken',
				current_step: 'Heat oil, fry garlic and ginger, then add tomatoes.',
				confirmed_available: ['ghee'],
				ingredient_action_state: 'unfinished',
			},
			{ headers: undefined },
		)
	})

	it('sends the actual recipe title and fallback opt-in separately', async () => {
		mockedPost.mockResolvedValue({
			data: { success: true, statusCode: 200, data: {} },
		} as Awaited<ReturnType<typeof aiApi.post>>)

		await suggestSubstitutions(
			'butter',
			'unavailable',
			'Cook-reported bowl or pan state: Nothing has been added yet.',
			undefined,
			['milk'],
			'session-1',
			'Melt the butter into the banana bread batter.',
			['coconut oil'],
			'unfinished',
			true,
			'Banana Bread',
		)

		const [, body, config] = mockedPost.mock.calls[0]
		expect(body).toMatchObject({
			recipe_title: 'Banana Bread',
			ingredient_action_state: 'unfinished',
			confirmed_available: ['coconut oil'],
		})
		expect(config).toEqual({
			headers: {
				'X-ChefKix-Allergen-Flags': '["milk"]',
				'X-ChefKix-Cook-Pantry-Fallback': 'v1',
			},
		})
	})
})
