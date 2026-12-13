import { getMyProfileWithAccessToken } from '@/services/profile'
import { useAuthStore } from '@/store/authStore'

let generation = 0
let active: { ownerId: string; token: string } | null = null
let lastRead: { ownerId: string; at: number } | null = null

export async function refreshCookingBalance(
	ownerId: string,
	mode: 'once' | 'settlement' | 'entry' = 'once',
): Promise<void> {
	const atStart = useAuthStore.getState()
	const token = atStart.accessToken
	if (
		!token ||
		!atStart.isAuthenticated ||
		atStart.isLoggingOut ||
		atStart.user?.userId !== ownerId
	)
		return
	if (
		mode === 'entry' &&
		((active?.ownerId === ownerId && active.token === token) ||
			(lastRead?.ownerId === ownerId &&
				Date.now() - lastRead.at < 2000))
	)
		return

	const read = ++generation
	active = { ownerId, token }
	let expected = atStart.user.statistics
	const delays = mode === 'settlement' ? [0, 1500, 3500] : [0]
	const current = () => {
		const auth = useAuthStore.getState()
		return read === generation &&
			auth.isAuthenticated &&
			!auth.isLoggingOut &&
			auth.user?.userId === ownerId &&
			auth.accessToken === token &&
			auth.user.statistics === expected
			? auth
			: null
	}

	try {
		for (const delay of delays) {
			if (delay) await new Promise(resolve => setTimeout(resolve, delay))
			if (!current()) return
			let profile: Awaited<ReturnType<typeof getMyProfileWithAccessToken>>
			try {
				profile = await getMyProfileWithAccessToken(token, { fresh: true })
			} catch {
				continue
			}
			const auth = current()
			if (!auth?.user) return
			const stats = profile?.data?.statistics
			if (
				!profile?.success ||
				profile.data?.userId !== ownerId ||
				!stats ||
				!Number.isFinite(stats.currentXP) ||
				stats.currentXP < 0 ||
				!Number.isFinite(stats.currentXPGoal) ||
				stats.currentXPGoal <= 0 ||
				!Number.isInteger(stats.currentLevel) ||
				stats.currentLevel < 1 ||
				!Number.isInteger(stats.streakCount) ||
				stats.streakCount < 0
			)
				continue
			lastRead = { ownerId, at: Date.now() }

			const changed =
				stats.currentXP !== expected?.currentXP ||
				stats.currentXPGoal !== expected?.currentXPGoal ||
				stats.currentLevel !== expected?.currentLevel
			if (changed || stats.streakCount !== expected?.streakCount) {
				expected = {
					...auth.user.statistics,
					currentXP: stats.currentXP,
					currentXPGoal: stats.currentXPGoal,
					currentLevel: stats.currentLevel,
					streakCount: stats.streakCount,
				}
				auth.setUser({ ...auth.user, statistics: expected })
			}
			// An intermediate change might be a different award (including completion).
			// Read the whole bounded settlement window; never infer attribution.
		}
	} finally {
		if (read === generation) active = null
	}
}
