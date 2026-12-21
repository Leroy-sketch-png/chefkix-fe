import { expect, test } from '@playwright/test'
import { createServer, IncomingMessage, ServerResponse } from 'node:http'

// This fixture accepts only loopback traffic and never uses a real account.
const ownerId = 'recovery-cook'
const sessionId = 'recovery-session'
const postId = 'recovery-post'
const caption = 'A locally tested cooking post'
const origin = 'http://127.0.0.1:3217'
const token = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: ownerId, iat: 1700000000, exp: 4102444800 })).toString('base64url')}.local`

test('reconciles a lost create response across two reconnecting tabs', async ({
	context,
	page,
}) => {
	let created = 0
	let createRequests = 0
	let linked = false
	let linkWrites = 0
	let lookupAvailable = false
	let successfulLookups = 0
	const lookupPaths: string[] = []
	const waiting: Array<() => void> = []
	const cors = {
		'access-control-allow-origin': origin,
		'access-control-allow-credentials': 'true',
		'access-control-allow-methods': 'GET, POST, OPTIONS',
		'access-control-allow-headers': 'authorization, content-type',
		'content-type': 'application/json',
	}
	const respond = (res: ServerResponse, status: number, data: unknown) => {
		res.writeHead(status, cors)
		res.end(JSON.stringify(data))
	}
	const ok = (res: ServerResponse, data: unknown) =>
		respond(res, 200, { success: true, statusCode: 200, data })
	const body = async (req: IncomingMessage) => {
		const chunks: Buffer[] = []
		for await (const chunk of req) chunks.push(Buffer.from(chunk))
		return Buffer.concat(chunks)
	}
	const server = createServer((req, res) => {
		void (async () => {
			const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
			if (req.method === 'OPTIONS') return respond(res, 204, null)
			if (req.headers.authorization !== `Bearer ${token}`)
				return respond(res, 401, { success: false, statusCode: 401 })
			if (
				req.method === 'GET' &&
				path === `/api/v1/cooking-sessions/${sessionId}`
			)
				return ok(res, {
					sessionId,
					recipeId: 'recovery-recipe',
					recipe: {
						id: 'recovery-recipe',
						title: 'Recovery recipe',
						coverImageUrl: [],
					},
					status: linked ? 'posted' : 'completed',
					...(linked && { postId }),
					pendingXp: linked ? 0 : 80,
				})
			if (req.method === 'POST' && path === '/api/v1/posts') {
				createRequests++
				const bytes = await body(req)
				const form = await new Response(new Uint8Array(bytes), {
					headers: { 'content-type': req.headers['content-type'] ?? '' },
				}).formData()
				if (
					form.get('sessionId') !== sessionId ||
					form.get('content') !== caption ||
					form.get('postType') !== 'RECENT_COOK' ||
					created !== 0
				)
					return respond(res, 409, { success: false, statusCode: 409 })
				created++
				// Commit, then truncate the response so the browser cannot know the result.
				res.writeHead(200, { ...cors, 'content-length': '1000' })
				res.write('{"success":')
				setTimeout(() => res.destroy(), 30)
				return
			}
			if (req.method === 'GET' && path.includes('/posts/cooking-session/')) {
				lookupPaths.push(path)
				if (
					path !== `/api/v1/posts/cooking-session/${sessionId}` ||
					!lookupAvailable
				)
					return respond(res, 503, { success: false, statusCode: 503 })
				successfulLookups++
				// Release both reconnect lookups together to exercise overlapping recovery.
				if (successfulLookups < 2)
					await new Promise<void>(resolve => waiting.push(resolve))
				else waiting.splice(0).forEach(resolve => resolve())
				return ok(res, {
					userId: ownerId,
					sessionId,
					postId: created ? postId : null,
				})
			}
			if (
				req.method === 'POST' &&
				path === `/api/v1/cooking-sessions/${sessionId}/link-post`
			) {
				const value = JSON.parse((await body(req)).toString()) as {
					postId?: string
				}
				if (!created || value.postId !== postId)
					return respond(res, 409, { success: false, statusCode: 409 })
				if (!linked) linkWrites++
				linked = true
				return ok(res, { sessionId, postId, xpAwarded: 0 })
			}
			return respond(res, 404, { success: false, statusCode: 404 })
		})().catch(() => {
			if (!res.headersSent)
				respond(res, 500, { success: false, statusCode: 500 })
			else res.destroy()
		})
	})
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(3218, '127.0.0.1', resolve)
	})
	try {
		await context.route('**/*', async route => {
			const url = new URL(route.request().url())
			if (url.pathname === '/api/v1/ml/content-guard' && url.origin === origin)
				return route.fulfill({
					status: 200,
					json: { success: true, statusCode: 200, data: { action: 'approve' } },
				})
			if (url.hostname !== '127.0.0.1') return route.abort()
			return route.continue()
		})
		await context.addInitScript(
			({ ownerId, token }) => {
				const user = {
					userId: ownerId,
					username: 'local-cook',
					displayName: 'Local Cook',
					avatarUrl: '',
				}
				localStorage.setItem(
					'auth-storage',
					JSON.stringify({
						state: {
							isAuthenticated: true,
							accessToken: token,
							user,
							isLoading: false,
						},
						version: 0,
					}),
				)
			},
			{ ownerId, token },
		)
		await page.goto(`/post/new?session=${sessionId}`, {
			waitUntil: 'domcontentloaded',
		})
		await page.getByTestId('post-composer-caption').fill(caption)
		await page.getByTestId('post-composer-submit').click()
		await expect.poll(() => created).toBe(1)
		await expect.poll(() => lookupPaths.length).toBeGreaterThan(0)
		expect(lookupPaths).toContain(`/api/v1/posts/cooking-session/${sessionId}`)
		await expect(page.getByTestId('post-composer-submit')).toBeDisabled()
		const second = await context.newPage()
		await second.goto(`/post/new?session=${sessionId}`, {
			waitUntil: 'domcontentloaded',
		})
		await expect(second.getByTestId('post-composer-caption')).toHaveValue(
			caption,
		)
		await expect(second.getByTestId('post-composer-submit')).toBeDisabled()
		await expect.poll(() => lookupPaths.length).toBeGreaterThanOrEqual(2)
		await context.setOffline(true)
		lookupAvailable = true
		await context.setOffline(false)
		await expect(
			page.getByText(/existing cooking post was linked/i),
		).toBeVisible()
		await expect(
			second.getByText(/existing cooking post was linked/i),
		).toBeVisible()
		expect(created).toBe(1)
		expect(createRequests).toBe(1)
		expect(linkWrites).toBe(1)
		await expect(page.getByText(/XP is not confirmed/i)).toBeVisible()
		await expect(page.getByTestId('post-composer-caption')).toHaveValue(caption)
		await expect(second.getByTestId('post-composer-caption')).toHaveValue(
			caption,
		)
	} finally {
		waiting.splice(0).forEach(resolve => resolve())
		await new Promise<void>((resolve, reject) =>
			server.close(error => (error ? reject(error) : resolve())),
		)
	}
})
