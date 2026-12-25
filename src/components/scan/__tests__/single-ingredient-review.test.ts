import {
	chooseSingleIngredient,
	reviewableIngredientNames,
	VERIFIED_INGREDIENT_ID,
} from '@/lib/single-ingredient-scan'
import type { IngredientDetection } from '@/lib/types/ingredient-detection'

const detection = (
	name: string,
	confidence: number,
	id = name,
): IngredientDetection => ({
	id,
	name,
	confidence,
	boundingBox: { x: 0, y: 0, width: 1, height: 1 },
})

describe('manual review of uncertain detections', () => {
	it('accepts only a sole guarded suggestion without a model-score floor', () => {
		const suggested = detection('carrot', 0, VERIFIED_INGREDIENT_ID)
		expect(chooseSingleIngredient([suggested])).toBe(suggested)
		expect(
			chooseSingleIngredient([
				detection('carrot', 0.21, VERIFIED_INGREDIENT_ID),
			])?.name,
		).toBe('carrot')
		expect(
			chooseSingleIngredient([suggested, detection('potato', 0.9)]),
		).toBeNull()
		expect(chooseSingleIngredient([suggested, suggested])).toBeNull()
		expect(
			chooseSingleIngredient([detection(' ', 0, VERIFIED_INGREDIENT_ID)]),
		).toBeNull()
		expect(
			chooseSingleIngredient([
				detection('carrot', NaN, VERIFIED_INGREDIENT_ID),
			]),
		).toBeNull()
		expect(reviewableIngredientNames([suggested])).toEqual([])
		expect(
			reviewableIngredientNames([suggested, detection('potato', 0.9)]),
		).toEqual([])
	})

	it('retains the ordinary score and lead gates', () => {
		expect(chooseSingleIngredient([detection('carrot', 0.54)])).toBeNull()
		expect(
			chooseSingleIngredient([
				detection('carrot', 0.7),
				detection('potato', 0.6),
			]),
		).toBeNull()
		expect(
			chooseSingleIngredient([
				detection('carrot', 0.8),
				detection('potato', 0.6),
			])?.name,
		).toBe('carrot')
	})

	it('deduplicates normalized names and ranks at most three valid names', () => {
		const values = [
			detection(' carrot ', 0.42),
			detection('CARROT', 0.48),
			detection('potato', 0.4),
			detection('apple', 0.3),
			detection('lemon', 0.25),
			detection('bad', NaN),
			detection('too low', 0.1),
			detection('bad score', 2),
			detection(' ', 0.9),
		]
		expect(reviewableIngredientNames(values)).toEqual([
			'CARROT',
			'potato',
			'apple',
		])
		expect(chooseSingleIngredient(values.slice(0, 4))).toBeNull()
	})

	it('keeps distinct accented names and rejects control characters and oversized names', () => {
		expect(
			reviewableIngredientNames([
				detection('cà rốt', 0.4),
				detection('ca rot', 0.3),
				detection('cà rốt'.normalize('NFD'), 0.35),
				detection('bad' + String.fromCharCode(1) + 'name', 0.6),
				detection('x'.repeat(121), 0.6),
			]),
		).toEqual(['cà rốt', 'ca rot'])
	})
})
