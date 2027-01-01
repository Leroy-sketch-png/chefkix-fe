import { hasConsistentQuality } from '@/lib/recipe-quality'

it('distinguishes missing, contradictory and genuine zero scores', () => {
	expect(hasConsistentQuality('NEEDS_WORK', 0)).toBe(false)
	expect(hasConsistentQuality('Needs Work', undefined)).toBe(false)
	expect(hasConsistentQuality('DRAFT_QUALITY', 0)).toBe(true)
	expect(hasConsistentQuality('NEEDS_WORK', 40)).toBe(true)
	expect(hasConsistentQuality('Needs Work', 64)).toBe(true)
	expect(hasConsistentQuality('Good', 65)).toBe(true)
	expect(hasConsistentQuality('FOOLPROOF', 85)).toBe(true)
	expect(hasConsistentQuality('Foolproof', 101)).toBe(false)
})
