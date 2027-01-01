import { expect, test } from '@playwright/test'
import { join } from 'node:path'

// Synthetic detector and graph responses exercise UI behavior only.
test('photo confirmation filters authored uses and shows attributed sources', async ({
	page,
}, testInfo) => {
	let ingredient = 'Butter'
	const user = {
		userId: 'member-context-test',
		username: 'context-test',
		email: 'context@example.test',
		displayName: 'Context Test',
		firstName: 'Context',
		lastName: 'Test',
		avatarUrl: '',
		statistics: {
			currentLevel: 1,
			currentXP: 0,
			currentXPGoal: 1000,
			streakCount: 0,
			recipeCount: 0,
			postCount: 0,
		},
	}
	await page.addInitScript(user => {
		const encode = (value: object) =>
			btoa(JSON.stringify(value))
				.replace(/=/g, '')
				.replace(/\+/g, '-')
				.replace(/\//g, '_')
		const accessToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: user.userId, exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture`
		localStorage.setItem(
			'auth-storage',
			JSON.stringify({
				state: {
					isAuthenticated: true,
					accessToken,
					user,
					isLoading: false,
					isHydrated: true,
				},
				version: 0,
			}),
		)
		localStorage.setItem('accessToken', accessToken)
	}, user)
	const baseUrl = new URL(
		(testInfo.project.use.baseURL as string) ||
			process.env.PLAYWRIGHT_BASE_URL ||
			'http://localhost:3200',
	)
	if (
		process.env.MEMBER_CONTEXT_SCREENSHOT_DIR &&
		testInfo.project.name === 'desktop-chromium'
	) {
		await page.setViewportSize({ width: 1600, height: 1050 })
	}
	await page.context().addCookies([
		{ name: 'NEXT_LOCALE', value: 'en', url: baseUrl.origin },
		{
			name: 'refresh_token',
			value: 'context-fixture',
			url: baseUrl.origin,
			httpOnly: true,
			sameSite: 'Strict',
		},
	])
	await page.routeWebSocket('**/*', socket => socket.close())
	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== baseUrl.origin) return route.abort('blockedbyclient')
		if (url.pathname === '/api/v1/auth/me')
			return route.fulfill({
				json: { success: true, statusCode: 200, data: user },
			})
		if (url.pathname === '/api/v1/cooking-sessions/current')
			return route.fulfill({
				json: { success: true, statusCode: 200, data: null },
			})
		if (url.pathname === '/api/ingredient-detection')
			return route.fulfill({
				json: {
					success: true,
					meta: { source: 'mock' },
					data: {
						detections: [
							{
								id: ingredient.toLowerCase(),
								name: ingredient,
								confidence: 0.99,
								boundingBox: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
							},
						],
					},
				},
			})
		if (url.pathname === '/api/photo-intelligence/photo-substitutions') {
			expect(route.request().postDataJSON()).toMatchObject({
				ingredientToReplace: ingredient,
				dishIngredients: [ingredient],
			})
			if (ingredient === 'Lemon')
				return route.fulfill({
					json: {
						success: true,
						data: {
							status: 'recommendations',
							dishName: '',
							sourceIngredient: 'lemon',
							allergenConstraints: [],
							candidates: [
								{
									alternative: 'Lime',
									context: 'general',
									ratio: 1,
									targetResolved: true,
									contextSources: [
										{
											kind: 'RECIPE_EXAMPLE',
											title:
												'Utah State University Extension — Canned Lemon Curd',
											url: 'https://extension.usu.edu/utah/files/recipes-cooking-canning/FruitSaucesSyrups.pdf',
											description:
												'The guide gives a lime-curd variation using bottled lime juice and zest. For canning, follow the full source recipe; the graph ratio is unverified.',
											descriptionVi:
												'Tài liệu có biến thể lime curd dùng nước cốt và vỏ chanh xanh. Khi đóng hộp, làm đúng toàn bộ công thức nguồn. Tỉ lệ graph chưa được xác minh.',
										},
									],
								},
							],
							withheldCount: 0,
							blockedCount: 0,
							graphScope: 'ingredient_level',
						},
					},
				})
			if (ingredient === 'Tomato')
				return route.fulfill({
					json: {
						success: true,
						data: {
							status: 'recommendations',
							dishName: '',
							sourceIngredient: 'tomato',
							allergenConstraints: [],
							candidates: [
								{
									alternative: 'Canned tomatoes',
									context: 'in cooking',
									ratio: 1,
									targetResolved: false,
									contextSources: [
										{
											kind: 'RECIPE_EXAMPLE',
											title:
												'Colorado State University Extension — How to Use Tomatoes',
											url: 'https://extension.colostate.edu/resource/how-to-use-tomatoes/',
											description:
												'The source suggests fresh or canned tomatoes for soup and notes their texture differs. It does not validate a 1:1 swap in this dish.',
											descriptionVi:
												'Nguồn gợi ý cà chua tươi hoặc đóng hộp cho súp và lưu ý kết cấu khác nhau. Nguồn chưa xác nhận tỉ lệ 1:1 cho món này.',
										},
									],
								},
							],
							withheldCount: 0,
							blockedCount: 0,
							graphScope: 'ingredient_level',
						},
					},
				})
			if (ingredient === 'Garlic')
				return route.fulfill({
					json: {
						success: true,
						data: {
							status: 'recommendations',
							dishName: '',
							sourceIngredient: 'garlic',
							allergenConstraints: [],
							candidates: [
								{
									alternative: 'Garlic powder',
									context: 'general',
									ratio: 0.25,
									targetResolved: false,
									contextSources: [
										{
											kind: 'SUBSTITUTION_GUIDE',
											title: 'NDSU Extension — Ingredient Substitutions',
											url: 'https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions',
											description:
												'The guide lists 1/8 teaspoon garlic powder for one small clove. The graph ratio has no stated unit and is unverified.',
											descriptionVi:
												'Hướng dẫn nêu 1/8 thìa cà phê bột tỏi cho một tép tỏi nhỏ. Tỉ lệ graph chưa có đơn vị được xác minh.',
										},
										{
											kind: 'RECIPE_EXAMPLE',
											title:
												'N.C. Cooperative Extension — CALS Tailgate Dry Rub',
											url: 'https://brunswick.ces.ncsu.edu/news/homegrown-features-bbq/',
											description:
												'A separate dry-rub recipe uses garlic powder. It does not test replacing fresh garlic in this dish.',
											descriptionVi:
												'Một công thức dry rub khác dùng bột tỏi. Nguồn chưa thử thay tỏi tươi trong món này.',
										},
									],
								},
							],
							withheldCount: 0,
							blockedCount: 0,
							graphScope: 'ingredient_level',
						},
					},
				})
			return route.fulfill({
				json: {
					success: true,
					data: {
						status: 'recommendations',
						dishName: '',
						sourceIngredient: 'butter',
						allergenConstraints: [],
						candidates: [
							{
								alternative: 'Coconut oil',
								context: 'in baking',
								ratio: 1,
								targetResolved: true,
								culinaryUses: ['BAKING'],
							},
							{
								alternative: 'Olive oil',
								context: 'in roasting',
								ratio: 0.75,
								targetResolved: true,
								culinaryUses: ['ROASTING'],
							},
							{
								alternative: 'Ghee',
								context: 'general',
								ratio: 1,
								targetResolved: true,
							},
						],
						withheldCount: 0,
						blockedCount: 0,
						graphScope: 'ingredient_level',
					},
				},
			})
		}
		if (url.pathname.startsWith('/api/'))
			return route.fulfill({ json: { success: false, statusCode: 503 } })
		return route.continue()
	})
	await page.goto('/scan')
	await page.getByRole('checkbox', { name: 'Scan one ingredient' }).check()
	await page.getByTestId('ingredient-scanner-file-input').setInputFiles({
		name: 'synthetic.png',
		mimeType: 'image/png',
		buffer: Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=',
			'base64',
		),
	})
	await page
		.getByRole('checkbox', { name: 'Use Butter in recipe search' })
		.check()
	await page
		.getByRole('button', { name: 'Find graph options for Butter' })
		.click()
	const panel = page.getByTestId('scan-graph-results')
	const use = panel.getByRole('combobox', { name: 'Filter by cooking use' })
	await expect(use).toBeVisible()
	await expect(panel.getByText('Ghee', { exact: true })).toBeVisible()
	const screenshotDir = process.env.MEMBER_CONTEXT_SCREENSHOT_DIR
	const capture = async (name: string) => {
		if (!screenshotDir || testInfo.project.name !== 'desktop-chromium') return
		await panel.evaluate(element => element.scrollIntoView({ block: 'center' }))
		await page.addStyleTag({
			content:
				'[data-testid="scan-graph-results"] { outline: 4px solid #dc2626; outline-offset: 3px; }',
		})
		await page.evaluate(() => {
			if (document.getElementById('member-replay-label')) return
			const label = document.createElement('div')
			label.id = 'member-replay-label'
			label.textContent =
				'Synthetic UI replay · red outline marks the graph panel'
			label.style.cssText =
				'position:fixed;top:0;left:0;z-index:2147483647;background:#991b1b;color:white;padding:8px 14px;font:600 14px sans-serif'
			document.body.appendChild(label)
		})
		await page.screenshot({ path: join(screenshotDir, name), fullPage: false })
	}
	await capture('01-all-links.png')
	await use.selectOption('BAKING')
	await expect(panel.getByText('Coconut oil', { exact: true })).toBeVisible()
	await expect(panel.getByText('Olive oil', { exact: true })).toHaveCount(0)
	await expect(panel.getByText('Ghee', { exact: true })).toHaveCount(0)
	await capture('02-baking-filter.png')
	await use.selectOption('SAUTEING')
	await expect(
		panel.getByText(/No graph links have a matching use tag/),
	).toBeVisible()
	await use.selectOption('')
	await expect(panel.getByText('Ghee', { exact: true })).toBeVisible()
	await page.getByRole('button', { name: 'Remove Butter' }).click()
	await expect(panel).toHaveCount(0)
	ingredient = 'Garlic'
	await page.getByTestId('ingredient-scanner-file-input').setInputFiles({
		name: 'synthetic-garlic.png',
		mimeType: 'image/png',
		buffer: Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=',
			'base64',
		),
	})
	await page
		.getByRole('checkbox', { name: 'Use Garlic in recipe search' })
		.check()
	await page
		.getByRole('button', { name: 'Find graph options for Garlic' })
		.click()
	await expect(
		panel.getByRole('link', {
			name: 'NDSU Extension — Ingredient Substitutions',
		}),
	).toHaveAttribute(
		'href',
		'https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions',
	)
	await expect(
		panel.getByRole('link', {
			name: 'N.C. Cooperative Extension — CALS Tailgate Dry Rub',
		}),
	).toBeVisible()
	await capture('03-garlic-sources.png')
	await page.getByRole('button', { name: 'Remove Garlic' }).click()
	ingredient = 'Tomato'
	await page.getByTestId('ingredient-scanner-file-input').setInputFiles({
		name: 'synthetic-tomato.png',
		mimeType: 'image/png',
		buffer: Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=',
			'base64',
		),
	})
	await page
		.getByRole('checkbox', { name: 'Use Tomato in recipe search' })
		.check()
	await page
		.getByRole('button', { name: 'Find graph options for Tomato' })
		.click()
	await expect(
		panel.getByRole('link', {
			name: 'Colorado State University Extension — How to Use Tomatoes',
		}),
	).toHaveAttribute(
		'href',
		'https://extension.colostate.edu/resource/how-to-use-tomatoes/',
	)
	await capture('04-tomato-sources.png')
	await page.getByRole('button', { name: 'Remove Tomato' }).click()
	ingredient = 'Lemon'
	await page.getByTestId('ingredient-scanner-file-input').setInputFiles({
		name: 'synthetic-lemon.png',
		mimeType: 'image/png',
		buffer: Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=',
			'base64',
		),
	})
	await page
		.getByRole('checkbox', { name: 'Use Lemon in recipe search' })
		.check()
	await page
		.getByRole('button', { name: 'Find graph options for Lemon' })
		.click()
	await expect(
		panel.getByRole('link', {
			name: 'Utah State University Extension — Canned Lemon Curd',
		}),
	).toHaveAttribute(
		'href',
		'https://extension.usu.edu/utah/files/recipes-cooking-canning/FruitSaucesSyrups.pdf',
	)
	await capture('05-lemon-sources.png')
})
