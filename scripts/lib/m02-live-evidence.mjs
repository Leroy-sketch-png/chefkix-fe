// Evidence checks for the opt-in, deployed M-02 acceptance run.
export const identity = value => typeof value === 'string'
	? value.trim().replace(/\s+/g, ' ').toLowerCase() : ''

const finite = value => typeof value === 'number' && Number.isFinite(value)

// Inline links can wrap. Their bounding box may include empty space between lines.
// Check each painted fragment so hit testing does not sample that empty space.
export function fullyVisibleElement(element) {
	const doc = element.ownerDocument
	const view = doc?.defaultView
	if (!view || doc.visibilityState !== 'visible') return false
	const rects = Array.from(element.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0)
	return rects.length > 0 && rects.every(rect => {
		if (rect.left < 0 || rect.top < 0 || rect.right > view.innerWidth || rect.bottom > view.innerHeight) return false
		const hit = doc.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2)
		return hit === element || (hit !== null && element.contains(hit))
	})
}

export function validBox(box) {
	if (!box || typeof box !== 'object') return false
	const { x, y, width, height } = box
	return [x, y, width, height].every(finite) && x >= 0 && y >= 0 &&
		width > 0 && height > 0 && x + width <= 1.0001 && y + height <= 1.0001
}

// A semantic proposal and a box for a different label are not YOLO evidence.
export function matchingBox(detection) {
	if (!identity(detection?.name)) return false
	if (detection.method === 'yolo') {
		return validBox(detection.boundingBox) && finite(detection.confidence) &&
			detection.confidence >= 0.2 && detection.confidence <= 1
	}
	const evidence = detection.detectorEvidence
	return detection.method === 'local_vision_guard' && evidence?.method === 'yolo' &&
		identity(evidence.name) === identity(detection.name) && validBox(evidence.boundingBox) &&
		finite(evidence.confidence) && evidence.confidence >= 0.2 && evidence.confidence <= 1
}

export function usableSource(source) {
	try {
		return ['SUBSTITUTION_GUIDE', 'RECIPE_EXAMPLE'].includes(source?.kind) &&
			Boolean(identity(source.title)) && new URL(source.url).protocol === 'https:'
	} catch {
		return false
	}
}

// Match the title actually rendered to a candidate from this graph response.
export function supportedCandidate(candidates, title) {
	return (Array.isArray(candidates) ? candidates : []).find(candidate =>
		identity(candidate?.alternative) === identity(title) && Boolean(identity(title)) &&
		candidate.targetResolved === true && Array.isArray(candidate.contextSources) && candidate.contextSources.some(usableSource),
	)
}
