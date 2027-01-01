import { expect, test, type Page } from '@playwright/test'

const apiOrigin = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'
const corsHeaders = {
	'access-control-allow-origin': apiOrigin,
	'access-control-allow-credentials': 'true',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
	'access-control-allow-headers': 'authorization, content-type, accept',
}

const recipeId = '6afd5f083c6d3b37d144bb78'
const recipe = {
	id: recipeId,
	createdAt: '2026-12-10T00:00:00Z',
	updatedAt: '2026-12-10T00:00:00Z',
	recipeStatus: 'DRAFT',
	title: 'Cacio e Pepe',
	description: 'Catalog-authored alternative display fixture.',
	coverImageUrl: ['/images/recipes/shakshuka.webp'],
	videoUrl: [],
	difficulty: 'Beginner',
	prepTimeMinutes: 10,
	cookTimeMinutes: 20,
	totalTimeMinutes: 30,
	servings: 2,
	cuisineType: 'Italian',
	dietaryTags: [],
	fullIngredientList: [
		{ name: 'Tonnarelli or spaghetti', quantity: '200', unit: 'g' },
		{ name: 'Pecorino Romano', quantity: '150', unit: 'g' },
		{ name: 'Black pepper', quantity: '2', unit: 'tbsp' },
	],
	steps: [
		{
			stepNumber: 1,
			title: 'Toast pepper',
			description:
				'Coarse crack peppercorns. Toast in dry pan until fragrant. Add a ladle of pasta water to create a pepper-infused cream.',
			timerSeconds: 0,
		},
		{
			stepNumber: 2,
			title: 'Cook pasta',
			description:
				'Less water than usual (for starchier water). Cook to 1 min under al dente.',
			timerSeconds: 0,
		},
		{
			stepNumber: 3,
			title: 'Emulsify',
			description:
				'Toss pasta with pepper cream and gradually add finely grated pecorino while tossing vigorously, splashing pasta water as needed.',
			timerSeconds: 0,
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
}

test.use({ serviceWorkers: 'block' })

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
	})
})

async function installRecipeRoutes(page: Page, suggestionRequests: string[]) {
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
					data: { accessToken: 'synthetic-authored-option-token' },
				}),
			})
			return
		}
		if (
			request.method() === 'GET' &&
			url.pathname === '/api/v1/auth/settings/cooking'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: { allergies: [], dietaryRestrictions: [] },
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
						userId: 'mobile-visual-fixture',
						email: 'mobile-fixture@example.test',
						username: 'mobile-fixture',
						firstName: 'Mobile',
						lastName: 'Fixture',
						dob: '2000-01-01',
						displayName: 'Mobile Fixture',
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
			url.pathname === `/api/v1/recipes/${recipeId}`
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
			url.pathname === `/api/v1/recipes/${recipeId}/social-proof`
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
			request.method() === 'GET' &&
			url.pathname === '/api/v1/cooking-sessions/current'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
			})
			return
		}
		if (
			request.method() === 'POST' &&
			url.pathname === '/api/v1/suggest_substitutions'
		) {
			suggestionRequests.push('POST')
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
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/json' },
			body: JSON.stringify({ success: true, statusCode: 200, data: [] }),
		})
	})
}

for (const locale of ['en', 'vi'] as const) {
	test(`mobile Cook Now shows the catalog-listed full-recipe option before AI in ${locale}`, async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({ width: 390, height: 844 })
		const suggestionRequests: string[] = []
		await installRecipeRoutes(page, suggestionRequests)
		const words =
			locale === 'en'
				? {
						manage: 'Manage',
						preview: 'Preview cooking',
						start: "Let's Cook!",
						allIngredients: 'All ingredients',
					}
				: {
						manage: 'Quản lý',
						preview: 'Xem thử cách nấu',
						start: 'Bắt đầu nấu',
						allIngredients: 'Tất cả nguyên liệu',
					}
		await page
			.context()
			.addCookies([{ name: 'NEXT_LOCALE', value: locale, url: apiOrigin }])
		await page.goto(
			`/auth/sign-in?returnTo=${encodeURIComponent(`/recipes/${recipeId}`)}`,
		)
		await page
			.getByTestId('signin-username')
			.fill('mobile-fixture@example.test')
		await page.getByTestId('signin-password').fill('synthetic-only-password')
		await page.getByTestId('signin-submit').click()
		await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`))
		await expect(
			page.getByRole('heading', { name: 'Cacio e Pepe', exact: true }),
		).toBeVisible()
		await page.getByRole('button', { name: words.manage }).click()
		await page.getByRole('menuitem', { name: words.preview }).click()
		await page.getByRole('button', { name: words.start }).click()
		await page.getByRole('tab', { name: '2' }).click()
		await expect(
			page.getByText(
				locale === 'vi'
					? 'Dùng ít nước hơn bình thường để nước có nhiều tinh bột. Luộc mì ít hơn độ al dente 1 phút.'
					: 'Less water than usual (for starchier water). Cook to 1 min under al dente.',
				{ exact: true },
			),
		).toBeVisible()
		await page.getByRole('button', { name: words.allIngredients }).click()
		const ingredientDialog = page.getByRole('dialog', {
			name: words.allIngredients,
		})
		await ingredientDialog
			.getByRole('button', {
				name:
					locale === 'en'
						? /Find a substitute for Tonnarelli or spaghetti/i
						: /Tìm nguyên liệu thay thế cho Tonnarelli or spaghetti/i,
			})
			.click()
		const substitutionDialog = page.getByRole('dialog').last()
		await expect(substitutionDialog).toContainText(
			locale === 'en'
				? 'Recipe-listed option'
				: 'Lựa chọn có ghi trong công thức',
		)
		await expect(substitutionDialog).not.toContainText(
			locale === 'vi' ? 'Gợi ý từ AI' : 'AI-generated suggestions',
		)
		const listedOption = substitutionDialog.getByTestId('recipe-listed-option')
		await expect(listedOption).toContainText('200 g Tonnarelli or spaghetti')
		await expect(listedOption).toContainText(
			locale === 'en'
				? 'This is the amount for the full recipe, not the amount remaining.'
				: 'Đây là lượng cho toàn bộ công thức, không phải lượng còn cần thêm.',
		)
		await expect(substitutionDialog.getByRole('alert')).toHaveCount(0)
		expect(suggestionRequests).toEqual([])
		await page.screenshot({
			path: testInfo.outputPath(
				`cacio-e-pepe-authored-option-${locale}-390px.png`,
			),
			fullPage: false,
		})
		await substitutionDialog
			.getByRole('button', {
				name:
					locale === 'vi'
						? 'Đóng gợi ý thay thế'
						: 'Close substitution suggestions',
				exact: true,
			})
			.click()
		await ingredientDialog
			.getByRole('button', {
				name:
					locale === 'en'
						? /Find a substitute for Pecorino Romano/i
						: /Tìm nguyên liệu thay thế cho Pecorino Romano/i,
			})
			.click()
		await expect(
			page.getByRole('dialog').last().getByTestId('recipe-listed-option'),
		).toHaveCount(0)
		expect(suggestionRequests).toEqual([])
	})
}
