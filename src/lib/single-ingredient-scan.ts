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

/** Names offered for explicit manual review when a single detection is uncertain. */
export function reviewableIngredientNames(detections: IngredientDetection[]): string[] {
  const names = new Map<string, IngredientDetection>()
  for (const detection of detections) {
    const name = detection.name.trim().replace(/\s+/g, ' ')
    const key = ingredientIdentityKey(name)
    if (!key || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name) ||
        !Number.isFinite(detection.confidence) ||
        detection.confidence < SINGLE_SCAN_DETECTOR_THRESHOLD || detection.confidence > 1) continue
    const previous = names.get(key)
    if (!previous || detection.confidence > previous.confidence) {
      names.set(key, { ...detection, name })
    }
  }
  return [...names.values()]
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3)
    .map(detection => detection.name)
}
