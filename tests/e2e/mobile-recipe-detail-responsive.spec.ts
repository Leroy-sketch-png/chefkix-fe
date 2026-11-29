import { expect, test } from '@playwright/test'

const apiOrigin = 'http://localhost:3200'
const corsHeaders = {
	'access-control-allow-origin': apiOrigin,
	'access-control-allow-credentials': 'true',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
	'access-control-allow-headers':
		'authorization, content-type, accept, x-requested-with',
}

test.use({ serviceWorkers: 'block' })

test('phone recipe detail keeps signed-out cook intent tied to the recipe', async ({
	page,
}, testInfo) => {
	await page.setViewportSize({ width: 360, height: 640 })
	await page.addInitScript(() => {
		localStorage.setItem(
			'auth-storage',
			JSON.stringify({
				state: {
					isAuthenticated: false,
					isHydrated: true,
					isLoading: false,
					user: null,
					accessToken: null,
				},
				version: 0,
			}),
		)
	})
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
						title:
							'Slow-roasted tomato and chickpea skillet with crispy herbed flatbread',
						description:
							'A warm skillet meal with slow-roasted tomatoes, chickpeas, fresh herbs, and crisp flatbread for a relaxed weeknight dinner.',
						coverImageUrl: [],
						videoUrl: ['https://videos.example.invalid/recipe.mp4'],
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
		if (
			request.method() === 'GET' &&
			url.pathname ===
				'/api/v1/posts/reviews/recipe/mobile-readiness-fixture/stats'
		) {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					success: true,
					statusCode: 200,
					data: {
						recipeId: 'mobile-readiness-fixture',
						averageRating: 0,
						totalReviews: 0,
					},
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
		page.getByRole('heading', {
			name: 'Slow-roasted tomato and chickpea skillet with crispy herbed flatbread',
		}),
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

	const mobileHeroCopy = page.getByTestId('recipe-detail-hero-copy-mobile')
	const mobileDifficulty = page.getByTestId('recipe-detail-mobile-difficulty')
	const mobileXp = page.getByTestId('recipe-detail-mobile-xp')
	const mobileTitle = page.getByTestId('recipe-detail-mobile-title')
	const mobileDescription = page.getByTestId('recipe-detail-mobile-description')
	const heroMedia = page.getByTestId('recipe-detail-hero-media')
	await page.setViewportSize({ width: 240, height: 411 })
	await expect(mobileHeroCopy).toBeVisible()
	await expect(mobileXp).toBeVisible()
	await expect(page.getByTestId('recipe-detail-video-button')).toBeVisible()
	await expect(
		page
			.getByRole('img', {
				name: 'Slow-roasted tomato and chickpea skillet with crispy herbed flatbread',
			})
			.first(),
	).toBeVisible()
	const [mediaBox, difficultyBox, xpBox, titleBox, descriptionBox] =
		await Promise.all([
			heroMedia.boundingBox(),
			mobileDifficulty.boundingBox(),
			mobileXp.boundingBox(),
			mobileTitle.boundingBox(),
			mobileDescription.boundingBox(),
		])
	expect(mediaBox).not.toBeNull()
	expect(difficultyBox).not.toBeNull()
	expect(xpBox).not.toBeNull()
	expect(titleBox).not.toBeNull()
	expect(descriptionBox).not.toBeNull()
	expect(difficultyBox!.y).toBeGreaterThanOrEqual(
		mediaBox!.y + mediaBox!.height - 1,
	)
	expect(xpBox!.y).toBeGreaterThanOrEqual(mediaBox!.y + mediaBox!.height - 1)
	expect(
		xpBox!.x + xpBox!.width <= difficultyBox!.x ||
			difficultyBox!.x + difficultyBox!.width <= xpBox!.x ||
			xpBox!.y + xpBox!.height <= difficultyBox!.y ||
			difficultyBox!.y + difficultyBox!.height <= xpBox!.y,
	).toBe(true)
	expect(titleBox!.y).toBeGreaterThanOrEqual(
		Math.max(
			difficultyBox!.y + difficultyBox!.height,
			xpBox!.y + xpBox!.height,
		),
	)
	expect(descriptionBox!.y).toBeGreaterThanOrEqual(
		titleBox!.y + titleBox!.height,
	)
	const [videoBox, narrowTimeBox] = await Promise.all([
		page.getByTestId('recipe-detail-video-button').boundingBox(),
		time.boundingBox(),
	])
	expect(videoBox).not.toBeNull()
	expect(narrowTimeBox).not.toBeNull()
	expect(videoBox!.x).toBeGreaterThanOrEqual(mediaBox!.x)
	expect(videoBox!.y).toBeGreaterThanOrEqual(mediaBox!.y)
	expect(videoBox!.x + videoBox!.width).toBeLessThanOrEqual(
		mediaBox!.x + mediaBox!.width,
	)
	expect(videoBox!.y + videoBox!.height).toBeLessThanOrEqual(
		mediaBox!.y + mediaBox!.height,
	)
	expect(narrowTimeBox!.x).toBeGreaterThanOrEqual(0)
	expect(narrowTimeBox!.x + narrowTimeBox!.width).toBeLessThanOrEqual(240)
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth >
				document.documentElement.clientWidth,
		),
	).toBe(false)
	await page.screenshot({
		path: testInfo.outputPath('recipe-detail-240px-effective-width.png'),
	})
	await mobileTitle.evaluate(element => {
		;(element as HTMLElement).scrollIntoView({
			block: 'start',
			behavior: 'instant',
		})
	})
	const [narrowTitleBox, titleNavBox] = await Promise.all([
		mobileTitle.boundingBox(),
		nav.boundingBox(),
	])
	expect(narrowTitleBox).not.toBeNull()
	expect(titleNavBox).not.toBeNull()
	expect(narrowTitleBox!.y).toBeGreaterThanOrEqual(0)
	expect(narrowTitleBox!.y + narrowTitleBox!.height).toBeLessThanOrEqual(
		titleNavBox!.y,
	)
	await page.screenshot({
		path: testInfo.outputPath('recipe-detail-240px-title-flow.png'),
	})
	await cooking.scrollIntoViewIfNeeded()
	await expect(cooking).toBeInViewport()
	const [narrowActionBox, narrowNavBox] = await Promise.all([
		cooking.boundingBox(),
		nav.boundingBox(),
	])
	expect(narrowActionBox).not.toBeNull()
	expect(narrowNavBox).not.toBeNull()
	expect(narrowActionBox!.y + narrowActionBox!.height).toBeLessThanOrEqual(
		narrowNavBox!.y,
	)

	await page.setViewportSize({ width: 1440, height: 900 })
	await expect(mobileHeroCopy).toBeHidden()
	await expect(page.getByTestId('recipe-detail-desktop-xp')).toBeVisible()
	await expect(
		page.getByTestId('recipe-detail-hero-copy-desktop'),
	).toBeVisible()
	await expect(
		page.getByTestId('recipe-detail-desktop-difficulty'),
	).toBeVisible()
	await expect(page.getByTestId('recipe-detail-desktop-title')).toBeVisible()
	const [desktopDifficultyBox, desktopTitleBox, desktopXpBox, desktopVideoBox] =
		await Promise.all([
			page.getByTestId('recipe-detail-desktop-difficulty').boundingBox(),
			page.getByTestId('recipe-detail-desktop-title').boundingBox(),
			page.getByTestId('recipe-detail-desktop-xp').boundingBox(),
			page.getByTestId('recipe-detail-video-button').boundingBox(),
		])
	expect(desktopDifficultyBox).not.toBeNull()
	expect(desktopTitleBox).not.toBeNull()
	expect(desktopXpBox).not.toBeNull()
	expect(desktopVideoBox).not.toBeNull()
	expect(desktopDifficultyBox!.y + desktopDifficultyBox!.height).toBeLessThan(
		desktopTitleBox!.y,
	)
	expect(
		desktopXpBox!.x >= desktopVideoBox!.x + desktopVideoBox!.width ||
			desktopVideoBox!.x >= desktopXpBox!.x + desktopXpBox!.width ||
			desktopXpBox!.y >= desktopVideoBox!.y + desktopVideoBox!.height ||
			desktopVideoBox!.y >= desktopXpBox!.y + desktopXpBox!.height,
	).toBe(true)
	await page.locator('#main-content').evaluate(element => {
		;(element as HTMLElement).scrollTo({ top: 0, behavior: 'instant' })
	})
	await page.screenshot({
		path: testInfo.outputPath('recipe-detail-desktop-layout.png'),
	})

	await page.setViewportSize({ width: 800, height: 360 })
	await page.locator('#main-content').evaluate(element => {
		;(element as HTMLElement).scrollTo({ top: 0, behavior: 'instant' })
	})
	await expect(mobileHeroCopy).toBeVisible()
	await expect(mobileXp).toBeVisible()
	await expect(page.getByTestId('recipe-detail-hero-copy-desktop')).toBeHidden()
	await expect(
		page.getByTestId('recipe-detail-desktop-difficulty'),
	).toBeHidden()
	const [
		landscapeMediaBox,
		landscapeDifficultyBox,
		landscapeXpBox,
		landscapeTitleBox,
	] = await Promise.all([
		heroMedia.boundingBox(),
		mobileDifficulty.boundingBox(),
		mobileXp.boundingBox(),
		mobileTitle.boundingBox(),
	])
	expect(landscapeMediaBox).not.toBeNull()
	expect(landscapeDifficultyBox).not.toBeNull()
	expect(landscapeXpBox).not.toBeNull()
	expect(landscapeTitleBox).not.toBeNull()
	expect(landscapeDifficultyBox!.y).toBeGreaterThanOrEqual(
		landscapeMediaBox!.y + landscapeMediaBox!.height - 1,
	)
	expect(landscapeXpBox!.y).toBeGreaterThanOrEqual(
		landscapeMediaBox!.y + landscapeMediaBox!.height - 1,
	)
	expect(landscapeTitleBox!.y).toBeGreaterThanOrEqual(
		Math.max(
			landscapeDifficultyBox!.y + landscapeDifficultyBox!.height,
			landscapeXpBox!.y + landscapeXpBox!.height,
		),
	)
	await page.screenshot({
		path: testInfo.outputPath('recipe-detail-short-landscape.png'),
	})
	await cooking.scrollIntoViewIfNeeded()
	await expect(cooking).toBeInViewport()
	const landscapeActionBox = await cooking.boundingBox()
	expect(landscapeActionBox).not.toBeNull()
	expect(landscapeActionBox!.y).toBeGreaterThanOrEqual(0)
	expect(
		landscapeActionBox!.y + landscapeActionBox!.height,
	).toBeLessThanOrEqual(360)
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth >
				document.documentElement.clientWidth,
		),
	).toBe(false)

	await page.setViewportSize({ width: 360, height: 640 })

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

	await page.goBack()
	await expect(page).toHaveURL(/\/recipes\/mobile-readiness-fixture$/)
	await page.getByRole('button', { name: /Start Cooking/ }).click()
	const secondAuthGate = page.getByRole('dialog', { name: 'Ready to cook?' })
	await expect(secondAuthGate).toContainText('Ready to cook?')
	await secondAuthGate.getByRole('button', { name: 'Create Account' }).click()
	await expect(page).toHaveURL(
		/\/auth\/sign-up\?returnTo=%2Frecipes%2Fmobile-readiness-fixture$/,
	)
	await expect(writeRequests).toEqual([])
})
