import { expect, Page, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Deterministic browser replays for the catalog case recorded in the M-01
 * receipt. The first two tests use reconstructed graph response fixtures; the
 * opt-in third test consumes envelopes emitted by the real monolith controller
 * test. All tests fix the suggestion response; none calls a live model or uses
 * participant/user data. Placeholder rows are renderer fixtures, never evidence.
 */
const recipeId = '6afd5f083c6d3b37d144bd18'
const recipe = {
	id: recipeId,
	createdAt: '2026-10-30T08:17:11.947Z',
	updatedAt: '2026-11-17T08:17:11.947Z',
	recipeStatus: 'PUBLISHED',
	title: 'Banana Bread',
	description: 'Banana bread with melted butter.',
	coverImageUrl: [],
	videoUrl: [],
	difficulty: 'Beginner',
	prepTimeMinutes: 15,
	cookTimeMinutes: 55,
	totalTimeMinutes: 70,
	servings: 8,
	cuisineType: 'American',
	dietaryTags: [],
	fullIngredientList: [
		{ name: 'Overripe bananas', quantity: '4', unit: 'whole' },
		{ name: 'Butter', quantity: '115', unit: 'g' },
		{ name: 'Sugar', quantity: '150', unit: 'g' },
		{ name: 'Eggs', quantity: '2', unit: 'whole' },
		{ name: 'Flour', quantity: '260', unit: 'g' },
		{ name: 'Baking soda', quantity: '1', unit: 'tsp' },
	],
	steps: [
		{ stepNumber: 1, title: 'Mash', description: 'Mash the overripe bananas.' },
		{
			stepNumber: 2,
			title: 'Mix',
			description: 'Melted butter, sugar, eggs, mashed banana.',
		},
		{
			stepNumber: 3,
			title: 'Fold',
			description: 'Gently fold flour and baking soda. Do not overmix.',
		},
		{
			stepNumber: 4,
			title: 'Bake',
			description: 'Bake until a skewer comes out with moist crumbs.',
		},
	],
	xpReward: 0,
	difficultyMultiplier: 1,
	rewardBadges: [],
	skillTags: [],
	likeCount: 0,
	saveCount: 0,
	viewCount: 1,
	cookCount: 0,
	author: { userId: 'catalog-record', username: 'catalog' },
	isLiked: false,
	isSaved: false,
}

const foodJsonSha256 =
	'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e'
const graphProvenance = {
	source: 'FooDB 1.0',
	releaseDate: '2020-04-07',
	license: 'CC BY-NC 4.0',
	scope: 'Top-255 profile scope; export-eligible edges only',
	interpretation:
		'Missing relations are unknown; presence is not quantity or substitution evidence.',
	manifestSha256:
		'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
	nodesSha256:
		'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
	edgesSha256:
		'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
}

function pairIdentity(candidate: string, resolved: boolean) {
	return {
		candidateIngredient: candidate,
		productGraphIdentity: {
			status: resolved ? 'resolved' : 'unresolved',
			originalFoodId: '667',
			candidateFoodId: resolved ? '973' : null,
			...(resolved
				? { originalFoodName: 'Butter', candidateFoodName: 'Coconut oil' }
				: {}),
			sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
			sourceFoodJsonSha256: foodJsonSha256,
		},
	}
}

function reconstructedComposition(foodId: '667' | '973') {
	const name = foodId === '667' ? 'Butter' : 'Coconut oil'
	return {
		status: 'AVAILABLE',
		provenance: graphProvenance,
		food: { id: `foodb:1.0:food-id:${foodId}`, name, type: 'Food' },
		filteredKnownRelationCount: 17,
		compounds: Array.from({ length: 17 }, (_, index) => ({
			id: `foodb:1.0:compound-id:${900000 + index}`,
			name: `RECONSTRUCTED PLACEHOLDER ${index + 1}`,
			predicate: 'has_compound',
			presence: 'PRESENT',
			contentRowSupport: 1,
			exportEligibleSupport: 1,
		})),
	}
}

async function setupReplay(
	page: Page,
	identityMode: 'resolved' | 'unresolved',
	options: { graphEnvelopeDirectory?: string; candidates?: string[] } = {},
) {
	const calls = {
		suggestion: 0,
		identity: 0,
		composition: [] as string[],
		feedback: 0,
	}
	await page.setViewportSize({ width: 390, height: 844 })
	await page.addInitScript(() => {
		const user = {
			userId: 'smart-substitute-demo',
			username: 'demo',
			email: 'demo@example.test',
			displayName: 'Recorded replay',
			firstName: 'Recorded',
			lastName: 'Replay',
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
		const encode = (value: object) =>
			btoa(JSON.stringify(value))
				.replace(/=/g, '')
				.replace(/\+/g, '-')
				.replace(/\//g, '_')
		const accessToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
			sub: 'smart-substitute-demo',
			iat: Math.floor(Date.now() / 1000),
			exp: Math.floor(Date.now() / 1000) + 3600,
		})}.replay-only`
		localStorage.setItem(
			'auth-storage',
			JSON.stringify({
				state: { isAuthenticated: true, accessToken, user, isLoading: false },
				version: 0,
			}),
		)
		localStorage.setItem('accessToken', accessToken)
		document.addEventListener('DOMContentLoaded', () => {
			const banner = document.createElement('div')
			banner.textContent =
				'RECONSTRUCTED REPLAY · API fixtures, no live model or backend'
			banner.setAttribute('role', 'note')
			banner.style.cssText =
				'position:fixed;z-index:2147483647;top:0;left:0;right:0;padding:6px;background:#fff2cc;color:#3b2f00;text-align:center;font:12px/1.3 sans-serif'
			document.body.append(banner)
		})
	})
	await page.route('**/api/v1/**', async route => {
		const request = route.request()
		const url = new URL(request.url())
		const path = url.pathname
		const json = (data: unknown, status = 200) =>
			route.fulfill({
				status,
				contentType: 'application/json',
				body: JSON.stringify({
					success: status < 400,
					statusCode: status,
					data,
				}),
			})
		if (path === `/api/v1/recipes/${recipeId}` && request.method() === 'GET') {
			await json(recipe)
			return
		}
		if (
			path === `/api/v1/recipes/${recipeId}/social-proof` &&
			request.method() === 'GET'
		) {
			await json({ cookCount: 0, postCount: 0, recentCookers: [] })
			return
		}
		if (
			path.endsWith('/suggest_substitutions') &&
			request.method() === 'POST'
		) {
			calls.suggestion += 1
			const substitutions = options.candidates
				? options.candidates.map(name => ({
						name,
						ratio: null,
						notes: null,
						confidenceScore: null,
					}))
				: [
						{
							name: 'Coconut Oil',
							ratio: null,
							notes: null,
							confidenceScore: null,
						},
						{
							name: 'Vegetable Oil',
							ratio: null,
							notes: null,
							confidenceScore: null,
						},
						{
							name: 'Applesauce',
							ratio: null,
							notes: null,
							confidenceScore: null,
						},
					]
			await json({
				originalIngredient: 'Butter',
				reason: 'unavailable',
				substitutions,
			})
			return
		}
		if (
			path.endsWith('/knowledge/product/pair-identities') &&
			request.method() === 'POST'
		) {
			calls.identity += 1
			const body = request.postDataJSON() as {
				originalIngredient: string
				candidateIngredients: string[]
			}
			if (options.graphEnvelopeDirectory) {
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: readFileSync(
						join(options.graphEnvelopeDirectory, 'pair-identities.json'),
						'utf8',
					),
				})
				return
			}
			await json({
				originalIngredient: body.originalIngredient,
				candidates: body.candidateIngredients.map((candidate, index) =>
					pairIdentity(candidate, identityMode === 'resolved' && index === 0),
				),
			})
			return
		}
		const composition = path.match(
			/\/knowledge\/product\/foods\/([1-9]\d{0,18})\/compounds$/,
		)
		if (composition && request.method() === 'GET') {
			calls.composition.push(composition[1])
			if (options.graphEnvelopeDirectory) {
				if (composition[1] !== '667' && composition[1] !== '973') {
					await json({ error: 'Unexpected source ID in this replay.' }, 500)
					return
				}
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: readFileSync(
						join(
							options.graphEnvelopeDirectory,
							`composition-${composition[1]}.json`,
						),
						'utf8',
					),
				})
				return
			}
			if (composition[1] !== '667' && composition[1] !== '973') {
				await json({ error: 'Unexpected source ID in this fixture.' }, 500)
				return
			}
			await json(reconstructedComposition(composition[1] as '667' | '973'))
			return
		}
		if (
			path === '/api/v1/cooking-sessions/current' &&
			request.method() === 'GET'
		) {
			await json(null)
			return
		}
		if (/\/cooking-sessions(?:\/|$)/.test(path) && request.method() !== 'GET') {
			calls.feedback += 1
			await json({ message: 'Writes are disabled in this demo.' }, 405)
			return
		}
		await json([], 404)
	})
	return calls
}

test('positive recorded proposal replay renders exact pair and its pinned boundary', async ({
	page,
}) => {
	const calls = await setupReplay(page, 'resolved')
	await page.goto(`/recipes/${recipeId}`)
	await expect(
		page.getByRole('heading', { name: 'Banana Bread' }),
	).toBeVisible()
	await page
		.getByRole('button', { name: /find substitute for butter/i })
		.click()
	await expect(page.getByText('Coconut Oil', { exact: true })).toBeVisible()
	const coconutOilCard = page
		.locator('li')
		.filter({ hasText: 'Coconut Oil' })
		.getByTestId('product-graph-pair-evidence')
	await expect(
		coconutOilCard.getByText(
			'17 shared listed compounds matched by exact source compound ID.',
		),
	).toBeVisible()
	await expect(coconutOilCard.getByText(/foodb:1\.0:food-id:667/)).toBeVisible()
	await expect(coconutOilCard.getByText(/foodb:1\.0:food-id:973/)).toBeVisible()
	await expect(
		coconutOilCard.getByText(
			'Listed presence does not establish amount, recipe fit, nutrition, flavor, allergen status, or safety.',
		),
	).toBeVisible()
	await expect(
		coconutOilCard.getByText(
			'No trusted FooDB IDs are resolved for this exact pair, so no compound comparison was made.',
		),
	).toHaveCount(0)
	expect(calls).toMatchObject({ suggestion: 1, identity: 1, feedback: 0 })
	expect(calls.composition.sort()).toEqual(['667', '973'])
	await coconutOilCard.scrollIntoViewIfNeeded()
	await page.screenshot({
		path: 'test-results/e2e/smart-substitute-banana-bread-positive-mobile.png',
		fullPage: false,
	})
})

test('negative control withholds pair evidence when the exact identity is unresolved', async ({
	page,
}) => {
	const calls = await setupReplay(page, 'unresolved')
	await page.goto(`/recipes/${recipeId}`)
	await page
		.getByRole('button', { name: /find substitute for butter/i })
		.click()
	await expect(page.getByText('Coconut Oil', { exact: true })).toBeVisible()
	const coconutOilCard = page
		.locator('li')
		.filter({ hasText: 'Coconut Oil' })
		.getByTestId('product-graph-pair-evidence')
	await expect(
		coconutOilCard.getByText(
			'No trusted FooDB IDs are resolved for this exact pair, so no compound comparison was made.',
		),
	).toBeVisible()
	await expect(
		coconutOilCard.getByText(
			'17 shared listed compounds matched by exact source compound ID.',
		),
	).toHaveCount(0)
	await expect(coconutOilCard.getByText(/food-id:973/)).toHaveCount(0)
	expect(calls).toMatchObject({
		suggestion: 1,
		identity: 1,
		composition: [],
		feedback: 0,
	})
	await coconutOilCard.scrollIntoViewIfNeeded()
	await page.screenshot({
		path: 'test-results/e2e/smart-substitute-banana-bread-unresolved-mobile.png',
		fullPage: false,
	})
})

test('local real-controller replay resolves coconut and refuses unrecognized vegetable oil', async ({
	page,
}) => {
	const graphEnvelopeDirectory = process.env.FOOD_GRAPH_REPLAY_ENVELOPES
	test.skip(
		!graphEnvelopeDirectory,
		'requires envelopes from the real monolith controller test',
	)
	const calls = await setupReplay(page, 'resolved', {
		graphEnvelopeDirectory,
		candidates: ['Coconut Oil', 'Vegetable Oil'],
	})
	await page.goto(`/recipes/${recipeId}`)
	await page
		.getByRole('button', { name: /find substitute for butter/i })
		.click()
	await expect(page.getByText('Coconut Oil', { exact: true })).toBeVisible()
	await expect(page.getByText('Vegetable Oil', { exact: true })).toBeVisible()
	const coconutCard = page.locator('li').filter({ hasText: 'Coconut Oil' })
	const vegetableCard = page.locator('li').filter({ hasText: 'Vegetable Oil' })
	await expect(
		coconutCard.getByText(
			'17 shared listed compounds matched by exact source compound ID.',
		),
	).toBeVisible()
	await expect(
		vegetableCard.getByText(
			'No trusted FooDB IDs are resolved for this exact pair, so no compound comparison was made.',
		),
	).toBeVisible()
	await expect(
		vegetableCard.getByText(
			/shared listed compounds matched by exact source compound ID/,
		),
	).toHaveCount(0)
	expect(calls).toMatchObject({ suggestion: 1, identity: 1, feedback: 0 })
	expect(calls.composition.sort()).toEqual(['667', '973'])
	await coconutCard
		.getByTestId('product-graph-pair-evidence')
		.scrollIntoViewIfNeeded()
	await page.screenshot({
		path: 'test-results/e2e/real-controller-coconut-mobile.png',
		fullPage: false,
	})
	await vegetableCard
		.getByTestId('product-graph-pair-evidence')
		.scrollIntoViewIfNeeded()
	await page.screenshot({
		path: 'test-results/e2e/real-controller-vegetable-mobile.png',
		fullPage: false,
	})
})
