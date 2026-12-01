const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

const LOCAL_PREVIEW_GUEST_PATHS = [
	'/api/v1/recipes',
	'/api/v1/recipes/trending',
	'/api/v1/recipes/:id([0-9a-fA-F]{24})',
	'/api/v1/posts/all',
	'/api/v1/search',
	'/api/v1/search/trending',
	'/api/v1/knowledge/ingredients/:name/substitutions',
]

function createLocalPreviewBeforeFilesRewrites(enabled, backendUrl) {
	if (!enabled) return []

	const backend = new URL(backendUrl || 'http://localhost:8080')
	if (
		backend.protocol !== 'http:' ||
		!LOCAL_HOSTS.has(backend.hostname) ||
		backend.username ||
		backend.password ||
		backend.pathname !== '/' ||
		backend.search ||
		backend.hash
	) {
		throw new Error('Local preview backend must be an HTTP loopback origin')
	}

	return LOCAL_PREVIEW_GUEST_PATHS.map(path => ({
		source: path,
		destination: `${backend.origin}${path}`,
	}))
}

module.exports = { createLocalPreviewBeforeFilesRewrites }
