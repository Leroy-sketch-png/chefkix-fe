import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import type { IngredientDetection } from '@/lib/types/ingredient-detection'

export const SINGLE_SCAN_DETECTOR_THRESHOLD = 0.2

// Initial operating point for the optional mode. YOLO scores are not probabilities.
export const SINGLE_SCAN_MIN_SCORE = 0.55
export const SINGLE_SCAN_MIN_LEAD = 0.12

export function chooseSingleIngredient(
	detections: IngredientDetection[],
): IngredientDetection | null {
	const bestByName = new Map<string, IngredientDetection>()
	for (const detection of detections) {
		const key = ingredientIdentityKey(detection.name)
		if (!key || !Number.isFinite(detection.confidence)) continue
		const best = bestByName.get(key)
		if (!best || detection.confidence > best.confidence)
			bestByName.set(key, detection)
	}
	const [first, second] = [...bestByName.values()].sort(
		(a, b) => b.confidence - a.confidence,
	)
	if (!first || first.confidence < SINGLE_SCAN_MIN_SCORE) return null
	if (second && first.confidence - second.confidence < SINGLE_SCAN_MIN_LEAD)
		return null
	return first
}
