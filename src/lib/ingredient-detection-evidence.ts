import type {
	IngredientDetection,
	YoloDetectorEvidence,
} from '@/lib/types/ingredient-detection'

const record = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const finite = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value)

/** Never infer a YOLO box from a model name, score or a full-frame suggestion. */
export function matchingYoloEvidence(
	detection: IngredientDetection,
): YoloDetectorEvidence | undefined {
	const evidence: unknown = detection.detectorEvidence
	if (
		detection.method !== 'local_vision_guard' ||
		typeof detection.name !== 'string' ||
		!record(evidence)
	)
		return
	if (
		evidence.method !== 'yolo' ||
		typeof evidence.name !== 'string' ||
		evidence.name.trim().toLowerCase() !==
			detection.name.trim().toLowerCase() ||
		!finite(evidence.confidence) ||
		evidence.confidence < 0.2 ||
		evidence.confidence > 1 ||
		!record(evidence.boundingBox)
	)
		return
	const { x, y, width, height } = evidence.boundingBox
	if (
		!finite(x) ||
		!finite(y) ||
		!finite(width) ||
		!finite(height) ||
		x < 0 ||
		y < 0 ||
		width <= 0 ||
		height <= 0 ||
		x + width > 1.0001 ||
		y + height > 1.0001
	)
		return
	return {
		method: 'yolo',
		name: evidence.name,
		confidence: evidence.confidence,
		boundingBox: { x, y, width, height },
	}
}
