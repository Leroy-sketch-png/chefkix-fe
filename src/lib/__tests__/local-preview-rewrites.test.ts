const { createLocalPreviewBeforeFilesRewrites } =
	require('../../../scripts/local-preview-rewrites.cjs') as {
		createLocalPreviewBeforeFilesRewrites: (
			enabled: boolean,
			backendUrl?: string,
		) => Array<{ source: string; destination: string }>
	}

describe('local preview guest API rewrites', () => {
	it('routes only explicit local discovery, auth, research, cooking, and app-shell endpoints to the loopback backend', () => {
		const rewrites = createLocalPreviewBeforeFilesRewrites(
			true,
			'http://127.0.0.1:8080',
		)

		expect(rewrites).toEqual([
			{
				source: '/api/v1/recipes',
				destination: 'http://127.0.0.1:8080/api/v1/recipes',
			},
			{
				source: '/api/v1/recipes/trending',
				destination: 'http://127.0.0.1:8080/api/v1/recipes/trending',
			},
			{
				source: '/api/v1/recipes/:id([0-9a-fA-F]{24})',
				destination:
					'http://127.0.0.1:8080/api/v1/recipes/:id([0-9a-fA-F]{24})',
			},
			{
				source: '/api/v1/posts/all',
				destination: 'http://127.0.0.1:8080/api/v1/posts/all',
			},
			{
				source: '/api/v1/search',
				destination: 'http://127.0.0.1:8080/api/v1/search',
			},
			{
				source: '/api/v1/search/trending',
				destination: 'http://127.0.0.1:8080/api/v1/search/trending',
			},
			{
				source: '/api/v1/knowledge/ingredients/:name/substitutions',
				destination:
					'http://127.0.0.1:8080/api/v1/knowledge/ingredients/:name/substitutions',
			},
			...[
				'/api/v1/auth/login',
				'/api/v1/auth/refresh-token',
				'/api/v1/auth/me',
				'/api/v1/auth/logout',
				'/api/v1/auth/settings',
				'/api/v1/auth/settings/cooking',
				'/api/v1/auth/profile-only/:userId([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})',
				'/api/v1/knowledge/product/pair-identities',
				'/api/v1/knowledge/product/foods',
				'/api/v1/knowledge/product/foods/54/compounds',
				'/api/v1/knowledge/product/foods/53/compounds',
				'/api/v1/knowledge/product/foods/667/compounds',
				'/api/v1/knowledge/product/foods/973/compounds',
				'/api/v1/graph/evidence',
				'/api/v1/graph/evidence/snapshot',
				'/api/v1/cooking-sessions',
				'/api/v1/cooking-sessions/current',
				'/api/v1/cooking-sessions/:sessionId',
				'/api/v1/cooking-sessions/:sessionId/abandon',
				'/api/v1/chat/conversations/my-conversations',
				'/api/v1/notification/unread-count',
				'/api/v1/social/suggested',
				'/api/v1/social/blocked-users',
				'/api/v1/challenges/today',
				'/api/v1/presence/friends',
				'/api/v1/presence/friends/cooking',
				'/api/v1/auth/settings/app',
				'/api/v1/cooking-sessions/friends-active',
				'/api/v1/cooking-rooms/friends-active',
				'/api/v1/recipes/:id([0-9a-fA-F]{24})/social-proof',
				'/api/v1/shopping-lists/ingredient-links',
				'/api/v1/presence/heartbeat',
				'/api/v1/presence/offline',
			].map(path => ({
				source: path,
				destination: `http://127.0.0.1:8080${path}`,
			})),
		])
	})

	it('does not shadow the AI catch-all or forward any other API path', () => {
		const rewrites = createLocalPreviewBeforeFilesRewrites(
			true,
			'http://localhost:8080',
		)
		const sources = rewrites.map(({ source }) => source)

		expect(sources).not.toContain('/api/v1/:path*')
		expect(sources).not.toContain('/api/v1/suggest_substitutions')
		expect(sources).not.toContain('/api/v1/food-vision/analyze')
		expect(sources).not.toContain('/api/v1/knowledge/product/:path*')
		expect(sources).not.toContain(
			'/api/v1/knowledge/product/foods/:foodId/compounds',
		)
		expect(sources.some(source => source.includes(':path*'))).toBe(false)
	})

	it('is disabled outside local preview and rejects non-loopback destinations', () => {
		expect(
			createLocalPreviewBeforeFilesRewrites(false, 'https://api.example.com'),
		).toEqual([])
		expect(() =>
			createLocalPreviewBeforeFilesRewrites(true, 'https://api.example.com'),
		).toThrow('HTTP loopback origin')
	})
})
