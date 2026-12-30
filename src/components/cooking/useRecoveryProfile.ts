import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { getCookingPreferences } from '@/services/settings'
import { useAuthStore } from '@/store/authStore'

type Profile = { owner: string; dietary: string[]; allergies: string[] }

function parseProfile(owner: string, result: Awaited<ReturnType<typeof getCookingPreferences>>): Profile | null {
	const data = result.data
	if (!result.success || !Array.isArray(data?.dietaryRestrictions) || !Array.isArray(data?.allergies) ||
		!data.dietaryRestrictions.every(v => typeof v === 'string' && v.trim()) ||
		!data.allergies.every(v => typeof v === 'string' && v.trim())) return null
	return { owner, dietary: [...data.dietaryRestrictions], allergies: [...data.allergies] }
}

/** Never interpret a missing, stale, or malformed settings response as no restrictions. */
export function useRecoveryProfile(enabled: boolean, owner: string | null) {
	const [profile, setProfile] = useState<Profile | null>(null)
	const live = useRef<Profile | null>(null)
	useLayoutEffect(() => {
		let generation = 0
		let mounted = true
		const refresh = () => {
			const attempt = ++generation
			live.current = null
			setProfile(null)
			if (!enabled || !owner || document.visibilityState === 'hidden') return
			void getCookingPreferences().then(result => {
				const auth = useAuthStore.getState()
				if (
					!mounted || attempt !== generation ||
					!auth.isAuthenticated || auth.isLoggingOut || auth.user?.userId !== owner
				) return
				const next = parseProfile(owner, result)
				live.current = next
				setProfile(next)
			}).catch(() => undefined)
		}
		refresh()
		window.addEventListener('focus', refresh)
		document.addEventListener('visibilitychange', refresh)
		return () => {
			mounted = false
			generation++
			live.current = null
			window.removeEventListener('focus', refresh)
			document.removeEventListener('visibilitychange', refresh)
		}
	}, [enabled, owner])
	const isVerified = useCallback(() => {
		const auth = useAuthStore.getState()
		return !!profile && live.current === profile && profile.owner === owner &&
			auth.isAuthenticated && !auth.isLoggingOut && auth.user?.userId === owner &&
			document.visibilityState !== 'hidden'
	}, [profile, owner])
	const verifyFresh = useCallback(async () => {
		if (!profile || !owner || !isVerified()) return false
		let next: Profile | null = null
		try { next = parseProfile(owner, await getCookingPreferences()) } catch { /* fail closed */ }
		if (!isVerified()) return false
		if (!next || JSON.stringify(next) !== JSON.stringify(profile)) {
			live.current = next
			setProfile(next)
			return false
		}
		return true
	}, [profile, owner, isVerified])
	return { profile: profile?.owner === owner ? profile : null, isVerified, verifyFresh }
}
