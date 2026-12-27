import {
	detectIngredients,
	IngredientDetectionUnavailableError,
	IngredientDetectionPermanentError,
} from '@/services/ingredient-detection'
import { aiApi } from '@/lib/axios'

jest.mock('@/lib/axios', () => ({
	aiApi: { post: jest.fn() },
}))

describe('ingredient detection service', () => {
	const postMock = aiApi.post as jest.Mock

	beforeEach(() => {
		postMock.mockReset()
	})

	it('sends the captured image as multipart form data', async () => {
		const response = {
			detections: [
				{
					id: 'tomato-1',
					name: 'Tomato',
					confidence: 0.97,
					boundingBox: { x: 0.1, y: 0.2, width: 0.25, height: 0.3 },
				},
			],
		}
		postMock.mockResolvedValue({
			data: { success: true, data: response },
		})

		const image = new Blob(['image'], { type: 'image/jpeg' })
		const controller = new AbortController()
		await expect(detectIngredients(image, controller.signal)).resolves.toEqual(
			response,
		)

		expect(postMock).toHaveBeenCalledWith(
			'/api/ingredient-detection',
			expect.any(FormData),
			{
				signal: controller.signal,
				headers: { 'Content-Type': 'multipart/form-data' },
			},
		)
		const body = postMock.mock.calls[0]?.[1] as FormData
		expect(body.get('image')).toBeInstanceOf(File)
	})

	it('maps the real-model detector envelope to the scanner result contract', async () => {
		const detections = [
			{
				id: 'detection-1',
				name: 'carrot',
				confidence: 0.814,
				boundingBox: { x: 0, y: 0, width: 0.1, height: 0.1 },
			},
		]
		postMock.mockResolvedValue({
			data: {
				success: true,
				data: { detections },
				meta: {
					source: 'real',
					model: 'yolov8_food_ingredients',
					device: null,
				},
			},
		})

		await expect(
			detectIngredients(new Blob(['image'], { type: 'image/jpeg' })),
		).resolves.toEqual({
			detections,
			source: 'backend',
			model: 'yolov8_food_ingredients',
		})
	})

	it('surfaces API failures for the UI to handle', async () => {
		postMock.mockRejectedValue({
			response: {
				status: 503,
				data: { success: false, message: 'Scan unavailable' },
			},
		})

		await expect(
			detectIngredients(new Blob(['image'], { type: 'image/jpeg' })),
		).rejects.toThrow('Scan unavailable')
	})

	it('normalizes a detector 503 for a clear manual-entry recovery message', async () => {
		postMock.mockRejectedValue({
			isAxiosError: true,
			response: {
				status: 503,
				data: {
					success: false,
					code: 'INTEGRATION_PENDING',
					message:
						'Ingredient detection is waiting for the configured YOLOv8 service.',
				},
			},
		})

		await expect(
			detectIngredients(new Blob(['image'], { type: 'image/jpeg' })),
		).rejects.toBeInstanceOf(IngredientDetectionUnavailableError)
	})

	it('classifies a client rejection as permanent for the scanner recovery policy', async () => {
		postMock.mockRejectedValue({
			isAxiosError: true,
			response: {
				status: 422,
				data: { success: false, message: 'The provided data is invalid.' },
			},
		})

		await expect(
			detectIngredients(new Blob(['image'], { type: 'image/jpeg' })),
		).rejects.toMatchObject({
			constructor: IngredientDetectionPermanentError,
			status: 422,
			message: 'The provided data is invalid.',
		})
	})
})
