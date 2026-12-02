import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/plus-jakarta-sans/wght.css'
import '@fontsource-variable/space-grotesk/wght.css'
import '@fontsource-variable/playfair-display/wght.css'
import './globals.css'
import { AuthProvider } from '@/components/providers/AuthProvider'
import { TokenRefreshProvider } from '@/components/providers/TokenRefreshProvider'
import { CelebrationProvider } from '@/components/providers/CelebrationProvider'
import { NetworkStatusProvider } from '@/components/providers/NetworkStatusProvider'
import { BlockedUsersProvider } from '@/components/providers/BlockedUsersProvider'
import { LiveAnnouncerProvider } from '@/components/a11y/LiveAnnouncer'
import { ReducedMotionProvider } from '@/components/providers/ReducedMotionProvider'
import { RuntimePreferencesProvider } from '@/components/providers/RuntimePreferencesProvider'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { Toaster } from 'sonner'
import { GlobalUIEnhancements } from '@/components/shared/GlobalUIEnhancements'
import { DemoCockpitRuntime } from '@/components/dev/DemoCockpitRuntime'

const fontVariables = {
	'--font-family': '"Plus Jakarta Sans Variable", system-ui, sans-serif',
	'--font-display': '"Space Grotesk Variable", system-ui, sans-serif',
	'--font-serif': '"Playfair Display Variable", Georgia, serif',
} as React.CSSProperties

export const metadata: Metadata = {
	metadataBase: new URL(
		process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
	),
	title: {
		default: 'Chefkix - Gamified Cooking Recipes & Community',
		template: '%s | Chefkix',
	},
	description:
		'Transform cooking into an interactive game! Follow step-by-step recipes with timers, earn badges, level up, and connect with a community of food enthusiasts.',
	manifest: '/manifest.json',
	keywords: [
		'cooking recipes',
		'gamified cooking',
		'step-by-step recipes',
		'cooking community',
		'cooking timers',
		'recipe sharing',
		'culinary challenges',
	],
	authors: [{ name: 'Chefkix Team' }],
	openGraph: {
		type: 'website',
		locale: 'en_US',
		siteName: 'Chefkix',
		title: 'Chefkix - Gamified Cooking Recipes',
		description:
			'Transform cooking into an interactive game! Earn badges, level up, and master recipes with our step-by-step cooking platform.',
	},
	twitter: {
		card: 'summary_large_image',
		title: 'Chefkix - Gamified Cooking Recipes',
		description:
			'Transform cooking into an interactive game! Earn badges and master recipes.',
	},
	robots: {
		index: true,
		follow: true,
	},
	icons: {
		icon: [
			{ url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
			{ url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
		],
	},
}

export const viewport: Viewport = {
	width: 'device-width',
	initialScale: 1,
	themeColor: [
		{ media: '(prefers-color-scheme: light)', color: '#ff5a36' },
		{ media: '(prefers-color-scheme: dark)', color: '#0f0d0c' },
	],
}

export default async function RootLayout({
	children,
}: {
	children: React.ReactNode
}) {
	const locale = await getLocale()
	const messages = await getMessages()

	return (
		<html
			lang={locale}
			data-scroll-behavior='smooth'
			suppressHydrationWarning
			style={{ ...fontVariables, position: 'relative' }}
		>
			<head>
				<script
					dangerouslySetInnerHTML={{
						__html: `(function(){try{var t=localStorage.getItem('theme');if(t==='dark'||(t==='system'||!t)&&window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.classList.add('dark')}}catch(e){}})()`,
					}}
				/>
				{process.env.NEXT_PUBLIC_CHEFKIX_DEMO_PROFILE === '1' ? (
					<script
						dangerouslySetInnerHTML={{
							__html: `(function(){if(!('serviceWorker'in navigator))return;window.addEventListener('load',function(){navigator.serviceWorker.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.unregister()}))}).catch(function(){});if('caches'in window){caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).catch(function(){})}})})()`,
						}}
					/>
				) : null}
			</head>
			<body className='relative font-sans antialiased'>
				{/* Skip to main content link - WCAG 2.4.1 */}
				<a
					href='#main-content'
					className='sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-tooltip focus:rounded-radius-sm focus:bg-brand focus:px-4 focus:py-2 focus:text-white focus:shadow-warm'
				>
					Skip to main content
				</a>
				<NextIntlClientProvider messages={messages}>
					<AuthProvider>
						<TokenRefreshProvider>
							<BlockedUsersProvider>
								<CelebrationProvider>
									<LiveAnnouncerProvider>
										<ReducedMotionProvider>
											<RuntimePreferencesProvider>
												{children}
												<NetworkStatusProvider />
												<GlobalUIEnhancements />
												<DemoCockpitRuntime />
											</RuntimePreferencesProvider>
										</ReducedMotionProvider>
									</LiveAnnouncerProvider>
								</CelebrationProvider>
							</BlockedUsersProvider>
						</TokenRefreshProvider>
					</AuthProvider>
				</NextIntlClientProvider>
				<Toaster position='bottom-center' />
			</body>
		</html>
	)
}
