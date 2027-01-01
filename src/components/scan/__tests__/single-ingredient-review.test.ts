import { chooseSingleIngredient, reviewableIngredientNames } from '@/lib/single-ingredient-scan'
import type { IngredientDetection } from '@/lib/types/ingredient-detection'

const detection = (name: string, confidence: number, id = name): IngredientDetection => ({
  id, name, confidence, boundingBox: { x: 0, y: 0, width: 1, height: 1 },
})

describe('manual review of uncertain detections', () => {
  it('deduplicates normalized names and ranks at most three valid names', () => {
    const values = [detection(' carrot ', .42), detection('CARROT', .48), detection('potato', .4),
      detection('apple', .3), detection('lemon', .25), detection('bad', NaN),
      detection('too low', .1), detection('bad score', 2), detection(' ', .9)]
    expect(reviewableIngredientNames(values)).toEqual(['CARROT', 'potato', 'apple'])
    expect(chooseSingleIngredient(values.slice(0, 4))).toBeNull()
  })

  it('keeps distinct accented names and rejects control characters and oversized names', () => {
    expect(reviewableIngredientNames([
      detection('cà rốt', .4), detection('ca rot', .3), detection('cà rốt'.normalize('NFD'), .35),
      detection('bad' + String.fromCharCode(1) + 'name', .6), detection('x'.repeat(121), .6),
    ])).toEqual(['cà rốt', 'ca rot'])
  })
})
