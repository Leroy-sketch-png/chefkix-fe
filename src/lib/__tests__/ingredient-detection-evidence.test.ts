import { matchingYoloEvidence } from '@/lib/ingredient-detection-evidence'
import type { IngredientDetection } from '@/lib/types/ingredient-detection'

const box = { x: 0.1, y: 0.2, width: 0.4, height: 0.5 }
const detection: IngredientDetection = {
	id: 'verified-ingredient',
	name: 'chicken',
	confidence: 0.8,
	method: 'local_vision_guard',
	boundingBox: { x: 0, y: 0, width: 1, height: 1 },
}
const evidence = {
	method: 'yolo' as const,
	name: 'chicken',
	confidence: 0.8,
	boundingBox: box,
}

it('accepts only a matching, valid raw YOLO box on a guarded suggestion', () => {
	expect(
		matchingYoloEvidence({ ...detection, detectorEvidence: evidence }),
	).toEqual(evidence)
	expect(matchingYoloEvidence(detection)).toBeUndefined()
	expect(
		matchingYoloEvidence({
			...detection,
			method: 'grain_evidence',
			detectorEvidence: evidence,
		}),
	).toBeUndefined()
})

it.each([
	{ ...evidence, name: 'rice' },
	{ ...evidence, confidence: 0 },
	{ ...evidence, confidence: Number.NaN },
	{ ...evidence, boundingBox: { ...box, width: 0 } },
	{ ...evidence, boundingBox: { ...box, x: 0.8 } },
])('rejects mismatched or invalid evidence %p', invalid => {
	expect(
		matchingYoloEvidence({ ...detection, detectorEvidence: invalid }),
	).toBeUndefined()
})
