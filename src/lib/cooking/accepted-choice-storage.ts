import type { CookChoiceNote } from '@/store/cookingStore'

const STORAGE_PREFIX = 'chefkix-accepted-cook-choice:v1'
const MAX_RECORDS = 64

export type AcceptedCookChoiceRecord = Pick<
	CookChoiceNote,
	| 'sessionId'
	| 'recipeId'
	| 'stepNumber'
	| 'originalIngredient'
	| 'substituteIngredient'
	| 'persistedProviderChoice'
> & { ownerId: string }

const scopedKey = (ownerId: string, sessionId: string, recipeId: string) =>
	[STORAGE_PREFIX, ownerId, sessionId, recipeId]
		.map(value => encodeURIComponent(value))
		.join(':')

const storage = () =>
	typeof window === 'undefined' ? null : window.localStorage

const isRecord = (value: unknown): value is AcceptedCookChoiceRecord => {
	if (!value || typeof value !== 'object') return false
	const candidate = value as Partial<AcceptedCookChoiceRecord>
	return (
		typeof candidate.ownerId === 'string' && candidate.ownerId.length > 0 &&
		typeof candidate.sessionId === 'string' && candidate.sessionId.length > 0 &&
		typeof candidate.recipeId === 'string' && candidate.recipeId.length > 0 &&
		Number.isInteger(candidate.stepNumber) && candidate.stepNumber > 0 &&
		typeof candidate.originalIngredient === 'string' &&
		candidate.originalIngredient.trim().length > 0 &&
		typeof candidate.substituteIngredient === 'string' &&
		candidate.substituteIngredient.trim().length > 0 &&
		candidate.persistedProviderChoice === true
	)
}

export const readAcceptedCookChoices = (
	ownerId: string,
	sessionId: string,
	recipeId: string,
): Omit<CookChoiceNote, 'ownerId'>[] => {
	if (!ownerId || !sessionId || !recipeId) return []
	try {
		const raw = storage()?.getItem(scopedKey(ownerId, sessionId, recipeId))
		if (!raw) return []
		const parsed: unknown = JSON.parse(raw)
		if (!Array.isArray(parsed)) return []
		return parsed
			.filter(isRecord)
			.filter(
				note =>
					note.ownerId === ownerId &&
					note.sessionId === sessionId &&
					note.recipeId === recipeId,
			)
			.slice(0, MAX_RECORDS)
			.map(({ ownerId: _ownerId, ...note }) => note)
	} catch {
		return []
	}
}

export const writeAcceptedCookChoice = (
	record: AcceptedCookChoiceRecord,
): boolean => {
	if (!isRecord(record)) return false
	try {
		const existing = readAcceptedCookChoices(
			record.ownerId,
			record.sessionId,
			record.recipeId,
		).map(note => ({ ...note, ownerId: record.ownerId }))
		const next = [
			...existing.filter(
				note =>
					note.stepNumber !== record.stepNumber ||
					note.originalIngredient !== record.originalIngredient,
			),
			record,
		].slice(-MAX_RECORDS)
		storage()?.setItem(scopedKey(record.ownerId, record.sessionId, record.recipeId), JSON.stringify(next))
		return true
	} catch {
		return false
	}
}

export const removeAcceptedCookChoice = (
	record: Pick<
		AcceptedCookChoiceRecord,
		| 'ownerId'
		| 'sessionId'
		| 'recipeId'
		| 'stepNumber'
		| 'originalIngredient'
		| 'substituteIngredient'
	>,
) => {
	try {
		const next = readAcceptedCookChoices(
			record.ownerId,
			record.sessionId,
			record.recipeId,
		)
			.filter(
				note =>
					note.stepNumber !== record.stepNumber ||
					note.originalIngredient !== record.originalIngredient ||
					note.substituteIngredient !== record.substituteIngredient,
			)
			.map(note => ({ ...note, ownerId: record.ownerId }))
		const target = storage()
		if (!target) return
		if (next.length === 0) target.removeItem(scopedKey(record.ownerId, record.sessionId, record.recipeId))
		else target.setItem(scopedKey(record.ownerId, record.sessionId, record.recipeId), JSON.stringify(next))
	} catch {
		// Local persistence is best effort; the server/session guards remain authoritative.
	}
}

export const clearAcceptedCookChoices = (
	ownerId: string | null | undefined,
	sessionId: string | null | undefined,
	recipeId: string | null | undefined,
) => {
	if (!ownerId || !sessionId || !recipeId) return
	try {
		storage()?.removeItem(scopedKey(ownerId, sessionId, recipeId))
	} catch {
		// Ignore unavailable or restricted browser storage.
	}
}

export const clearAcceptedCookChoicesForOwner = (
	ownerId: string | null | undefined,
) => {
	if (!ownerId) return
	try {
		const target = storage()
		if (!target) return
		const prefix = `${encodeURIComponent(STORAGE_PREFIX)}:${encodeURIComponent(ownerId)}:`
		for (let index = target.length - 1; index >= 0; index -= 1) {
			const key = target.key(index)
			if (key?.startsWith(prefix)) target.removeItem(key)
		}
	} catch {
		// Ignore unavailable or restricted browser storage.
	}
}
