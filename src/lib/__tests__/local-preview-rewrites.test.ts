const {
	createLocalPreviewBeforeFilesRewrites,
} = require('../../../scripts/local-preview-rewrites.cjs') as {
	createLocalPreviewBeforeFilesRewrites: (
		enabled: boolean,
		backendUrl?: string,
	) => Array<{ source: string; destination: string }>
}

describe('local preview guest API rewrites', () => {
	it('routes only explicit public discovery endpoints to the loopback backend', () => {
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
		expect(sources.some(source => source.includes(':path*'))).toBe(false)
	})

	it('is disabled outside local preview and rejects non-loopback destinations', () => {
		expect(createLocalPreviewBeforeFilesRewrites(false, 'https://api.example.com')).toEqual([])
		expect(() =>
			createLocalPreviewBeforeFilesRewrites(true, 'https://api.example.com'),
		).toThrow('HTTP loopback origin')
	})
})
