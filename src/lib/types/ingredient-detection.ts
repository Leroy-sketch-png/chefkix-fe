export interface IngredientBoundingBox {
	/** Coordinates are normalized from 0 to 1 relative to the captured image. */
	x: number
	y: number
	width: number
	height: number
}

export interface YoloDetectorEvidence {
	method: 'yolo'
	name: string
	confidence: number
	boundingBox: IngredientBoundingBox
}

export interface IngredientDetection {
	id: string
	name: string
	confidence: number
	boundingBox: IngredientBoundingBox
	/** Omitted by older providers. Never infer this from a model name or ID. */
	method?: 'yolo' | 'local_vision_guard' | 'grain_evidence'
	/** A matching raw YOLO box from the same inference, when supplied. */
	detectorEvidence?: YoloDetectorEvidence
}

export interface DetectionSpeed {
	preprocess_ms: number
	inference_ms: number
	postprocess_ms: number
	total_ms: number
	vision_reference_ms?: number
	vision_proposal_ms?: number
	vision_evidence_ms?: number
	vision_confirmation_ms?: number
}

export interface IngredientDetectionResult {
	detections: IngredientDetection[]
	/** Indicates whether the configured detector or local demo fallback answered. */
	source?: 'backend' | 'mock'
	model?: string
	device?: string
	speed?: DetectionSpeed
}
