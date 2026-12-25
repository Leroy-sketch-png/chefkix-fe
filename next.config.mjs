import withPWA from '@ducanh2912/next-pwa'
import createNextIntlPlugin from 'next-intl/plugin'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
	createLocalPreviewBeforeFilesRewrites,
} = require('./scripts/local-preview-rewrites.cjs')

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')
const isDemoBuild = process.env.NEXT_PUBLIC_CHEFKIX_DEMO_PROFILE === '1'
const isLocalDevPreview =
	process.env.NODE_ENV === 'development' &&
	process.env.CHEFKIX_LOCAL_PREVIEW === '1'

/** @type {import('next').NextConfig} */
const nextConfig = {
	output: 'standalone',
	distDir: isLocalDevPreview
		? '.next-preview'
		: process.env.NODE_ENV === 'development'
			? '.next-dev'
			: '.next',
	devIndicators: false,
	async redirects() {
		return [
			{
				source: '/',
				destination: '/welcome',
				statusCode: 301,
			},
		]
	},
	async rewrites() {
		return {
			beforeFiles: createLocalPreviewBeforeFilesRewrites(
				isLocalDevPreview,
				process.env.BACKEND_URL,
			),
			fallback: [
				{
					source: '/api/v1/:path*',
					destination: `${process.env.BACKEND_URL || 'http://localhost:8080'}/api/v1/:path*`,
				},
			],
		}
	},
	typescript: {
		...(isLocalDevPreview ? { tsconfigPath: 'tsconfig.preview.json' } : {}),
		ignoreBuildErrors: process.env.CHEFKIX_SKIP_BUILD_TYPECHECK === '1',
	},
	images: {
		dangerouslyAllowSVG: true,
		contentDispositionType: 'attachment',
		contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
		remotePatterns: [
			{
				protocol: 'https',
				hostname: 'i.imgur.com',
			},
			{
				protocol: 'https',
				hostname: 'res.cloudinary.com',
			},
			{
				protocol: 'https',
				hostname: 'images.unsplash.com',
			},
			{
				protocol: 'https',
				hostname: 'example.com',
			},
			{
				protocol: 'https',
				hostname: 'cdn.chefkix.com',
			},
			{
				protocol: 'https',
				hostname: 'i.pravatar.cc',
			},
		],
	},
}

export default withPWA({
	dest: 'public',
	disable: process.env.NODE_ENV === 'development' || isDemoBuild,
	register: true,
	// Reconnect in place: the cooking session and pending operations have
	// their own online handlers. A reload here triggers the active cook guard.
	reloadOnOnline: false,
	skipWaiting: true,
	runtimeCaching: [
		{
			urlPattern: /^https:\/\/.*\.(?:png|jpg|jpeg|svg|gif|webp)$/,
			handler: 'CacheFirst',
			options: {
				cacheName: 'images',
				expiration: {
					maxEntries: 100,
					maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
				},
			},
		},
		{
			// Cache API responses for recipes
			urlPattern: /\/api\/v1\/recipes\/[^/]+$/,
			handler: 'NetworkFirst',
			options: {
				cacheName: 'recipe-details',
				networkTimeoutSeconds: 10,
				expiration: {
					maxEntries: 50,
					maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
				},
			},
		},
		{
			// Cache cooking session data for offline cooking
			urlPattern: /\/api\/v1\/cooking-sessions\/current/,
			handler: 'NetworkFirst',
			options: {
				cacheName: 'cooking-session',
				networkTimeoutSeconds: 5,
				expiration: {
					maxEntries: 5,
					maxAgeSeconds: 60 * 60 * 24, // 1 day
				},
			},
		},
		{
			// Cache user profile for offline display
			urlPattern: /\/api\/v1\/auth\/me$/,
			handler: 'NetworkFirst',
			options: {
				cacheName: 'user-profile',
				networkTimeoutSeconds: 5,
				expiration: {
					maxEntries: 1,
					maxAgeSeconds: 60 * 60 * 24, // 1 day
				},
			},
		},
	],
})(withNextIntl(nextConfig))
