import type {
	DetectionSpeed,
	IngredientDetectionResult,
} from '@/lib/types/ingredient-detection'
import { isAxiosError } from 'axios'
import { aiApi } from '@/lib/axios'
import { MAX_SCAN_UPLOAD_BYTES, singleScanUpload } from './single-scan-upload'
import { getUserFriendlyMessage } from '@/lib/error-utils'

// Keep the browser contract stable. The same-origin route owns mock/real
// provider selection so the UI never needs to know where the model runs.
const DETECTION_ENDPOINT = '/api/ingredient-detection'

interface DetectionApiResponse {
	success: boolean
	message?: string
	data?: IngredientDetectionResult
	meta?: {
		source?: 'real' | 'mock'
		model?: string
		device?: string
		speed?: DetectionSpeed
	}
}

export class IngredientDetectionUnavailableError extends Error {
	constructor() {
		super('Ingredient photo detection is unavailable.')
		this.name = 'IngredientDetectionUnavailableError'
	}
}

export class IngredientDetectionPermanentError extends Error {
	constructor(
		message: string,
		public readonly status: number,
	) {
		super(message)
		this.name = 'IngredientDetectionPermanentError'
	}
}

export class IngredientScanImageTooLargeError extends Error {
	constructor() {
		super('The image is too large to scan.')
		this.name = 'IngredientScanImageTooLargeError'
	}
}

/**
 * Keeps the scanner UI independent from the detector implementation.
 * Configure INGREDIENT_DETECTION_BACKEND_URL on the frontend server when the
 * YOLO service is ready; the route adapts the upstream response to this shape.
 */
export async function detectIngredients(
	image: Blob,
	signal?: AbortSignal,
	confidenceThreshold?: number,
	singleIngredient = false,
	onPrepared?: (image: Blob) => void,
): Promise<IngredientDetectionResult> {
	const body = new FormData()
	const upload =
		singleIngredient || image.size > MAX_SCAN_UPLOAD_BYTES
			? await singleScanUpload(image, signal)
			: image
	if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError')
	if (upload.size > MAX_SCAN_UPLOAD_BYTES)
		throw new IngredientScanImageTooLargeError()
	onPrepared?.(upload)
	body.append('image', upload, 'ingredient-scan.jpg')

	const query = new URLSearchParams()
	if (confidenceThreshold !== undefined)
		query.set('confidence_threshold', String(confidenceThreshold))
	if (singleIngredient) query.set('single_ingredient', 'true')
	const url = query.size ? `${DETECTION_ENDPOINT}?${query}` : DETECTION_ENDPOINT

	let payload: DetectionApiResponse
	try {
		const response = await aiApi.post<DetectionApiResponse>(url, body, {
			signal,
			headers: { 'Content-Type': 'multipart/form-data' },
		})
		payload = response.data
	} catch (error) {
		if (isAxiosError(error)) {
			const status = error.response?.status
			if (status === 503) {
				throw new IngredientDetectionUnavailableError()
			}
			if (status !== undefined && status >= 400 && status < 500) {
				throw new IngredientDetectionPermanentError(
					getUserFriendlyMessage(error),
					status,
				)
			}
		}
		throw new Error(getUserFriendlyMessage(error))
	}

	if (!payload.success || !payload.data) {
		throw new Error(payload.message || 'Ingredient detection failed')
	}

	return {
		...payload.data,
		...(payload.meta && {
			source: payload.meta.source === 'real' ? 'backend' : 'mock',
			...(payload.meta.model ? { model: payload.meta.model } : {}),
			...(payload.meta.device ? { device: payload.meta.device } : {}),
			...(payload.meta.speed ? { speed: payload.meta.speed } : {}),
		}),
	}
}
