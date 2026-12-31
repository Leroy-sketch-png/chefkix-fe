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

	it('does not let an older tab undo a newer substitute at the same step', () => {
		const older = {
			ownerId: 'owner-1',
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 2,
			originalIngredient: 'butter',
			substituteIngredient: 'olive oil',
			persistedProviderChoice: true as const,
		}
		const newer = { ...older, substituteIngredient: 'coconut oil' }

		expect(writeAcceptedCookChoice(older)).toBe(true)
		expect(writeAcceptedCookChoice(newer)).toBe(true)
		removeAcceptedCookChoice(older)

		expect(readAcceptedCookChoices('owner-1', 'session-1', 'recipe-1')).toEqual([
			expect.objectContaining({ substituteIngredient: 'coconut oil' }),
		])
	})
})
