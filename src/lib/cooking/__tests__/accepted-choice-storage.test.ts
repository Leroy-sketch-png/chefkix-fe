import {
	clearAcceptedCookChoices,
	readAcceptedCookChoices,
	removeAcceptedCookChoice,
	writeAcceptedCookChoice,
} from '../accepted-choice-storage'

describe('accepted cook choice storage', () => {
	beforeEach(() => localStorage.clear())

	it('keeps accepted choices scoped to one owner, session, and recipe', () => {
		const record = {
			ownerId: 'owner-1',
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 2,
			originalIngredient: 'lime',
			substituteIngredient: 'lemon',
			persistedProviderChoice: true as const,
		}
		expect(writeAcceptedCookChoice(record)).toBe(true)
		expect(readAcceptedCookChoices('owner-1', 'session-1', 'recipe-1')).toEqual([
			expect.objectContaining({
				stepNumber: 2,
				originalIngredient: 'lime',
				substituteIngredient: 'lemon',
			}),
		])
		expect(readAcceptedCookChoices('owner-2', 'session-1', 'recipe-1')).toEqual([])
		expect(readAcceptedCookChoices('owner-1', 'session-2', 'recipe-1')).toEqual([])
		expect(readAcceptedCookChoices('owner-1', 'session-1', 'recipe-2')).toEqual([])

		removeAcceptedCookChoice(record)
		expect(readAcceptedCookChoices('owner-1', 'session-1', 'recipe-1')).toEqual([])
	})

	it('rejects malformed records and clears only the exact scope', () => {
		expect(
			writeAcceptedCookChoice({
				ownerId: 'owner-1',
				sessionId: 'session-1',
				recipeId: 'recipe-1',
				stepNumber: 0,
				originalIngredient: 'lime',
				substituteIngredient: 'lemon',
				persistedProviderChoice: true,
			}),
		).toBe(false)
		const first = {
			ownerId: 'owner-1',
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 1,
			originalIngredient: 'salt',
			substituteIngredient: 'sugar',
			persistedProviderChoice: true as const,
		}
		const second = { ...first, recipeId: 'recipe-2' }
		writeAcceptedCookChoice(first)
		writeAcceptedCookChoice(second)
		clearAcceptedCookChoices('owner-1', 'session-1', 'recipe-1')
		expect(readAcceptedCookChoices('owner-1', 'session-1', 'recipe-1')).toEqual([])
		expect(readAcceptedCookChoices('owner-1', 'session-1', 'recipe-2')).toHaveLength(1)
	})
})
