import { getCookingXpCredit } from '@/services/cookingSession'
import { useAuthStore } from '@/store/authStore'

export type CookingShareCredit =
	| { kind: 'recorded'; creditedXp: number | null }
	| { kind: 'pending' | 'unverified' | 'stale' }

export async function waitForCookingShareCredit(
	ownerId: string,
	sessionId: string,
	postId: string,
	isCurrentScope: () => boolean,
): Promise<CookingShareCredit> {
	const initial = useAuthStore.getState()
	const token = initial.accessToken
	const current = () => {
		const auth = useAuthStore.getState()
		return (
			isCurrentScope() &&
			!!token &&
			auth.isAuthenticated &&
			!auth.isLoggingOut &&
			auth.user?.userId === ownerId &&
			auth.accessToken === token
		)
	}
	let pending = false
	for (const delay of [0, 1200, 2800]) {
		if (delay) await new Promise(resolve => setTimeout(resolve, delay))
		if (!current()) return { kind: 'stale' }
		const receipt = await getCookingXpCredit(sessionId, postId)
		if (!current()) return { kind: 'stale' }
		if (receipt.kind === 'unavailable') {
			if (!receipt.retryable) return { kind: 'unverified' }
			pending = false
			continue
		}
		const link = receipt.data.cook.link
		pending = link?.state === 'UNCONFIRMED'
		if (link?.state === 'RECORDED')
			return { kind: 'recorded', creditedXp: link.creditedXp ?? null }
		if (link?.state === 'LEGACY_UNKNOWN') return { kind: 'unverified' }
	}
	return { kind: pending ? 'pending' : 'unverified' }
}
