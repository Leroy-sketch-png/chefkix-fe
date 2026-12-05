import { api } from '@/lib/axios'
import { getAllRecipes, getRecipeById } from '@/services/recipe'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn() } }))
jest.mock('@/lib/dev-log', () => ({ logDevError: jest.fn() }))

describe('getAllRecipes request options', () => {
	beforeEach(() => jest.clearAllMocks())

	it('forwards an optional abort signal to the authenticated recipe request', async () => {
		jest.mocked(api.get).mockResolvedValue({
			data: { success: true, data: [], statusCode: 200 },
		} as never)
		const controller = new AbortController()

		await getAllRecipes({ page: 0, size: 100 }, { signal: controller.signal })

		expect(api.get).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({ signal: controller.signal }),
		)
	})

	it('keeps legacy callers unchanged and avoids a request for an already-aborted signal', async () => {
		jest.mocked(api.get).mockResolvedValue({
			data: { success: true, data: [], statusCode: 200 },
		} as never)

		await getAllRecipes({ page: 0, size: 20 })
		const [, config] = jest.mocked(api.get).mock.calls[0]
		expect(config).not.toHaveProperty('signal')

		const controller = new AbortController()
		controller.abort()
		await expect(
			getAllRecipes({ page: 0, size: 100 }, { signal: controller.signal }),
		).rejects.toMatchObject({ name: 'AbortError' })
		expect(api.get).toHaveBeenCalledTimes(1)
	})
})

describe('getRecipeById step variation normalization', () => {
	beforeEach(() => jest.clearAllMocks())

	it('normalizes absent BE variation arrays and preserves populated ones', async () => {
		const variation = {
			id: 'shiitake-form-1',
			originalForm: 'nấm hương tươi',
			alternativeForm: 'nấm hương khô',
			instruction:
				'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
		}
		jest.mocked(api.get).mockResolvedValue({
			data: {
				success: true,
				statusCode: 200,
				data: {
					id: 'saved-recipe',
					title: 'Miến xào nấm hương',
					steps: [
						{ stepNumber: 1, description: 'Sơ chế.', variations: null },
						{
							stepNumber: 2,
							description: 'Chuẩn bị nấm.',
							variations: [variation],
						},
						{ stepNumber: 3, description: 'Xào.', variations: null },
					],
				},
			},
		} as never)

		const response = await getRecipeById('saved-recipe')

		expect(response.data?.steps.map(step => step.variations)).toEqual([
			[],
			[variation],
			[],
		])
	})
})
