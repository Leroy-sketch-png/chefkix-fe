import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fullyVisibleElement, matchingBox, supportedCandidate, usableSource, validBox } from '../../scripts/lib/m02-live-evidence.mjs'

const box = { x: 0.1, y: 0.2, width: 0.5, height: 0.4 }
const source = { kind: 'SUBSTITUTION_GUIDE', title: 'Pair guide', url: 'https://example.org/guide' }

test('only an in-frame, matching raw YOLO detection counts', () => {
	const detection = { name: 'Rice', method: 'local_vision_guard', detectorEvidence: {
		method: 'yolo', name: ' rice ', confidence: 0.4, boundingBox: box,
	} }
	assert.equal(matchingBox(detection), true)
	assert.equal(matchingBox({ ...detection, detectorEvidence: { ...detection.detectorEvidence, name: 'Wheat' } }), false)
	assert.equal(matchingBox({ ...detection, detectorEvidence: undefined }), false)
	assert.equal(matchingBox({ name: 'Rice', method: 'yolo', confidence: 0.3, boundingBox: box }), true)
	assert.equal(matchingBox({ name: 'Rice', method: 'yolo', confidence: 0.1, boundingBox: box }), false)
	assert.equal(validBox({ ...box, width: 1 }), false)
	assert.equal(validBox({ ...box, x: NaN }), false)
})

test('rendered title must match a resolved candidate with a usable source', () => {
	const candidate = { alternative: 'Tofu', targetResolved: true, contextSources: [source] }
	assert.equal(supportedCandidate([candidate], 'tofu'), candidate)
	assert.equal(supportedCandidate([candidate], 'Beans'), undefined)
	assert.equal(supportedCandidate([{ ...candidate, targetResolved: false }], 'Tofu'), undefined)
	assert.equal(supportedCandidate([{ ...candidate, contextSources: [] }], 'Tofu'), undefined)
	assert.equal(usableSource({ ...source, url: 'http://example.org' }), false)
	assert.equal(usableSource({ ...source, kind: 'UNKNOWN' }), false)
})

test('checks each visible fragment of a wrapped source link', () => {
	const rects = [
		{ left: 10, top: 10, right: 90, bottom: 25, width: 80, height: 15 },
		{ left: 10, top: 26, right: 35, bottom: 41, width: 25, height: 15 },
	]
	const element = { getClientRects: () => rects, contains: () => false }
	const doc = { visibilityState: 'visible', defaultView: { innerWidth: 100, innerHeight: 50 },
		elementFromPoint: (x, y) => x < 60 && (y < 25 || y > 26) ? element : null }
	element.ownerDocument = doc
	assert.equal(fullyVisibleElement(element), true)
	doc.defaultView.innerHeight = 35
	assert.equal(fullyVisibleElement(element), false)
	doc.defaultView.innerHeight = 50
	doc.elementFromPoint = () => null
	assert.equal(fullyVisibleElement(element), false)
})
