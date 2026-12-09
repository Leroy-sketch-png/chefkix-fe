'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { ScrollToTop } from '@/components/ui/scroll-to-top'
import { TopLoadingBar } from '@/components/ui/top-loading-bar'
import { OfflineBanner } from '@/components/ui/offline-banner'
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal'
import { PremiumUpgradeModal } from '@/components/premium/PremiumUpgradeModal'
import { CookieConsent } from '@/components/ui/cookie-consent'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useUiStore } from '@/store/uiStore'
import { useGlobalShortcuts } from '@/hooks/useGlobalShortcuts'
import { useRouteNavigationProgress } from '@/hooks/useRouteNavigationProgress'

/**
 * Global UI enhancements — scroll-to-top, route loading bar, offline banner.
 * Place once in root layout.
 */
export function GlobalUIEnhancements() {
	const pathname = usePathname()
	const { isOffline } = useOnlineStatus()
	const isNavigating = useRouteNavigationProgress(pathname)
	const authGateOpen = useUiStore(s => s.authGateOpen)
	const authGateAction = useUiStore(s => s.authGateAction)
	const closeAuthGate = useUiStore(s => s.closeAuthGate)
	const premiumGateOpen = useUiStore(s => s.premiumGateOpen)
	const premiumGateFeature = useUiStore(s => s.premiumGateFeature)
	const closePremiumGate = useUiStore(s => s.closePremiumGate)
	useGlobalShortcuts()

	useEffect(() => {
		if (process.env.NODE_ENV !== 'development') return

		import('@/lib/design-system-rules').then(({ validateTokenUsage }) => {
			validateTokenUsage()
		})
	}, [pathname])

	return (
		<>
			<TopLoadingBar isLoading={isNavigating} />
			<ScrollToTop />
			<OfflineBanner isOffline={isOffline} />
			<AuthRequiredModal
				isOpen={authGateOpen}
				onClose={closeAuthGate}
				action={authGateAction}
				returnTo={pathname}
			/>
			<PremiumUpgradeModal
				isOpen={premiumGateOpen}
				onClose={closePremiumGate}
				featureName={premiumGateFeature}
			/>
			<CookieConsent />
		</>
	)
}
