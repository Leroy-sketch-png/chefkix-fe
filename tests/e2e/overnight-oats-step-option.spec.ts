import { expect, test, type Page } from '@playwright/test'

const apiOrigin = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'
const corsHeaders = {
	'access-control-allow-origin': apiOrigin,
	'access-control-allow-credentials': 'true',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
	'access-control-allow-headers': 'authorization, content-type, accept',
}

const recipeId = '6afd5f083c6d3b37d144bb78' // synthetic transport route ID, seed fields below
const recipe = {
	id: recipeId,
	createdAt: '2026-12-10T00:00:00Z',
	updatedAt: '2026-12-10T00:00:00Z',
	recipeStatus: 'DRAFT',
	title: 'Overnight Oats',
	description: 'Zero-effort breakfast. Mix and sleep. Wake up to perfection.',
	coverImageUrl: [],
	videoUrl: [],
	difficulty: 'Beginner',
	prepTimeMinutes: 5,
	cookTimeMinutes: 0,
	totalTimeMinutes: 5,
	servings: 1,
	cuisineType: 'American',
	dietaryTags: ['vegetarian'],
	fullIngredientList: [
		{ name: 'Rolled oats', quantity: '1/2', unit: 'cup' },
		{ name: 'Milk', quantity: '1/2', unit: 'cup' },
		{ name: 'Greek yogurt', quantity: '1/4', unit: 'cup' },
		{ name: 'Chia seeds', quantity: '1', unit: 'tbsp' },
		{ name: 'Honey', quantity: '1', unit: 'tbsp' },
		{ name: 'Mixed berries', quantity: '1/2', unit: 'cup' },
	],
	steps: [
		{
			stepNumber: 1,
			title: 'Combine base',
			description: 'Oats, milk, yogurt, chia seeds in jar',
			timerSeconds: 120,
		},
		{
			stepNumber: 2,
			title: 'Add sweetener',
			description: 'Honey or maple syrup to taste',
			timerSeconds: 30,
		},
		{
			stepNumber: 3,
			title: 'Refrigerate',
			description: 'Cover and refrigerate overnight (8+ hours)',
			timerSeconds: 60,
		},
		{
			stepNumber: 4,
			title: 'Top and serve',
			description: 'Fresh berries, nuts, granola',
			timerSeconds: 120,
		},
	],
	xpReward: 60,
	difficultyMultiplier: 1,
	rewardBadges: [],
	skillTags: ['no-cook', 'meal-prep'],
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

test.use({ serviceWorkers: 'block', actionTimeout: 12000 })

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
	test(`Overnight Oats active and finished author evidence in ${locale}`, async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({ width: 390, height: 844 })
		const requests: string[] = []
		await installRecipeRoutes(page, requests)
		const vi = locale === 'vi'
		const all = vi ? 'Tất cả nguyên liệu' : 'All ingredients'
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
		await expect(
			page.getByRole('heading', { name: 'Overnight Oats', exact: true }),
		).toBeVisible()
		await page.getByRole('button', { name: vi ? 'Quản lý' : 'Manage' }).click()
		await page
			.getByRole('menuitem', {
				name: vi ? 'Xem thử cách nấu' : 'Preview cooking',
			})
			.click()
		await page
			.getByRole('button', { name: vi ? 'Bắt đầu nấu' : "Let's Cook!" })
			.click()
		const openHoney = async (step: string) => {
			await page
				.getByRole('tab', { name: new RegExp(`(?:^| )${step}$`) })
				.click()
			await page.getByRole('button', { name: all }).click()
			await page
				.getByRole('dialog', { name: all })
				.getByRole('button', {
					name: vi
						? /Tìm nguyên liệu thay thế cho Honey/i
						: /Find a substitute for Honey/i,
				})
				.click()
			return page.getByRole('dialog').last()
		}
		const active = await openHoney('2')
		const card = active.getByTestId('recipe-listed-option')
		await expect(active.getByRole('heading')).toHaveText(
			vi ? 'Có thể thay Honey bằng gì?' : 'What can replace Honey?',
		)
		await expect(card).toContainText('Honey or maple syrup to taste')
		await expect(
			active.getByText('Honey or maple syrup to taste', { exact: true }),
		).toHaveCount(1)
		await expect(card).toContainText(
			vi ? 'Lựa chọn có ghi trong công thức' : 'Recipe-listed option',
		)
		await expect(card).toContainText(vi ? 'chưa được kiểm tra' : 'not checked')
		await expect(card).not.toContainText('1 tbsp')
		const returnName = vi
			? 'Tôi có nguyên liệu còn lại. Quay về bước 2'
			: 'I have the other option. Back to step 2'
		const back = card.getByRole('button', { name: returnName, exact: true })
		await expect(back).toBeVisible()
		await expect(active).toContainText(
			vi ? 'Tìm lựa chọn khác' : 'Look for other options',
		)
		await page.screenshot({
			scale: 'css',
			path: testInfo.outputPath(`overnight-oats-active-${locale}-390.png`),
		})
		await back.tap()
		await expect(page.getByRole('dialog')).toHaveCount(0)
		await expect(
			page.getByText('Honey or maple syrup to taste', { exact: true }).first(),
		).toBeVisible()
		await page.screenshot({
			scale: 'css',
			path: testInfo.outputPath(`overnight-oats-return-${locale}-390.png`),
		})
		await openHoney('2')
		await active
			.getByText(vi ? 'Không, tôi đã làm xong' : 'No, it’s already finished', {
				exact: true,
			})
			.click()
		await expect(card).toHaveCount(0)
		await expect(active).toContainText(
			vi ? 'Không gợi ý hay ghi nhận' : 'No swap will be suggested or recorded',
		)
		await page.screenshot({
			path: testInfo.outputPath(`overnight-oats-finished-${locale}-390.png`),
		})
		await active
			.getByRole('button', {
				name: vi ? 'Đóng gợi ý thay thế' : 'Close substitution suggestions',
				exact: true,
			})
			.click()
		const ingredients = page.getByRole('dialog', { name: all })
		await ingredients
			.getByRole('button', { name: 'Close', exact: true })
			.click()
		await expect(ingredients).toHaveCount(0)
		const next = await openHoney('3')
		await expect(next.getByTestId('recipe-listed-option')).toHaveCount(0)
		await expect(next).not.toContainText(
			vi ? 'Gợi ý từ AI' : 'AI-generated suggestions',
		)
		await next
			.getByText(
				vi
					? 'Xem hướng dẫn của công thức ở bước 2'
					: 'Read the recipe’s instruction for step 2',
				{ exact: true },
			)
			.click()
		await expect(
			next.getByText('Honey or maple syrup to taste', { exact: true }),
		).toBeVisible()
		await expect(next.getByRole('radio')).toHaveCount(0)
		await expect(next.getByRole('button', { name: returnName })).toHaveCount(0)
		await expect(next).toContainText(
			vi
				? 'Bước bạn đang làm không thay đổi'
				: 'Nothing changes at your current step',
		)
		await page.screenshot({
			path: testInfo.outputPath(`overnight-oats-no-option-${locale}-390.png`),
		})
		expect(requests).toEqual([])
	})
}
