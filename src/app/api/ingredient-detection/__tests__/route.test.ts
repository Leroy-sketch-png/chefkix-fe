/** @jest-environment node */

import { POST } from '@/app/api/ingredient-detection/route'
import { authenticateAiProxyCaller } from '@/lib/ai-proxy-auth'

jest.mock('@/lib/ai-proxy-auth', () => ({
	authenticateAiProxyCaller: jest.fn(),
}))

describe('ingredient detection endpoint', () => {
	const originalBackendEndpoint = process.env.INGREDIENT_DETECTION_BACKEND_URL
	const originalMockFlag = process.env.NEXT_PUBLIC_INGREDIENT_DETECTION_MOCK

	afterEach(() => {
		if (originalBackendEndpoint === undefined) {
			delete process.env.INGREDIENT_DETECTION_BACKEND_URL
		} else {
			process.env.INGREDIENT_DETECTION_BACKEND_URL = originalBackendEndpoint
		}
		if (originalMockFlag === undefined) {
			delete process.env.NEXT_PUBLIC_INGREDIENT_DETECTION_MOCK
		} else {
			process.env.NEXT_PUBLIC_INGREDIENT_DETECTION_MOCK = originalMockFlag
		}
		jest.restoreAllMocks()
	})

	beforeEach(() => {
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: true,
			userId: 'test-user',
		})
	})

	it('returns mock detections only when explicitly enabled', async () => {
		process.env.NEXT_PUBLIC_INGREDIENT_DETECTION_MOCK = 'true'
		const formData = new FormData()
		formData.append(
			'image',
			new File(['image'], 'ingredients.jpg', { type: 'image/jpeg' }),
		)

		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body: formData,
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		const payload = await response.json()

		expect(response.status).toBe(200)
		expect(payload.success).toBe(true)
		expect(payload.data.detections).toHaveLength(4)
		expect(payload.data.detections[0]).toEqual(
			expect.objectContaining({
				name: 'Tomato',
				boundingBox: { x: 0.12, y: 0.2, width: 0.24, height: 0.28 },
			}),
		)
		expect(payload.meta).toEqual({
			source: 'mock',
			replaceWith: 'YOLOv8 ingredient detector',
		})
	})

	it('returns an integration-pending response when no detector is configured', async () => {
		const formData = new FormData()
		formData.append(
			'image',
			new File(['image'], 'ingredients.jpg', { type: 'image/jpeg' }),
		)

		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body: formData,
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		const payload = await response.json()

		expect(response.status).toBe(503)
		expect(payload).toEqual(
			expect.objectContaining({
				success: false,
				code: 'INTEGRATION_PENDING',
			}),
		)
	})

	it('rejects requests without an image file', async () => {
		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body: new FormData(),
				headers: { Authorization: 'Bearer user-token' },
			}),
		)

		expect(response.status).toBe(400)
		expect((await response.json()).success).toBe(false)
	})

	it('proxies the same contract when the real detector endpoint is configured', async () => {
		process.env.INGREDIENT_DETECTION_BACKEND_URL =
			'http://detector.test/v1/scan'
		const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({
				detections: [
					{
						id: 'real-tomato',
						name: 'Tomato',
						confidence: 0.99,
						boundingBox: { x: 0.1, y: 0.2, width: 0.2, height: 0.2 },
					},
				],
			}),
		} as Response)
		const formData = new FormData()
		formData.append(
			'image',
			new File(['image'], 'ingredients.jpg', { type: 'image/jpeg' }),
		)

		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body: formData,
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		const payload = await response.json()

		expect(fetchMock).toHaveBeenCalledWith(
			'http://detector.test/v1/scan',
			expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
		)
		expect(payload).toEqual(
			expect.objectContaining({
				success: true,
				data: expect.objectContaining({ detections: expect.any(Array) }),
				meta: { source: 'real' },
			}),
		)
	})

	it('rejects unauthenticated scans before calling the detector', async () => {
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const fetchMock = jest.spyOn(global, 'fetch')
		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body: new FormData(),
			}),
		)

		expect(response.status).toBe(401)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	const scanRequest = (signal?: AbortSignal) => {
		const body = new FormData()
		body.append(
			'image',
			new File(['image'], 'scan.jpg', { type: 'image/jpeg' }),
		)
		return new Request('http://localhost/api/ingredient-detection', {
			method: 'POST',
			body,
			signal,
			headers: { Authorization: 'Bearer user-token' },
		})
	}

	it('retries one connection failure using the same deadline and image', async () => {
		process.env.INGREDIENT_DETECTION_BACKEND_URL =
			'http://detector.test/v1/scan'
		const fetchMock = jest
			.spyOn(global, 'fetch')
			.mockRejectedValueOnce(new TypeError('fetch failed'))
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				json: async () => ({ detections: [] }),
			} as Response)
		const response = await POST(scanRequest())
		expect(response.status).toBe(200)
		expect(fetchMock).toHaveBeenCalledTimes(2)
		const first = fetchMock.mock.calls[0][1] as RequestInit
		const second = fetchMock.mock.calls[1][1] as RequestInit
		expect(second.signal).toBe(first.signal)
		expect(second.body).toBe(first.body)
		expect((second.body as FormData).get('image')).toBeInstanceOf(File)
	})

	it.each(['http', 'other-error', 'aborted', 'repeated'])(
		'limits connection retries for %s',
		async failure => {
			process.env.INGREDIENT_DETECTION_BACKEND_URL =
				'http://detector.test/v1/scan'
			const controller = new AbortController()
			if (failure === 'aborted') controller.abort()
			const fetchMock = jest.spyOn(global, 'fetch')
			if (failure === 'http') {
				fetchMock.mockResolvedValue({
					ok: false,
					status: 503,
					json: async () => ({}),
				} as Response)
			} else {
				fetchMock.mockRejectedValue(
					failure === 'other-error'
						? new Error('unexpected failure')
						: new TypeError('fetch failed'),
				)
			}
			const response = await POST(scanRequest(controller.signal))
			expect(response.status).toBe(failure === 'http' ? 503 : 502)
			expect(fetchMock).toHaveBeenCalledTimes(failure === 'repeated' ? 2 : 1)
		},
	)

	it.each(['true', 'false', 'untrusted'])(
		'only forwards explicit single mode: %s',
		async mode => {
			process.env.INGREDIENT_DETECTION_BACKEND_URL =
				'http://detector.test/v1/scan'
			const upstream = jest
				.spyOn(global, 'fetch')
				.mockResolvedValue({ ok: false, status: 503 } as Response)
			const body = await scanRequest().formData()
			await POST(
				new Request(
					'http://localhost/api/ingredient-detection?single_ingredient=' + mode,
					{ method: 'POST', body },
				),
			)
			expect(upstream.mock.calls[0][0]).toBe(
				'http://detector.test/v1/scan' +
					(mode === 'true' ? '?single_ingredient=true' : ''),
			)
		},
	)

	it.each(['-1', '1.1', 'NaN', ''])(
		'rejects invalid threshold %s before inference',
		async threshold => {
			process.env.INGREDIENT_DETECTION_BACKEND_URL =
				'http://detector.test/v1/scan'
			const fetchMock = jest.spyOn(global, 'fetch')
			const body = new FormData()
			body.append(
				'image',
				new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' }),
			)
			const response = await POST(
				new Request(
					`http://localhost/api/ingredient-detection?confidence_threshold=${threshold}`,
					{
						method: 'POST',
						body,
						headers: { Authorization: 'Bearer user-token' },
					},
				),
			)
			expect(response.status).toBe(400)
			expect(fetchMock).not.toHaveBeenCalled()
		},
	)

	it('keeps proxy provenance and excludes unrelated or invalid upstream metadata', async () => {
		process.env.INGREDIENT_DETECTION_BACKEND_URL =
			'http://detector.test/v1/scan'
		jest.spyOn(global, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({
				detections: [
					{
						id: 'verified-ingredient',
						name: 'carrot',
						method: 'local_vision_guard',
						detectorEvidence: {
							method: 'yolo',
							name: 'carrot',
							confidence: 0.8,
							boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
						},
					},
				],
				meta: {
					source: 'mock',
					device: 'cpu',
					model: 'fixture-model',
					speed: { total_ms: -1 },
					unrelated: 'private-provider-detail',
				},
			}),
		} as Response)
		const body = new FormData()
		body.append(
			'image',
			new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' }),
		)
		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body,
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		const payload = await response.json()
		expect(payload.data.detections).toEqual([
			{
				id: 'verified-ingredient',
				name: 'carrot',
				method: 'local_vision_guard',
				detectorEvidence: {
					method: 'yolo',
					name: 'carrot',
					confidence: 0.8,
					boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
				},
			},
		])
		expect(payload.meta).toEqual({
			source: 'real',
			device: 'cpu',
			model: 'fixture-model',
		})
	})

	it('forwards only validated base and optional vision timing fields', async () => {
		process.env.INGREDIENT_DETECTION_BACKEND_URL =
			'http://detector.test/v1/scan'
		jest.spyOn(global, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({
				detections: [],
				meta: {
					speed: {
						preprocess_ms: 1,
						inference_ms: 2,
						postprocess_ms: 3,
						total_ms: 6,
						vision_reference_ms: 0,
						vision_proposal_ms: 4.5,
						vision_evidence_ms: -1,
						vision_confirmation_ms: '5',
						unrelated: 'private-provider-detail',
					},
				},
			}),
		} as Response)
		const body = new FormData()
		body.append(
			'image',
			new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' }),
		)
		const response = await POST(
			new Request('http://localhost/api/ingredient-detection', {
				method: 'POST',
				body,
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		expect((await response.json()).meta).toEqual({
			source: 'real',
			speed: {
				preprocess_ms: 1,
				inference_ms: 2,
				postprocess_ms: 3,
				total_ms: 6,
				vision_reference_ms: 0,
				vision_proposal_ms: 4.5,
			},
		})
	})

	it('rejects an oversized upload before parsing its body', async () => {
		const formData = jest.fn()
		const response = await POST({
			headers: new Headers({
				Authorization: 'Bearer user-token',
				'content-length': String(11 * 1024 * 1024),
			}),
			formData,
		} as unknown as Request)

		expect(response.status).toBe(413)
		expect(formData).not.toHaveBeenCalled()
	})
})
