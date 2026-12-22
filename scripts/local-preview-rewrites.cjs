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

// These exact authenticated routes let the local preview use the monolith
// through the same origin. Keep this list narrow: do not add a catch-all API
// rewrite because /api/v1/[...aiPath] is the server-side AI proxy.
const LOCAL_PREVIEW_AUTH_PATHS = [
	'/api/v1/auth/login',
	'/api/v1/auth/refresh-token',
	'/api/v1/auth/me',
	'/api/v1/auth/logout',
	'/api/v1/auth/settings',
	'/api/v1/auth/settings/cooking',
	'/api/v1/auth/profile-only/:userId([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})',
]

// The M-03 thesis panel reads the reviewed Butter/Coconut Oil endpoints. The
// M-02 Lemon/Lime scan case also needs its two exact FooDB profiles. Keep all
// product composition reads enumerated; other Food IDs remain unavailable.
const LOCAL_PREVIEW_RESEARCH_PATHS = [
	'/api/v1/knowledge/product/pair-identities',
	'/api/v1/knowledge/product/foods',
	'/api/v1/knowledge/product/foods/54/compounds',
	'/api/v1/knowledge/product/foods/53/compounds',
	'/api/v1/knowledge/product/foods/667/compounds',
	'/api/v1/knowledge/product/foods/973/compounds',
	'/api/v1/graph/evidence',
	'/api/v1/graph/evidence/snapshot',
]

const LOCAL_PREVIEW_COOK_PATHS = [
	'/api/v1/cooking-sessions',
	'/api/v1/cooking-sessions/current',
	'/api/v1/cooking-sessions/:sessionId',
	'/api/v1/cooking-sessions/:sessionId/abandon',
]

// Read-only app-shell requests used by the signed-in recipe detail page.
// Each route below has a matching local monolith controller; list them
// individually so unrelated API traffic still cannot fall through to it.
const LOCAL_PREVIEW_APP_SHELL_PATHS = [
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

	return [
		...LOCAL_PREVIEW_GUEST_PATHS,
		...LOCAL_PREVIEW_AUTH_PATHS,
		...LOCAL_PREVIEW_RESEARCH_PATHS,
		...LOCAL_PREVIEW_COOK_PATHS,
		...LOCAL_PREVIEW_APP_SHELL_PATHS,
	].map(path => ({
		source: path,
		destination: `${backend.origin}${path}`,
	}))
}

module.exports = { createLocalPreviewBeforeFilesRewrites }
