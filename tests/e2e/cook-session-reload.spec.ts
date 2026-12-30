import { expect, test } from '@playwright/test'

// Loopback-only API responses; the page, stores and recovery UI are the real app.
const owner = 'reload-test-owner'
const sessionId = '0123456789abcdef01234567'
const recipeId = 'abcdef0123456789abcdef01'
const token =
	[
		{ alg: 'none', typ: 'JWT' },
		{ sub: owner, iat: 1700000000, exp: 4102444800 },
	]
		.map(v => Buffer.from(JSON.stringify(v)).toString('base64url'))
		.join('.') + '.local'
const recipe = {
	id: recipeId,
	title: 'Japanese Gyoza',
	description: 'Pan-fried dumplings',
	coverImageUrl: [],
	difficulty: 'Intermediate',
	servings: 2,
	fullIngredientList: [
		'Ground pork',
		'Cabbage',
		'Gyoza wrappers',
		'Garlic',
		'Ginger',
		'Green onion',
	].map(name => ({ name, quantity: '1', unit: 'g' })),
	steps: [
		{
			stepNumber: 1,
			title: 'Prepare filling',
			description:
				'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.',
		},
		{
			stepNumber: 2,
			title: 'Fold gyoza',
			description:
				'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
		},
		{ stepNumber: 3, title: 'Pan-fry', description: 'Cook until golden.' },
	],
}

test('saved Gyoza correction survives a real page reload without replanning', async ({
	page,
	context,
}) => {
	await page.setViewportSize({ width: 390, height: 844 })
	const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'
	const user = {
		userId: owner,
		username: owner,
		displayName: 'Reload test',
		email: 'reload@example.test',
	}
	await page.addInitScript(
		({ user, token }) => {
			if (!localStorage.getItem('auth-storage')) {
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
				localStorage.setItem('accessToken', token)
			}
		},
		{ user, token },
	)
	await context.addCookies([
		{ name: 'refresh_token', value: 'local-test', url: base, httpOnly: true },
		{ name: 'NEXT_LOCALE', value: 'vi', url: base },
	])
	let decision: Record<string, unknown> | null = null
	let saves = 0
	let plannerCalls = 0
	let currentReads = 0
	let holdCurrent: Promise<void> | null = null
	let releaseCurrent = () => {}
	const session = () => ({
		sessionId,
		recipeId,
		status: 'in_progress',
		currentStep: 1,
		completedSteps: [],
		totalSteps: 3,
		activeTimers: [],
		recoveryRevision: decision ? 1 : 0,
		recoveryDecision: decision,
	})
	await page.route('**/api/v1/**', async route => {
		const req = route.request()
		const path = new URL(req.url()).pathname
		const headers = {
			'access-control-allow-origin': base,
			'access-control-allow-credentials': 'true',
			'access-control-allow-methods': 'GET, POST, OPTIONS',
			'access-control-allow-headers':
				'authorization, content-type, accept, x-requested-with',
		}
		if (req.method() === 'OPTIONS')
			return route.fulfill({ status: 204, headers })
		let data: unknown = []
		if (path.endsWith('/auth/me'))
			data = { ...user, statistics: { currentLevel: 1, currentXP: 0 } }
		else if (path.endsWith('/auth/refresh')) data = { accessToken: token }
		else if (path.endsWith('/auth/settings/cooking'))
			data = { allergies: [], dietaryRestrictions: [] }
		else if (path.endsWith('/cooking-sessions/current')) {
			currentReads++
			if (holdCurrent) await holdCurrent
			data = session()
		} else if (path.endsWith('/recipes/' + recipeId)) data = recipe
		else if (
			path.endsWith('/' + sessionId + '/recovery') &&
			req.method() === 'POST'
		) {
			saves++
			decision = { ...req.postDataJSON(), decisionRevision: 1 }
			data = decision
		} else if (path.includes('recover-step')) {
			// Exercise the real local fallback after an interrupted planner.
			plannerCalls++
			return route.fulfill({
				status: 503,
				headers,
				json: { detail: 'Unavailable' },
			})
		}
		return route.fulfill({
			status: 200,
			headers,
			json: { success: true, statusCode: 200, data },
		})
	})
	await page.goto('/cook')
	await page.getByRole('button', { name: 'Stay quiet' }).click()
	const expand = page.getByRole('button', { name: /Mở rộng|Expand/i })
	if (await expand.first().isVisible()) await expand.first().click()
	await page.getByRole('button', { name: 'Gặp sự cố khi nấu?' }).click()
	await page
		.getByRole('textbox', { name: 'Bạn gặp chuyện gì?' })
		.fill('Nhân mặn quá')
	await page.getByRole('button', { name: 'bắp cải' }).click()
	await page
		.getByRole('checkbox', { name: 'Tôi xác nhận bắp cải chưa nêm' })
		.check()
	await page.getByRole('button', { name: 'Tìm cách khắc phục' }).click()
	await page.getByText('Xem các bước còn lại').click()
	await expect(page.getByText(/Dùng phần nhân đã điều chỉnh/)).toBeVisible()
	await page.getByRole('button', { name: 'Áp dụng cách khắc phục' }).click()
	await expect.poll(() => saves).toBe(1)
	const initialPlannerCalls = plannerCalls
	expect(initialPlannerCalls).toBe(1)
	await expect(page.getByText('Hướng dẫn đã điều chỉnh').first()).toBeVisible()
	// Keep /cook from redirecting until the second, hard-loaded document
	// starts its own restore. Both requests are read-only.
	holdCurrent = new Promise<void>(resolve => {
		releaseCurrent = resolve
	})
	const before = currentReads
	await page.goto('/cook', { waitUntil: 'domcontentloaded' })
	await expect.poll(() => currentReads).toBeGreaterThan(before)
	await page.reload({ waitUntil: 'domcontentloaded' })
	holdCurrent = null
	releaseCurrent()
	await expect.poll(() => !!decision).toBe(true)
	await expect(
		page.getByText(/Japanese Gyoza|Gyoza Nhật Bản/).first(),
	).toBeVisible()
	if (await expand.first().isVisible()) await expand.first().click()
	await expect(page.getByText('Hướng dẫn đã điều chỉnh').first()).toBeVisible()
	await expect(
		page.getByText(/Chỉ trộn dần phần bắp cải/).first(),
	).toBeVisible()
	expect(saves).toBe(1)
	expect(plannerCalls).toBe(initialPlannerCalls)
})
