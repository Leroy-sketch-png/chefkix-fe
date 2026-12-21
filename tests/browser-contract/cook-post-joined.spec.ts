import { expect, test } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

type Bridge = {
	baseUrl: string
	userId: string
	sessionId: string
	recipeId: string
}

async function waitForBridge(file: string): Promise<Bridge> {
	if (!isAbsolute(file)) throw new Error('Bridge file must be absolute')
	const deadline = Date.now() + 180_000
	while (Date.now() < deadline) {
		let contents: string
		try {
			contents = await readFile(file, 'utf8')
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
			await delay(100)
			continue
		}
		const bridge = JSON.parse(contents) as Bridge
		const url = new URL(bridge.baseUrl)
		if (
			url.protocol !== 'http:' ||
			url.hostname !== '127.0.0.1' ||
			!url.port ||
			url.username ||
			url.password ||
			url.pathname !== '/' ||
			url.search ||
			url.hash ||
			![bridge.userId, bridge.sessionId, bridge.recipeId].every(
				id => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id),
			)
		)
			throw new Error('Invalid loopback bridge contract')
		return bridge
	}
	throw new Error('Timed out waiting for the loopback bridge')
}

test('reconciles the real local MVC post across overlapping tab reconnects', async ({
	context,
	page,
	request,
}) => {
	const file = process.env.MISSION230_BRIDGE_FILE
	if (!file) throw new Error('MISSION230_BRIDGE_FILE is required')
	// Compile the local route before waiting for the monolith fixture.
	const warm = await request.get('/post/new', {
		timeout: 120_000,
		maxRedirects: 0,
	})
	expect(warm.status()).toBeLessThan(500)
	const bridge = await waitForBridge(file)
	const { userId, sessionId, recipeId } = bridge
	const caption = 'A locally tested cooking post'
	const origin = 'http://127.0.0.1:3217'
	const sessionPath = `/api/v1/cooking-sessions/${sessionId}`
	const lookupPath = `/api/v1/posts/cooking-session/${sessionId}`
	const linkPath = `${sessionPath}/link-post`
	const token = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: userId, iat: 1700000000, exp: 4102444800 })).toString('base64url')}.local`
	let createRequests = 0
	let lostPostId: string | undefined
	let linkSuccesses = 0
	let forwardedLookups = 0
	let lookupAvailable = false
	let lookupAttempts = 0
	const waiting: Array<() => void> = []

	await context.addInitScript(
		({ userId, token }) => {
			const user = {
				userId,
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
		{ userId, token },
	)
	await context.route('**/*', async route => {
		const req = route.request()
		const url = new URL(req.url())
		if (url.origin !== origin) return route.abort()
		if (!url.pathname.startsWith('/api/v1/')) return route.continue()
		if (url.pathname === '/api/v1/ml/content-guard')
			return route.fulfill({
				status: 200,
				json: { success: true, statusCode: 200, data: { action: 'approve' } },
			})
		const path = url.pathname
		const method = req.method()
		const create = method === 'POST' && path === '/api/v1/posts'
		const lookup = method === 'GET' && path === lookupPath
		const link = method === 'POST' && path === linkPath
		if (
			!create &&
			!lookup &&
			!link &&
			!(method === 'GET' && path === sessionPath)
		)
			return route.abort()
		if (lookup) {
			lookupAttempts++
			if (!lookupAvailable)
				return route.fulfill({
					status: 503,
					json: { success: false, statusCode: 503 },
				})
			forwardedLookups++
			if (forwardedLookups < 2)
				await new Promise<void>(resolve => waiting.push(resolve))
			else waiting.splice(0).forEach(resolve => resolve())
		}
		if (create) createRequests++
		if (link) expect(req.postDataJSON()).toEqual({ postId: lostPostId })
		const response = await route.fetch({
			url: `${bridge.baseUrl}${path}`,
			headers: {
				...req.headers(),
				authorization: 'Bearer mission230-synthetic',
			},
			maxRetries: 0,
		})
		if (create && response.ok() && !lostPostId) {
			const data = (await response.json()) as {
				success: boolean
				data?: { id?: string }
			}
			expect(data.success).toBe(true)
			expect(data.data?.id).toBeTruthy()
			lostPostId = data.data!.id
			// The real MVC create has completed; only browser delivery is lost.
			return route.abort('failed')
		}
		if (response.ok() && (lookup || link || path === sessionPath)) {
			const data = (await response.json()) as {
				success: boolean
				data: Record<string, unknown>
			}
			expect(data.success).toBe(true)
			expect(data.data.sessionId).toBe(sessionId)
			if (lookup) {
				expect(data.data.userId).toBe(userId)
				expect(data.data.postId).toBe(lostPostId)
			} else if (link) {
				expect(data.data.postId).toBe(lostPostId)
				linkSuccesses++
			} else {
				expect(data.data.recipeId).toBe(recipeId)
			}
		}
		return route.fulfill({ response })
	})
	try {
		await page.goto(`/post/new?session=${sessionId}`, {
			waitUntil: 'domcontentloaded',
		})
		await page.getByTestId('post-composer-caption').fill(caption)
		await page.getByTestId('post-composer-submit').click()
		await expect.poll(() => lostPostId).toBeTruthy()
		await expect.poll(() => lookupAttempts).toBeGreaterThan(0)
		await expect(page.getByTestId('post-composer-submit')).toBeDisabled()
		const second = await context.newPage()
		await second.goto(`/post/new?session=${sessionId}`, {
			waitUntil: 'domcontentloaded',
		})
		await expect(second.getByTestId('post-composer-caption')).toHaveValue(
			caption,
		)
		await expect(second.getByTestId('post-composer-submit')).toBeDisabled()
		await expect.poll(() => lookupAttempts).toBeGreaterThanOrEqual(2)
		await context.setOffline(true)
		lookupAvailable = true
		await context.setOffline(false)
		await expect(
			page.getByText(/existing cooking post was linked/i),
		).toBeVisible()
		await expect(
			second.getByText(/existing cooking post was linked/i),
		).toBeVisible()
		await expect(page.getByText(/XP is not confirmed/i)).toBeVisible()
		await expect(page.getByTestId('post-composer-caption')).toHaveValue(caption)
		await expect(second.getByTestId('post-composer-caption')).toHaveValue(
			caption,
		)
		expect(createRequests).toBe(1)
		expect(forwardedLookups).toBeGreaterThanOrEqual(2)
		expect(linkSuccesses).toBeGreaterThanOrEqual(1)
		await writeFile(`${file}.done`, 'ok\n', { flag: 'wx' })
	} finally {
		waiting.splice(0).forEach(resolve => resolve())
	}
})
