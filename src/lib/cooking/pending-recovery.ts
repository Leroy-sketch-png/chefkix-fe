import type {
	CookingRecoveryDecisionRequest,
	CookingRecoveryDecision,
} from '@/services/cookingSession'

const key = 'chefkix-pending-recovery-v1'
export const RETRY_RECOVERY_EVENT = 'chefkix:retry-pending-recovery'
export type PendingUndo = {
	undoOf: string
	operationId: string
	expectedDecisionRevision: number
}
export const isPendingUndo = (raw: string | null) => !!raw?.startsWith('undo:')
const listeners = new Set<() => void>()
export function subscribePending(listener: () => void) {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}
export function pendingSnapshot() {
	try {
		return sessionStorage.getItem(key)
	} catch {
		return null
	}
}
export function discardPending(expected?: string) {
	if (expected && pendingSnapshot() !== expected) return
	try {
		sessionStorage.removeItem(key)
	} catch {
		return
	}
	listeners.forEach(fn => fn())
}

// Bind the typed operation to this tab's cook without storing user identifiers.
// This checksum detects accidental changes; authorization is always server-side.
async function fingerprint(owner: string, session: string, payload: string) {
	const bytes = new TextEncoder().encode(
		JSON.stringify([owner, session, payload]),
	)
	return Array.from(
		new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
		b => b.toString(16).padStart(2, '0'),
	).join('')
}
export async function stagePending(
	owner: string,
	session: string,
	request: CookingRecoveryDecisionRequest | PendingUndo,
	current: () => boolean,
) {
	const payload = JSON.stringify({ request, created: Date.now() })
	const raw =
		('undoOf' in request ? 'undo:' : '') +
		JSON.stringify([payload, await fingerprint(owner, session, payload)])
	if (!current() || pendingSnapshot()) return null
	try {
		sessionStorage.setItem(key, raw)
	} catch {
		return null
	}
	listeners.forEach(fn => fn())
	return raw
}
export async function readPending(
	raw: string,
	owner: string,
	session: string,
): Promise<CookingRecoveryDecisionRequest | PendingUndo | null> {
	try {
		if (raw.length > 2048) return null
		const [payload, digest] = JSON.parse(
			isPendingUndo(raw) ? raw.slice(5) : raw,
		)
		if (
			typeof payload !== 'string' ||
			(await fingerprint(owner, session, payload)) !== digest
		)
			return null
		const { request, created } = JSON.parse(payload)
		if ('undoOf' in request !== isPendingUndo(raw)) return null
		const age = Date.now() - created
		if (
			!Number.isSafeInteger(created) ||
			age < 0 ||
			age > 30 * 60_000 ||
			!Number.isSafeInteger(request.expectedDecisionRevision) ||
			request.expectedDecisionRevision < 0 ||
			!/^[-a-f0-9]{36}$/i.test(request.operationId)
		)
			return null
		return request
	} catch {
		return null
	}
}

export function matchesSave(
	request: CookingRecoveryDecisionRequest,
	data?: CookingRecoveryDecision | null,
) {
	return (
		!!data &&
		data.operationId === request.operationId &&
		data.decisionRevision === (request.expectedDecisionRevision ?? 0) + 1 &&
		data.recipeRevision === request.recipeRevision &&
		(data.profileRevision ?? null) === (request.profileRevision ?? null) &&
		data.currentStep === request.currentStep &&
		data.intent === request.intent &&
		JSON.stringify(data.supplyIndexes) ===
			JSON.stringify(request.supplyIndexes) &&
		JSON.stringify(data.supplyQualifiers) ===
			JSON.stringify(request.supplyQualifiers)
	)
}
