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
})
