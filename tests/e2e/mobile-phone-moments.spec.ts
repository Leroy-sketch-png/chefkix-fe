import { expect, test, type Page } from '@playwright/test'
import {
	PRODUCT_GRAPH_EDGES_SHA256,
	PRODUCT_GRAPH_MANIFEST_SHA256,
	PRODUCT_GRAPH_NODES_SHA256,
} from '../../src/features/graph-explorer/services/productGraphService'

const apiOrigin = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'
const corsHeaders = {
	'access-control-allow-origin': apiOrigin,
	'access-control-allow-credentials': 'true',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
	'access-control-allow-headers':
		'authorization, content-type, accept, x-requested-with',
}

const graphProvenance = {
	manifestSha256: PRODUCT_GRAPH_MANIFEST_SHA256,
	nodesSha256: PRODUCT_GRAPH_NODES_SHA256,
	edgesSha256: PRODUCT_GRAPH_EDGES_SHA256,
	source: 'FooDB 1.0',
	releaseDate: '2020-04-07',
	license: 'CC BY-NC 4.0',
	scope: 'Top-255 profile scope; export-eligible edges only',
	interpretation:
		'Missing relations are unknown; presence is not quantity or substitution evidence.',
}

// These journeys use explicit API fixtures. Blocking the PWA worker keeps its
// fetch handler from bypassing Playwright routes and reaching a local backend.
test.use({ serviceWorkers: 'block' })

test.beforeEach(async ({ page }) => {
	// Model an unsupported service-worker browser for these API-fixture journeys.
	// Playwright's block mode alone can resolve register() without a registration,
	// which makes Workbox throw before the journey's page-error assertion.
	await page.addInitScript(() => {
		Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
	})
})

async function installIsolatedSignedInFixture(
	page: Page,
	accessToken = 'isolated-mobile-visual-fixture',
) {
	await page.addInitScript((accessToken: string) => {
		localStorage.setItem(
			'auth-storage',
			JSON.stringify({
				state: {
					isAuthenticated: true,
					isHydrated: true,
					isLoading: false,
					accessToken,
					user: {
						userId: 'mobile-visual-fixture',
						username: 'mobile-fixture',
						email: 'mobile-fixture@example.test',
						displayName: 'Mobile Fixture',
						firstName: 'Mobile',
						lastName: 'Fixture',
						avatarUrl: '',
						statistics: {
							currentLevel: 1,
							currentXP: 0,
							currentXPGoal: 1000,
						},
					},
				},
				version: 0,
			}),
		)
		localStorage.setItem('accessToken', accessToken)
	}, accessToken)
}

async function installApiFixture(page: Page) {
	await page.route('**/api/v1/**', async route => {
		if (route.request().method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders })
			return
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})
}

test('phone comparison keeps expanded provenance reachable and clear of the floating control', async ({
	page,
}, testInfo) => {
	await page.setViewportSize({ width: 360, height: 640 })
	await installIsolatedSignedInFixture(page)
	await installApiFixture(page)
	await page.route('**/api/v1/knowledge/product/foods**', async route => {
		const url = new URL(route.request().url())
		const foodId = url.pathname.match(/\/foods\/(\d+)\/compounds$/)?.[1]
		const food = foodId === '42' ? 'Apple' : 'Pear'
		if (foodId) {
			const compounds =
				foodId === '42'
					? [
							['Shared record', '9'],
							['Apple-listed record', '10'],
						]
					: [
							['Shared record', '9'],
							['Pear-listed record', '11'],
						]
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						status: 'AVAILABLE',
						provenance: graphProvenance,
						food: {
							id: `foodb:1.0:food-id:${foodId}`,
							name: food,
							type: 'Food',
						},
						compounds: compounds.map(([name, id]) => ({
							id: `foodb:1.0:compound-id:${id}`,
							name,
							predicate: 'has_compound',
							presence: 'PRESENT',
							contentRowSupport: 8,
							exportEligibleSupport: 8,
						})),
						filteredKnownRelationCount: 0,
					},
				}),
			})
			return
		}

		const query = url.searchParams.get('q')?.toLowerCase()
		const foods = query?.includes('apple')
			? [{ name: 'Apple', foodId: '42' }]
			: [{ name: 'Pear', foodId: '84' }]
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({
				success: true,
				statusCode: 200,
				data: { provenance: graphProvenance, foods },
			}),
		})
	})

	await page.goto('/explore/graph')
	await page.getByRole('textbox', { name: 'Search first food' }).fill('Apple')
	await page.getByRole('button', { name: /Apple.*Choose/ }).click()
	await page.getByRole('textbox', { name: 'Search second food' }).fill('Pear')
	await page.getByRole('button', { name: /Pear.*Choose/ }).click()
	await page.getByRole('button', { name: /Show what they share/ }).click()
	const results = page.getByRole('region', { name: 'Food comparison results' })
	await expect(results).toContainText('Shared record')
	await expect(results).toContainText('Apple-listed record')
	await expect(results).toContainText('Pear-listed record')
	const provenance = page.locator('summary').filter({
		hasText: 'Where these records come from',
	})
	await provenance.click()
	await expect(page.getByText(PRODUCT_GRAPH_MANIFEST_SHA256)).toBeVisible()

	const scrollButton = page.locator('button[aria-label="Scroll to top"]')
	await page.keyboard.press('PageDown')
	const scrollState = await page.evaluate(() => ({
		top: window.scrollY,
		max: document.documentElement.scrollHeight - window.innerHeight,
	}))
	if (scrollState.top > 400 && scrollState.max - scrollState.top > 48) {
		await expect(scrollButton).toHaveAttribute('aria-hidden', 'false')
	}
	await page.keyboard.press('End')
	await expect(page.getByText(PRODUCT_GRAPH_MANIFEST_SHA256)).toBeVisible()
	await expect(scrollButton).toHaveAttribute('aria-hidden', 'true')
	await expect(scrollButton).toHaveAttribute('tabindex', '-1')
	await page.screenshot({
		path: testInfo.outputPath('phone-comparison-provenance-tail.png'),
	})
})

test('phone recipe detail keeps signed-out cook intent tied to the recipe', async ({
	page,
}, testInfo) => {
	await page.setViewportSize({ width: 360, height: 640 })
	const writeRequests: string[] = []
	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== apiOrigin) {
			await route.abort('blockedbyclient')
			return
		}
		await route.continue()
	})
	await page.route('**/api/v1/**', async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders })
			return
		}
		if (request.method() !== 'GET') {
			writeRequests.push(`${request.method()} ${url.pathname}`)
			await route.abort('blockedbyclient')
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-readiness-fixture'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						id: 'mobile-readiness-fixture',
						createdAt: '2026-01-01T00:00:00Z',
						updatedAt: '2026-01-01T00:00:00Z',
						recipeStatus: 'PUBLISHED',
						title: 'Quick tomato chickpea skillet',
						description: 'A warm, simple skillet meal for a weeknight.',
						coverImageUrl: ['/images/recipes/shakshuka.webp'],
						videoUrl: [],
						difficulty: 'Beginner',
						prepTimeMinutes: 10,
						cookTimeMinutes: 15,
						totalTimeMinutes: 25,
						servings: 2,
						cuisineType: 'Mediterranean',
						dietaryTags: [],
						fullIngredientList: [
							{ name: 'chickpeas', quantity: '1', unit: 'can' },
							{ name: 'tomatoes', quantity: '2', unit: 'cups' },
							{ name: 'olive oil', quantity: '1', unit: 'tbsp' },
						],
						steps: [
							{
								stepNumber: 1,
								title: 'Warm the pan',
								description: 'Warm oil in a skillet over medium heat.',
							},
						],
						xpReward: 25,
						difficultyMultiplier: 1,
						rewardBadges: [],
						skillTags: [],
						likeCount: 0,
						saveCount: 0,
						viewCount: 0,
						cookCount: 0,
						author: {
							userId: 'fixture-chef',
							username: 'fixture-chef',
							displayName: 'Fixture Chef',
						},
						isLiked: false,
						isSaved: false,
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-readiness-fixture/social-proof'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { cookCount: 0, postCount: 0, recentCookers: [] },
				}),
			})
			return
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})

	await page.goto('/recipes/mobile-readiness-fixture')
	await expect(
		page.getByRole('heading', { name: 'Quick tomato chickpea skillet' }),
	).toBeVisible()
	await expect(
		page.getByText('Recipe detail', { exact: true }),
	).not.toBeVisible()
	await expect(
		page.getByText('Cooking workspace', { exact: true }),
	).not.toBeVisible()
	const time = page.getByText('Total Time: 25 min', { exact: true })
	const servings = page.getByText('2 servings', { exact: true })
	const cooking = page.getByRole('button', { name: /Start Cooking/ })
	const nav = page.getByRole('navigation', { name: 'Mobile navigation' })
	const [timeBox, servingsBox, cookingBox] = await Promise.all([
		time.boundingBox(),
		servings.boundingBox(),
		cooking.boundingBox(),
	])
	expect(timeBox).not.toBeNull()
	expect(servingsBox).not.toBeNull()
	expect(cookingBox).not.toBeNull()
	expect(timeBox!.y).toBeLessThan(cookingBox!.y)
	expect(servingsBox!.y).toBeLessThan(cookingBox!.y)
	await page.screenshot({
		path: testInfo.outputPath('phone-recipe-detail-after-order-fix.png'),
	})

	await cooking.scrollIntoViewIfNeeded()
	await expect(cooking).toBeInViewport()
	const [cookingVisibleBox, navBox] = await Promise.all([
		cooking.boundingBox(),
		nav.boundingBox(),
	])
	expect(cookingVisibleBox).not.toBeNull()
	expect(navBox).not.toBeNull()
	expect(cookingVisibleBox!.y + cookingVisibleBox!.height).toBeLessThanOrEqual(
		navBox!.y,
	)
	await expect(time).toBeVisible()
	await expect(servings).toBeVisible()
	await expect(page.getByRole('heading', { name: 'Ingredients' })).toBeVisible()
	const firstIngredient = page
		.locator('li')
		.filter({ hasText: '1 can chickpeas' })
		.first()
	await firstIngredient.scrollIntoViewIfNeeded()
	await expect(firstIngredient).toBeInViewport()
	await cooking.scrollIntoViewIfNeeded()
	await expect(cooking).toBeInViewport()
	await expect(cooking).toBeEnabled()
	await expect
		.poll(() => writeRequests.filter(path => path.includes('cook')))
		.toHaveLength(0)
	await page.screenshot({
		path: testInfo.outputPath('phone-recipe-detail-decision.png'),
	})

	await cooking.click()
	const authGate = page.getByRole('dialog', { name: 'Ready to cook?' })
	await expect(authGate).toContainText('Ready to cook?')
	await authGate.getByRole('button', { name: 'Sign In' }).click()
	await expect(page).toHaveURL(
		/\/auth\/sign-in\?returnTo=%2Frecipes%2Fmobile-readiness-fixture$/,
	)
	await expect(writeRequests).toEqual([])

	await page.goto('/recipes/mobile-readiness-fixture')
	await page.getByRole('button', { name: /Start Cooking/ }).click()
	const secondAuthGate = page.getByRole('dialog', { name: 'Ready to cook?' })
	await expect(secondAuthGate).toContainText('Ready to cook?')
	await secondAuthGate.getByRole('button', { name: 'Create Account' }).click()
	await expect(page).toHaveURL(
		/\/auth\/sign-up\?returnTo=%2Frecipes%2Fmobile-readiness-fixture$/,
	)
	await expect(writeRequests).toEqual([])
})

test('successful fixture sign-in returns to the intended recipe without starting a cook', async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 640 })
	const cookingSessionWrites: string[] = []
	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== apiOrigin) {
			await route.abort('blockedbyclient')
			return
		}
		await route.continue()
	})
	await page.route('**/api/v1/**', async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders })
			return
		}
		if (request.method() === 'POST' && url.pathname === '/api/v1/auth/login') {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { accessToken: 'synthetic-recipe-return-token' },
				}),
			})
			return
		}
		if (request.method() === 'GET' && url.pathname === '/api/v1/auth/me') {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						profileId: 'synthetic-profile',
						userId: 'fixture-chef',
						email: 'fixture@example.test',
						username: 'fixture-cook',
						firstName: 'Fixture',
						lastName: 'Cook',
						dob: '2000-01-01',
						displayName: 'Fixture Cook',
						phoneNumber: null,
						avatarUrl: '',
						bio: '',
						accountType: 'normal',
						location: '',
						preferences: [],
						statistics: {
							currentLevel: 1,
							currentXP: 0,
							currentXPGoal: 1000,
						},
						createdAt: '2026-01-01T00:00:00Z',
						updatedAt: '2026-01-01T00:00:00Z',
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-readiness-fixture'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						id: 'mobile-readiness-fixture',
						title: 'Quick tomato chickpea skillet',
						description: 'A warm, simple skillet meal for a weeknight.',
						coverImageUrl: ['/images/recipes/shakshuka.webp'],
						difficulty: 'Beginner',
						prepTimeMinutes: 10,
						cookTimeMinutes: 15,
						totalTimeMinutes: 25,
						servings: 2,
						cuisineType: 'Mediterranean',
						fullIngredientList: [
							{ name: 'chickpeas', quantity: '1', unit: 'can' },
						],
						steps: [
							{
								stepNumber: 1,
								title: 'Warm the pan',
								description: 'Warm oil in a skillet over medium heat.',
							},
						],
						author: {
							userId: 'fixture-chef',
							username: 'fixture-chef',
							displayName: 'Fixture Chef',
						},
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-readiness-fixture/social-proof'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { cookCount: 0, postCount: 0, recentCookers: [] },
				}),
			})
			return
		}
		if (request.method() !== 'GET') {
			if (url.pathname.startsWith('/api/v1/cooking-sessions')) {
				cookingSessionWrites.push(`${request.method()} ${url.pathname}`)
			}
			await route.abort('blockedbyclient')
			return
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})

	await page.goto(
		'/auth/sign-in?returnTo=%2Frecipes%2Fmobile-readiness-fixture',
	)
	await page.getByTestId('signin-username').fill('fixture@example.test')
	await page.getByTestId('signin-password').fill('synthetic-only-password')
	await page.getByTestId('signin-submit').click()
	await expect(page).toHaveURL(/\/recipes\/mobile-readiness-fixture$/)
	await expect(
		page.getByRole('heading', { name: 'Quick tomato chickpea skillet' }),
	).toBeVisible()
	await expect(
		page.getByRole('button', { name: /Start Cooking/ }),
	).toBeEnabled()
	await page.getByRole('button', { name: 'Manage' }).click()
	await page
		.getByRole('menuitem', { name: 'Preview cooking', exact: true })
		.click()
	await expect(page.getByText('Preview Mode', { exact: true })).toBeVisible()
	expect(cookingSessionWrites).toEqual([])
})

test('fixture signup and email verification return to the intended recipe', async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 640 })
	const interceptedWrites: string[] = []
	const cookingSessionWrites: string[] = []
	await page.route('**/*', async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (url.origin !== apiOrigin) {
			await route.abort('blockedbyclient')
			return
		}
		if (
			request.method() !== 'GET' &&
			request.method() !== 'OPTIONS' &&
			!url.pathname.startsWith('/api/v1/')
		) {
			await route.abort('blockedbyclient')
			return
		}
		await route.continue()
	})
	await page.route('**/api/v1/**', async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders })
			return
		}
		if (request.method() !== 'GET') {
			interceptedWrites.push(`${request.method()} ${url.pathname}`)
		}
		if (
			request.method() === 'POST' &&
			url.pathname === '/api/v1/auth/register'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						expiresAt: '2099-01-01T00:10:00.000Z',
						resendAvailableAt: '2099-01-01T00:01:00.000Z',
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/auth/check-username'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { available: true },
				}),
			})
			return
		}
		if (
			request.method() === 'POST' &&
			url.pathname === '/api/v1/auth/verify-otp-user'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { accessToken: 'synthetic-verified-signup-token' },
				}),
			})
			return
		}
		if (request.method() === 'GET' && url.pathname === '/api/v1/auth/me') {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						profileId: 'synthetic-verified-profile',
						userId: 'synthetic-verified-chef',
						email: 'signup-fixture@example.test',
						username: 'signup-fixture',
						firstName: 'Signup',
						lastName: 'Fixture',
						dob: '2000-01-01',
						displayName: 'Signup Fixture',
						phoneNumber: null,
						avatarUrl: '',
						bio: '',
						accountType: 'normal',
						location: '',
						preferences: [],
						statistics: {
							currentLevel: 1,
							currentXP: 0,
							currentXPGoal: 1000,
						},
						createdAt: '2026-01-01T00:00:00Z',
						updatedAt: '2026-01-01T00:00:00Z',
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-readiness-fixture'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						id: 'mobile-readiness-fixture',
						title: 'Quick tomato chickpea skillet',
						description: 'A warm, simple skillet meal for a weeknight.',
						coverImageUrl: ['/images/recipes/shakshuka.webp'],
						difficulty: 'Beginner',
						prepTimeMinutes: 10,
						cookTimeMinutes: 15,
						totalTimeMinutes: 25,
						servings: 2,
						cuisineType: 'Mediterranean',
						fullIngredientList: [
							{ name: 'chickpeas', quantity: '1', unit: 'can' },
						],
						steps: [
							{
								stepNumber: 1,
								title: 'Warm the pan',
								description: 'Warm oil in a skillet over medium heat.',
							},
						],
						author: {
							userId: 'synthetic-verified-chef',
							username: 'fixture-chef',
							displayName: 'Fixture Chef',
						},
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-readiness-fixture/social-proof'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { cookCount: 0, postCount: 0, recentCookers: [] },
				}),
			})
			return
		}
		if (request.method() !== 'GET') {
			if (url.pathname.startsWith('/api/v1/cooking-sessions')) {
				cookingSessionWrites.push(`${request.method()} ${url.pathname}`)
			}
			await route.abort('blockedbyclient')
			return
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})

	await page.goto(
		'/auth/sign-up?returnTo=%2Frecipes%2Fmobile-readiness-fixture',
	)
	await page.getByLabel('First Name').fill('Signup')
	await page.getByLabel('Last Name').fill('Fixture')
	await page.getByLabel('Username').fill('signup-fixture')
	await page
		.getByLabel('Email', { exact: true })
		.fill('signup-fixture@example.test')
	await expect(
		page.getByRole('checkbox', { name: /I accept the Terms of Service/ }),
	).toBeVisible()
	await page.getByLabel(/I accept the/).check()
	await page.getByRole('button', { name: 'Continue securely' }).click()
	await expect(page).toHaveURL(
		/\/auth\/verify-otp\?email=signup-fixture%40example\.test&returnTo=%2Frecipes%2Fmobile-readiness-fixture$/,
	)
	await page.getByLabel('One-Time Password').fill('123456')
	await page
		.getByLabel('Password', { exact: true })
		.fill('Synthetic-only-password-123!')
	await page.getByLabel('Confirm password').fill('Synthetic-only-password-123!')
	await page.getByRole('button', { name: 'Verify and create account' }).click()
	await expect(page).toHaveURL(/\/recipes\/mobile-readiness-fixture$/)
	await expect(
		page.getByRole('heading', { name: 'Quick tomato chickpea skillet' }),
	).toBeVisible()
	await expect(
		page.getByRole('button', { name: /Start Cooking/ }),
	).toBeEnabled()
	expect(interceptedWrites).toContain('POST /api/v1/auth/register')
	expect(interceptedWrites).toContain('POST /api/v1/auth/verify-otp-user')
	expect(
		interceptedWrites.filter(path => path === 'POST /api/v1/auth/register'),
	).toHaveLength(1)
	expect(
		interceptedWrites.filter(
			path => path === 'POST /api/v1/auth/verify-otp-user',
		),
	).toHaveLength(1)
	expect(cookingSessionWrites).toEqual([])
})

test('phone local cooking preview keeps the active step readable and does not start hardware or a real session', async ({
	page,
}, testInfo) => {
	const pageErrors: string[] = []
	page.on('pageerror', error =>
		pageErrors.push(error.name + ': ' + error.message),
	)
	await page.setViewportSize({ width: 360, height: 640 })
	await page.addInitScript(() => {
		const previewWindow = window as typeof window & {
			__previewMediaRequests: number
			__previewVoiceStarts: number
			__previewWakeLockRequests: number
			__previewSpokenText: string[]
			__previewEmitReadStep: () => void
			__previewRecognition?: FixtureSpeechRecognition
		}
		previewWindow.__previewMediaRequests = 0
		previewWindow.__previewVoiceStarts = 0
		previewWindow.__previewWakeLockRequests = 0
		previewWindow.__previewSpokenText = []
		localStorage.setItem(
			'chefkix-kitchen-audio-preferences',
			JSON.stringify({
				preferences: {
					spokenGuidanceEnabled: true,
					timerVoiceEnabled: true,
					timerChimesEnabled: false,
					soundEffectsEnabled: false,
				},
				guidanceChoiceMade: true,
			}),
		)
		Object.defineProperty(window, 'speechSynthesis', {
			configurable: true,
			value: {
				speak: (utterance: SpeechSynthesisUtterance) => {
					previewWindow.__previewSpokenText.push(utterance.text)
					queueMicrotask(() =>
						utterance.onend?.(new Event('end') as SpeechSynthesisEvent),
					)
				},
				cancel: () => {},
			},
		})

		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {
				getUserMedia: async () => {
					previewWindow.__previewMediaRequests += 1
					throw new DOMException(
						'Blocked by the test fixture',
						'NotAllowedError',
					)
				},
			},
		})

		class FixtureSpeechRecognition extends EventTarget {
			lang = ''
			continuous = false
			interimResults = false
			maxAlternatives = 1
			onresult: ((event: Event) => void) | null = null
			onerror: ((event: Event) => void) | null = null
			onend: (() => void) | null = null

			start() {
				previewWindow.__previewVoiceStarts += 1
				previewWindow.__previewRecognition = this
				return true
			}

			stop() {}
		}
		previewWindow.__previewEmitReadStep = () => {
			const recognition = previewWindow.__previewRecognition
			if (!recognition?.onresult) return
			const result = Object.assign(
				[{ transcript: 'hey chefkix read step', confidence: 0.99 }],
				{ isFinal: true },
			)
			recognition.onresult({
				resultIndex: 0,
				results: [result],
			} as unknown as Event)
		}

		Object.defineProperty(window, 'SpeechRecognition', {
			configurable: true,
			value: FixtureSpeechRecognition,
		})
		Object.defineProperty(navigator, 'wakeLock', {
			configurable: true,
			value: {
				request: async () => {
					previewWindow.__previewWakeLockRequests += 1
					return { release: async () => {}, addEventListener: () => {} }
				},
			},
		})
	})
	const fixtureJwtPayload = Buffer.from(
		JSON.stringify({
			exp: Math.floor(Date.now() / 1000) + 60 * 60,
			sub: 'mobile-visual-fixture',
		}),
	).toString('base64')
	await installIsolatedSignedInFixture(
		page,
		`fixture.${fixtureJwtPayload}.signature`,
	)
	const writeRequests: string[] = []
	await page.route('**/api/v1/**', async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders })
			return
		}
		if (request.method() !== 'GET')
			writeRequests.push(`${request.method()} ${url.pathname}`)
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-preview-fixture'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						id: 'mobile-preview-fixture',
						createdAt: '2026-01-01T00:00:00Z',
						updatedAt: '2026-01-01T00:00:00Z',
						recipeStatus: 'DRAFT',
						title: 'Preview a simple chickpea skillet',
						description:
							'A short local preview fixture for the cooking player.',
						coverImageUrl: ['/images/recipes/shakshuka.webp'],
						videoUrl: [],
						difficulty: 'Beginner',
						prepTimeMinutes: 5,
						cookTimeMinutes: 10,
						totalTimeMinutes: 15,
						servings: 2,
						cuisineType: 'Mediterranean',
						dietaryTags: [],
						fullIngredientList: [
							{ name: 'chickpeas', quantity: '1', unit: 'can' },
							{ name: 'oil', quantity: '1', unit: 'tbsp' },
						],
						steps: [
							{
								stepNumber: 1,
								title: 'Warm the pan',
								description: 'Warm oil in a skillet over medium heat.',
								ingredients: [{ name: 'oil', quantity: '1', unit: 'tbsp' }],
								timerSeconds: 90,
							},
							{
								stepNumber: 2,
								title: 'Add the chickpeas',
								description: 'Add the chickpeas and oil, then stir gently.',
								ingredients: [
									{ name: 'chickpeas', quantity: '1', unit: 'can' },
								],
							},
						],
						xpReward: 25,
						difficultyMultiplier: 1,
						rewardBadges: [],
						skillTags: [],
						likeCount: 0,
						saveCount: 0,
						viewCount: 0,
						cookCount: 0,
						author: {
							userId: 'mobile-visual-fixture',
							username: 'mobile-fixture',
							displayName: 'Mobile Fixture',
						},
						isLiked: false,
						isSaved: false,
					},
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/recipes/mobile-preview-fixture/social-proof'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { cookCount: 0, postCount: 0, recentCookers: [] },
				}),
			})
			return
		}
		if (
			request.method() === 'POST' &&
			url.pathname === '/api/v1/suggest_substitutions'
		) {
			await route.fulfill({
				status: 503,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: false,
					statusCode: 503,
					message: 'Suggestions unavailable in fixture.',
				}),
			})
			return
		}
		if (
			request.method() === 'POST' &&
			/^\/api\/v1\/cooking-sessions\/preview-\d+\/substitution-feedback$/.test(
				url.pathname,
			)
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: 'synthetic-feedback-event',
				}),
			})
			return
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})

	await page.goto('/recipes/mobile-preview-fixture')
	await expect(
		page.getByRole('heading', { name: 'Preview a simple chickpea skillet' }),
	).toBeVisible()
	await page.getByRole('button', { name: 'Manage' }).click()
	await page.getByRole('menuitem', { name: 'Preview cooking' }).click()
	const beginPreview = page.getByRole('button', { name: "Let's Cook!" })
	await expect(beginPreview).toBeInViewport()
	await page.screenshot({
		path: testInfo.outputPath('phone-cooking-preview-prep.png'),
	})
	const firstInstruction = page.getByTestId('step-renderer-instruction').last()
	const timer = page.getByRole('timer')
	const nextStep = page.getByRole('button', { name: /Next/ }).last()
	await beginPreview.click()
	await expect(firstInstruction).toBeVisible()
	await expect(firstInstruction).toBeInViewport()
	const activeHeader = page.getByTestId('cooking-player-header')
	const activeHeaderBox = await activeHeader.boundingBox()
	expect(activeHeaderBox).not.toBeNull()
	expect(activeHeaderBox!.height).toBeLessThanOrEqual(104)
	await expect(timer).toBeInViewport()
	await expect(nextStep).toBeInViewport()
	const [instructionBox, timerBox, nextBox] = await Promise.all([
		firstInstruction.boundingBox(),
		timer.boundingBox(),
		nextStep.boundingBox(),
	])
	for (const box of [instructionBox, timerBox, nextBox]) {
		expect(box).not.toBeNull()
		expect(box!.y).toBeGreaterThanOrEqual(0)
		expect(box!.y + box!.height).toBeLessThanOrEqual(640)
	}
	await expect(timer).toHaveAttribute('aria-label', /Paused/)
	await page.screenshot({
		path: testInfo.outputPath('phone-cooking-preview-active-step.png'),
	})

	// A genuine suggestion outage still permits a cook-owned step action. It is
	// local, step-scoped, and never masquerades as candidate feedback.
	await page.getByRole('button', { name: 'All ingredients' }).click()
	const ingredientDialog = page.getByRole('dialog', { name: 'All ingredients' })
	await expect(
		ingredientDialog.getByText(
			/This choice is for the current step \(step 1\)/,
		),
	).toBeVisible()
	await page.getByRole('button', { name: 'Find a substitute for oil' }).click()
	const substitutionDialog = page.getByRole('dialog', {
		name: 'How did you handle oil?',
	})
	await expect(substitutionDialog).toBeVisible()
	await expect(
		substitutionDialog.getByText('Suggestions unavailable in fixture.'),
	).toBeVisible()
	await substitutionDialog
		.getByLabel('I used something else')
		.fill('rice bran oil')
	await substitutionDialog
		.getByRole('button', { name: 'Record my choice for this step' })
		.click()
	await expect(page.getByTestId('cook-choice-step-instruction')).toContainText(
		'For this step, use rice bran oil in place of oil.',
	)
	await expect(
		page.getByText('Original recipe instruction (unchanged)'),
	).toBeVisible()
	await expect(firstInstruction).toBeVisible()
	await expect(timer).toHaveAttribute('aria-label', /Paused/)
	await ingredientDialog.getByRole('button', { name: 'Close' }).click()
	await expect(ingredientDialog).toHaveCount(0)
	await page.getByRole('button', { name: 'Start voice commands' }).click()
	await page.evaluate(() => {
		const fixture = window as typeof window & {
			__previewSpokenText: string[]
			__previewEmitReadStep: () => void
		}
		fixture.__previewSpokenText.length = 0
		fixture.__previewEmitReadStep()
	})
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as typeof window & { __previewSpokenText: string[] })
						.__previewSpokenText,
			),
		)
		.toContain(
			'For this step, use rice bran oil in place of oil. The original recipe instruction follows unchanged; this is not a recommendation or safety check, and no amount is inferred. Warm oil in a skillet over medium heat.',
		)

	await nextStep.click()
	await expect(
		page
			.getByText('Add the chickpeas and oil, then stir gently.', {
				exact: true,
			})
			.last(),
	).toBeVisible()
	await expect(page.getByTestId('cook-choice-step-instruction')).toHaveCount(0)
	await page.getByRole('button', { name: 'Back' }).last().click()
	await expect(firstInstruction).toBeVisible()
	await expect(page.getByTestId('cook-choice-step-instruction')).toContainText(
		'For this step, use rice bran oil in place of oil.',
	)

	// The in-player Scan escape hatch should return the same preview state, not
	// silently reset the instruction or start a real cooking session.
	const scanIngredients = page.getByRole('link', { name: 'Scan ingredients' })
	await expect(scanIngredients).toBeVisible()
	await scanIngredients.click()
	await expect(page).toHaveURL(/\/scan(?:[/?#]|$)/)
	const scanHeading = page.getByRole('heading', {
		name: 'Choose what you want from a food photo',
	})
	await expect(scanHeading).toBeInViewport()
	await expect
		.poll(() =>
			scanHeading.evaluate(element => {
				const rect = element.getBoundingClientRect()
				const hit = document.elementFromPoint(
					rect.left + rect.width / 2,
					rect.top + rect.height / 2,
				)
				return hit === element || element.contains(hit)
			}),
		)
		.toBe(true)
	await page.screenshot({
		path: testInfo.outputPath('phone-cooking-preview-scan-destination.png'),
	})
	await page.goBack()
	await expect(page).toHaveURL(/\/recipes\/mobile-preview-fixture(?:[/?#]|$)/)
	await expect(firstInstruction).toBeVisible()
	await expect(timer).toHaveAttribute('aria-label', /Paused/)
	await expect(nextStep).toBeVisible()
	await expect
		.poll(() =>
			page.evaluate(() => {
				const tracked = window as typeof window & {
					__previewMediaRequests: number
					__previewVoiceStarts: number
					__previewWakeLockRequests: number
				}
				return [
					tracked.__previewMediaRequests,
					tracked.__previewVoiceStarts,
					tracked.__previewWakeLockRequests,
				]
			}),
		)
		.toEqual([0, 1, 0])
	const previewBlocksNavigation = await page.evaluate(() => {
		const event = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(event)
		return event.defaultPrevented
	})
	expect(previewBlocksNavigation).toBe(false)
	expect(pageErrors).toEqual([])
	const cookingWrites = writeRequests.filter(request =>
		/\/cooking-sessions(?:\/|$)/.test(request),
	)
	expect(cookingWrites).toEqual([])
})

test('production PWA reconnect keeps the active cook without reloading', async ({
	browser,
}, testInfo) => {
	// This separate context intentionally enables the production registration
	// script. Intercept worker requests too; never use a real session or backend.
	expect(new URL(apiOrigin).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/)
	const phone = testInfo.project.name === 'mobile-iphone'
	const context = await browser.newContext({
		baseURL: apiOrigin,
		serviceWorkers: 'allow',
		locale: 'en-US',
		viewport: phone
			? { width: 360, height: 640 }
			: { width: 1280, height: 800 },
		isMobile: phone,
		hasTouch: phone,
	})
	try {
		const page = await context.newPage()
		const payload = Buffer.from(
			JSON.stringify({
				exp: Math.floor(Date.now() / 1000) + 3600,
				sub: 'mobile-visual-fixture',
			}),
		).toString('base64')
		await installIsolatedSignedInFixture(page, `fixture.${payload}.signature`)
		await page.addInitScript(() => {
			localStorage.setItem(
				'chefkix-kitchen-audio-preferences',
				JSON.stringify({
					preferences: {
						spokenGuidanceEnabled: false,
						timerVoiceEnabled: false,
						timerChimesEnabled: false,
						soundEffectsEnabled: false,
					},
					guidanceChoiceMade: true,
				}),
			)
		})
		const recipe = {
			id: 'reconnect-fixture',
			createdAt: '2026-01-01T00:00:00Z',
			updatedAt: '2026-01-01T00:00:00Z',
			videoUrl: [],
			dietaryTags: [],
			rewardBadges: [],
			skillTags: [],
			cuisineType: 'Mediterranean',
			prepTimeMinutes: 5,
			cookTimeMinutes: 10,
			totalTimeMinutes: 15,
			servings: 2,
			xpReward: 25,
			difficultyMultiplier: 1,
			likeCount: 0,
			saveCount: 0,
			viewCount: 0,
			cookCount: 0,
			isLiked: false,
			isSaved: false,
			title: 'Reconnect skillet',
			recipeStatus: 'PUBLISHED',
			description: 'Isolated reconnect check',
			coverImageUrl: ['/images/recipes/shakshuka.webp'],
			difficulty: 'Beginner',
			author: {
				userId: 'fixture-chef',
				displayName: 'Fixture Chef',
				username: 'fixture-chef',
			},
			fullIngredientList: [{ name: 'oil', quantity: '1', unit: 'tbsp' }],
			steps: [
				{
					stepNumber: 1,
					title: 'Prepare',
					description: 'Prepare the skillet.',
				},
				{
					stepNumber: 2,
					title: 'Warm',
					description: 'Warm oil in the skillet.',
					timerSeconds: 600,
				},
				{ stepNumber: 3, title: 'Serve', description: 'Serve immediately.' },
			],
		}
		let reads = 0
		const writes: string[] = []
		const startedAt = new Date().toISOString()
		await context.route('**/*', async route => {
			const req = route.request()
			const url = new URL(req.url())
			if (url.origin !== apiOrigin) return route.abort()
			if (!url.pathname.startsWith('/api/')) return route.continue()
			if (req.method() === 'OPTIONS')
				return route.fulfill({ status: 204, headers: corsHeaders })
			if (req.method() !== 'GET') writes.push(url.pathname)
			let data: unknown = []
			if (url.pathname === '/api/v1/cooking-sessions/current') {
				reads++
				data = {
					sessionId: 'reconnect-session',
					recipeId: recipe.id,
					status: 'in_progress',
					currentStep: 2,
					totalSteps: 3,
					completedSteps: [1],
					startedAt,
					activeTimers: [
						{
							stepNumber: 2,
							totalSeconds: 600,
							remainingSeconds: 590,
							startedAt,
						},
					],
				}
			} else if (url.pathname === '/api/v1/recipes/' + recipe.id) data = recipe
			else if (url.pathname.endsWith('/social-proof'))
				data = { cookCount: 0, postCount: 0, recentCookers: [] }
			return route.fulfill({
				headers: corsHeaders,
				json: { success: true, statusCode: 200, data },
			})
		})
		await page.goto('/recipes/' + recipe.id)
		await page
			.getByRole('button', { name: 'Continue Cooking' })
			.click({ timeout: 10000 })
		const instruction = page
			.getByText('Warm oil in the skillet.', { exact: true })
			.last()
		await expect(instruction).toBeVisible()
		const runningTimer = phone
			? page.getByRole('timer')
			: page.getByRole('button', { name: /Stop timer:/ })
		await expect(runningTimer).toBeVisible()
		await expect
			.poll(
				() =>
					page.evaluate(
						async () =>
							!!(await navigator.serviceWorker.getRegistration())?.active,
					),
				{ timeout: 30000 },
			)
			.toBe(true)
		const dialogs: string[] = []
		page.on('dialog', async dialog => {
			dialogs.push(dialog.type())
			await dialog.dismiss()
		})
		const origin = await page.evaluate(() => performance.timeOrigin)
		const initialReads = reads
		await context.setOffline(true)
		await expect(
			page.getByText(/Offline — your progress/).filter({ visible: true }),
		).toHaveCount(1)
		await context.setOffline(false)
		await expect.poll(() => reads).toBeGreaterThan(initialReads)
		await expect(
			page.getByText(/Offline — your progress/).filter({ visible: true }),
		).toHaveCount(0)
		await expect(instruction).toBeVisible()
		await expect(runningTimer).toBeVisible()
		expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin)
		expect(dialogs).toEqual([])
		expect(
			writes.filter(url =>
				/recover-step|suggest_substitutions|cooking-sessions/.test(url),
			),
		).toEqual([])
		// Genuine leave protection is still installed; do not remove it to hide a reload.
		await page.close({ runBeforeUnload: true })
		await expect.poll(() => dialogs).toEqual(['beforeunload'])
		await expect(instruction).toBeVisible()
	} finally {
		await context.close()
	}
})

test('phone recovery restores a cook-owned choice with its running step timer', async ({
	browser,
}, testInfo) => {
	const isPhone = testInfo.project.name === 'mobile-iphone'
	const viewport = isPhone
		? { width: 360, height: 640 }
		: { width: 1280, height: 800 }
	const context = await browser.newContext({
		baseURL: apiOrigin,
		serviceWorkers: 'block',
		viewport,
		deviceScaleFactor: isPhone ? 3 : 1,
		isMobile: isPhone,
		hasTouch: isPhone,
		locale: 'en-US',
	})
	const page = await context.newPage()
	await page.setViewportSize(viewport)
	const fixtureJwtPayload = Buffer.from(
		JSON.stringify({
			exp: Math.floor(Date.now() / 1000) + 60 * 60,
			sub: 'mobile-visual-fixture',
		}),
	).toString('base64')
	await installIsolatedSignedInFixture(
		page,
		`fixture.${fixtureJwtPayload}.signature`,
	)
	await page.addInitScript(() => {
		const fixture = window as typeof window & {
			__recoverySpokenText: string[]
			__recoveryEmitReadStep: () => void
			__recoveryRecognition?: FixtureSpeechRecognition
		}
		fixture.__recoverySpokenText = []
		localStorage.setItem(
			'chefkix-kitchen-audio-preferences',
			JSON.stringify({
				preferences: {
					spokenGuidanceEnabled: true,
					timerVoiceEnabled: true,
					timerChimesEnabled: false,
					soundEffectsEnabled: false,
				},
				guidanceChoiceMade: true,
			}),
		)
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {
				getUserMedia: async () => {
					// Prevent this isolated active-session fixture from opening hardware.
					throw new DOMException(
						'Blocked by the test fixture',
						'NotAllowedError',
					)
				},
			},
		})
		Object.defineProperty(window, 'speechSynthesis', {
			configurable: true,
			value: {
				speak: (utterance: SpeechSynthesisUtterance) => {
					fixture.__recoverySpokenText.push(utterance.text)
					queueMicrotask(() =>
						utterance.onend?.(new Event('end') as SpeechSynthesisEvent),
					)
				},
				cancel: () => {},
			},
		})
		class FixtureSpeechRecognition extends EventTarget {
			lang = ''
			continuous = false
			interimResults = false
			maxAlternatives = 1
			onresult: ((event: Event) => void) | null = null
			onerror: ((event: Event) => void) | null = null
			onend: (() => void) | null = null

			start() {
				fixture.__recoveryRecognition = this
				return true
			}

			stop() {}
		}
		fixture.__recoveryEmitReadStep = () => {
			const recognition = fixture.__recoveryRecognition
			if (!recognition?.onresult) return
			const result = Object.assign(
				[{ transcript: 'hey chefkix read step', confidence: 0.99 }],
				{ isFinal: true },
			)
			recognition.onresult({
				resultIndex: 0,
				results: [result],
			} as unknown as Event)
		}
		Object.defineProperty(window, 'SpeechRecognition', {
			configurable: true,
			value: FixtureSpeechRecognition,
		})
	})
	const interceptedWrites: string[] = []
	const blockedExternalRequests: string[] = []
	const suggestionRequests: string[] = []
	const timerStartedAt = Date.now()
	const remainingSeconds = () =>
		Math.max(0, 600 - Math.floor((Date.now() - timerStartedAt) / 1000))
	const recipe = {
		id: 'mobile-cook-choice-recovery-fixture',
		createdAt: '2026-01-01T00:00:00Z',
		updatedAt: '2026-01-01T00:00:00Z',
		recipeStatus: 'PUBLISHED',
		title: 'Recovery chickpea skillet',
		description: 'An isolated session-resume fixture.',
		coverImageUrl: ['/images/recipes/shakshuka.webp'],
		videoUrl: [],
		difficulty: 'Beginner',
		prepTimeMinutes: 5,
		cookTimeMinutes: 10,
		totalTimeMinutes: 15,
		servings: 2,
		cuisineType: 'Mediterranean',
		dietaryTags: [],
		fullIngredientList: [
			{ name: 'oil', quantity: '1', unit: 'tbsp' },
			{ name: 'chickpeas', quantity: '1', unit: 'can' },
		],
		steps: [
			{
				stepNumber: 1,
				title: 'Warm the oil',
				description: 'Warm oil in a skillet over medium heat.',
				timerSeconds: 600,
				ingredients: [{ name: 'oil', quantity: '1', unit: 'tbsp' }],
			},
			{
				stepNumber: 2,
				title: 'Add chickpeas',
				description: 'Add the chickpeas and stir gently.',
			},
		],
		xpReward: 25,
		difficultyMultiplier: 1,
		rewardBadges: [],
		skillTags: [],
		likeCount: 0,
		saveCount: 0,
		viewCount: 0,
		cookCount: 0,
		author: {
			userId: 'fixture-chef',
			username: 'fixture-chef',
			displayName: 'Fixture Chef',
		},
		isLiked: false,
		isSaved: false,
	}
	const currentSession = () => ({
		sessionId: 'fixture-active-session',
		recipeId: recipe.id,
		status: 'in_progress',
		currentStep: 1,
		totalSteps: 2,
		completedSteps: [],
		startedAt: '2026-01-01T00:00:00Z',
		activeTimers: [
			{
				stepNumber: 1,
				totalSeconds: 600,
				startedAt: new Date(timerStartedAt).toISOString(),
				remainingSeconds: remainingSeconds(),
			},
		],
	})

	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== apiOrigin) {
			blockedExternalRequests.push(url.origin)
			await route.abort('blockedbyclient')
			return
		}
		await route.continue()
	})
	await page.route('**/api/v1/**', async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders })
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/cooking-sessions/current'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: currentSession(),
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === `/api/v1/recipes/${recipe.id}`
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ success: true, statusCode: 200, data: recipe }),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === `/api/v1/recipes/${recipe.id}/social-proof`
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { cookCount: 0, postCount: 0, recentCookers: [] },
				}),
			})
			return
		}
		if (
			request.method() === 'POST' &&
			url.pathname === '/api/v1/suggest_substitutions'
		) {
			suggestionRequests.push('fixture-only failure')
			await route.fulfill({
				status: 503,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: false,
					statusCode: 503,
					message: 'Suggestions unavailable in fixture.',
				}),
			})
			return
		}
		if (request.method() !== 'GET') {
			interceptedWrites.push(`${request.method()} ${url.pathname}`)
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})

	await page.goto('/recipes/mobile-cook-choice-recovery-fixture')
	const continueCooking = page.getByRole('button', { name: 'Continue Cooking' })
	await expect(continueCooking).toBeVisible()
	await continueCooking.click()
	if (!isPhone) {
		await expect(
			page.getByRole('heading', {
				name: 'Recovery chickpea skillet',
				level: 3,
			}),
		).toBeVisible()
		await expect(
			page
				.getByText('Warm oil in a skillet over medium heat.', { exact: true })
				.last(),
		).toBeVisible()
		await expect(page.getByRole('timer')).toBeVisible()
		await expect(
			page.getByRole('button', { name: /Next/ }).last(),
		).toBeVisible()
		await page.screenshot({
			path: testInfo.outputPath('desktop-cooking-step-spot-check.png'),
		})
		await context.close()
		return
	}
	await expect(
		page
			.getByTestId('cooking-player-header')
			.getByRole('heading', { name: 'Recovery chickpea skillet' }),
	).toBeVisible()
	const timer = page.getByRole('timer')
	const timerBeforeReload = await timer
		.getAttribute('aria-label')
		.then(value => value?.match(/\d{2}:\d{2}/)?.[0] ?? null)
	expect(timerBeforeReload).toMatch(/^\d{2}:\d{2}$/)
	await expect(
		page
			.getByText('Warm oil in a skillet over medium heat.', { exact: true })
			.last(),
	).toBeVisible()

	await page.getByRole('button', { name: 'All ingredients' }).click()
	const ingredientDialog = page.getByRole('dialog', { name: 'All ingredients' })
	await page.getByRole('button', { name: 'Find a substitute for oil' }).click()
	const substitutionDialog = page.getByRole('dialog', {
		name: 'How did you handle oil?',
	})
	await expect(
		substitutionDialog.getByText('Suggestions unavailable in fixture.'),
	).toBeVisible()
	await substitutionDialog
		.getByLabel('I used something else')
		.fill('rice bran oil')
	await substitutionDialog
		.getByRole('button', { name: 'Record my choice for this step' })
		.click()
	const noteText =
		'For this step, use rice bran oil in place of oil. The original recipe instruction follows unchanged; this is not a recommendation or safety check, and no amount is inferred.'
	await expect(page.getByTestId('cook-choice-step-instruction')).toContainText(
		'For this step, use rice bran oil in place of oil.',
	)
	await expect(ingredientDialog).toBeVisible()
	await ingredientDialog.getByRole('button', { name: 'Close' }).click()
	await expect(page.getByRole('timer')).toBeVisible()
	const startVoiceBefore = page.getByRole('button', {
		name: /Start voice commands/,
	})
	await expect(startVoiceBefore).toBeVisible()
	await startVoiceBefore.click()
	await page.evaluate(() => {
		const fixture = window as typeof window & {
			__recoverySpokenText: string[]
			__recoveryEmitReadStep: () => void
		}
		fixture.__recoverySpokenText.length = 0
		fixture.__recoveryEmitReadStep()
	})
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as typeof window & { __recoverySpokenText: string[] })
						.__recoverySpokenText,
			),
		)
		.toHaveLength(1)
	const spokenBeforeReload = await page.evaluate(
		() =>
			(window as typeof window & { __recoverySpokenText: string[] })
				.__recoverySpokenText[0],
	)
	expect(spokenBeforeReload).toContain(noteText)
	const readingToastBeforeReload = page
		.getByRole('status')
		.filter({ hasText: 'Reading step aloud...' })
	await expect(readingToastBeforeReload).toBeVisible()
	await expect(readingToastBeforeReload).toBeHidden({ timeout: 5000 })
	const timerAtReload = await page
		.getByRole('timer')
		.getAttribute('aria-label')
		.then(
			value =>
				value
					?.match(/(\d{2}):(\d{2})/)
					?.slice(1)
					.map(Number) ?? null,
		)
	expect(timerAtReload).not.toBeNull()
	await page.screenshot({
		path: testInfo.outputPath('cook-choice-before-reload-settled.png'),
	})

	await page.reload()
	const resumeCooking = page.getByRole('button', { name: 'Continue Cooking' })
	await expect(resumeCooking).toBeVisible()
	await resumeCooking.click()
	await expect(
		page
			.getByTestId('cooking-player-header')
			.getByRole('heading', { name: 'Recovery chickpea skillet' }),
	).toBeVisible()
	const timerAfterReload = await page
		.getByRole('timer')
		.getAttribute('aria-label')
		.then(
			value =>
				value
					?.match(/(\d{2}):(\d{2})/)
					?.slice(1)
					.map(Number) ?? null,
		)
	expect(timerAfterReload).not.toBeNull()
	const timerSeconds = ([minutes, seconds]: number[]) => minutes * 60 + seconds
	expect(timerSeconds(timerAfterReload!)).toBeLessThan(
		timerSeconds(timerAtReload!),
	)
	await expect(
		page.getByTestId('step-renderer-instruction').last(),
	).toBeVisible()
	await expect(page.getByTestId('cook-choice-step-instruction')).toContainText(
		'For this step, use rice bran oil in place of oil.',
	)
	await expect(
		page.getByText('Original recipe instruction (unchanged)'),
	).toBeVisible()
	const recoveredInstruction = page
		.getByTestId('step-renderer-instruction')
		.last()
	await expect(recoveredInstruction).toBeInViewport()
	await expect(page.getByRole('timer')).toBeVisible()
	const startVoiceAfter = page.getByRole('button', {
		name: /Start voice commands/,
	})
	await expect(startVoiceAfter).toBeVisible()
	await startVoiceAfter.click()
	await page.evaluate(() => {
		const fixture = window as typeof window & {
			__recoverySpokenText: string[]
			__recoveryEmitReadStep: () => void
		}
		fixture.__recoverySpokenText.length = 0
		fixture.__recoveryEmitReadStep()
	})
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as typeof window & { __recoverySpokenText: string[] })
						.__recoverySpokenText,
			),
		)
		.toHaveLength(1)
	const spokenAfterReload = await page.evaluate(
		() =>
			(window as typeof window & { __recoverySpokenText: string[] })
				.__recoverySpokenText[0],
	)
	expect(spokenAfterReload).toBe(spokenBeforeReload)
	const readingToastAfterReload = page
		.getByRole('status')
		.filter({ hasText: 'Reading step aloud...' })
	await expect(readingToastAfterReload).toBeVisible()
	await expect(readingToastAfterReload).toBeHidden({ timeout: 5000 })
	await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /Running/)
	await expect
		.poll(async () => {
			const value = await page.getByRole('timer').getAttribute('aria-label')
			const match = value?.match(/(\d{2}):(\d{2})/)
			return match ? Number(match[1]) * 60 + Number(match[2]) : null
		})
		.toBeLessThan(timerSeconds(timerAfterReload!))
	const monitoringBanner = page.getByTestId('timer-monitoring-banner')
	const choiceInstruction = page.getByTestId('cook-choice-step-instruction')
	const [monitoringBounds, choiceBounds] = await Promise.all([
		monitoringBanner.boundingBox(),
		choiceInstruction.boundingBox(),
	])
	expect(monitoringBounds).not.toBeNull()
	expect(choiceBounds).not.toBeNull()
	expect(choiceBounds!.y).toBeGreaterThanOrEqual(
		monitoringBounds!.y + monitoringBounds!.height,
	)
	const [actionBounds, originalInstructionBounds, nextStepBounds] =
		await Promise.all([
			page
				.getByText('For this step, use rice bran oil in place of oil.', {
					exact: true,
				})
				.boundingBox(),
			page.getByText(/Original recipe instruction \(unchanged\)/).boundingBox(),
			page.getByRole('button', { name: /Next/ }).last().boundingBox(),
		])
	expect(actionBounds).not.toBeNull()
	expect(originalInstructionBounds).not.toBeNull()
	expect(nextStepBounds).not.toBeNull()
	expect(originalInstructionBounds!.y).toBeGreaterThanOrEqual(
		actionBounds!.y + actionBounds!.height,
	)
	await expect(
		page.getByRole('button', { name: /Next/ }).last(),
	).toBeInViewport()
	await page.screenshot({
		path: testInfo.outputPath('cook-choice-after-reload-settled.png'),
	})
	const nextButton = page.getByRole('button', { name: /Next/ }).last()
	const scrolledToTimer = await timer.evaluate(timerNode => {
		const timerElement = timerNode as HTMLElement
		let scrollContainer = timerElement.parentElement
		while (scrollContainer) {
			const overflowY = getComputedStyle(scrollContainer).overflowY
			if (
				(overflowY === 'auto' || overflowY === 'scroll') &&
				scrollContainer.scrollHeight > scrollContainer.clientHeight
			) {
				const timerBottom = timerElement.getBoundingClientRect().bottom
				const nextButton = Array.from(
					document.querySelectorAll<HTMLButtonElement>('button'),
				).find(button => button.textContent?.trim().startsWith('Next'))
				if (!nextButton) return false
				scrollContainer.scrollBy({
					top: timerBottom - nextButton.getBoundingClientRect().top + 12,
					behavior: 'auto',
				})
				return true
			}
			scrollContainer = scrollContainer.parentElement
		}
		return false
	})
	expect(scrolledToTimer).toBe(true)
	const [timerReachableBounds, nextButtonBounds] = await Promise.all([
		timer.boundingBox(),
		nextButton.boundingBox(),
	])
	expect(timerReachableBounds).not.toBeNull()
	expect(nextButtonBounds).not.toBeNull()
	expect(
		timerReachableBounds!.y + timerReachableBounds!.height,
	).toBeLessThanOrEqual(nextButtonBounds!.y)
	await page.screenshot({
		path: testInfo.outputPath('cook-choice-timer-reachable-after-scroll.png'),
	})

	expect(suggestionRequests).toHaveLength(1)
	expect(
		interceptedWrites.filter(path => /\/cooking-sessions(?:\/|$)/.test(path)),
	).toEqual([])
	expect(
		interceptedWrites.filter(path => path.includes('/substitution-feedback')),
	).toEqual([])
	expect(blockedExternalRequests).toEqual([])
	await context.close()
})
