import { expect, test, type Locator, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const graphEvidenceEnabled =
	process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED === 'true'
const graphExplorerEnabled =
	process.env.NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED === 'true'
const baseUrl = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'

async function captureLocalReplay(page: Page, target: Locator, name: string) {
	const directory = process.env.MEMBER_REPLAY_SCREENSHOT_DIR
	if (!directory) return
	await target.evaluate(element => {
		const rect = element.getBoundingClientRect()
		const box = document.createElement('div')
		box.id = 'member-local-replay-highlight'
		Object.assign(box.style, {
			position: 'absolute',
			left: rect.left + window.scrollX + 'px',
			top: rect.top + window.scrollY + 'px',
			width: rect.width + 'px',
			height: rect.height + 'px',
			border: '4px solid #e11d48',
			borderRadius: '12px',
			boxSizing: 'border-box',
			pointerEvents: 'none',
			zIndex: '2147483647',
		})
		document.body.appendChild(box)
	})
	try {
		await page.screenshot({
			path: join(directory, name + '-' + page.viewportSize()?.width + '.png'),
			fullPage: true,
		})
	} finally {
		await page.evaluate(() =>
			document.getElementById('member-local-replay-highlight')?.remove(),
		)
	}
}

async function prepareProductGraph(page: Page, recordedButter?: string) {
	const provenance = {
		manifestSha256:
			'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
		nodesSha256:
			'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
		edgesSha256:
			'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
		source: 'FooDB 1.0',
		releaseDate: '2020-04-07',
		license: 'CC BY-NC 4.0',
		scope: 'Top-255 profile scope; export-eligible edges only',
		interpretation:
			'Missing relations are unknown; presence is not quantity or substitution evidence.',
	}
	const foods = recordedButter
		? [{ foodId: '667', name: 'Butter' }]
		: [
				{ foodId: '2', name: 'Rice' },
				{ foodId: '3', name: 'Lentil' },
			]
	const compounds: Record<string, { id: string; name: string }[]> = {
		'2': [
			{ id: 'foodb:1.0:compound-id:42', name: 'Amylose' },
			{ id: 'foodb:1.0:compound-id:43', name: 'Water' },
		],
		'3': [
			{ id: 'foodb:1.0:compound-id:43', name: 'Water' },
			{ id: 'foodb:1.0:compound-id:44', name: 'Ferulic acid' },
		],
	}
	const detailRequests: string[] = []
	const blockedRequests: string[] = []
	const productRequests: string[] = []
	await page.routeWebSocket('**/*', socket => socket.close())
	const user = {
		userId: 'user-graph-e2e',
		username: 'graph-chef',
		email: 'graph@example.test',
		displayName: 'Graph Chef',
		firstName: 'Graph',
		lastName: 'Chef',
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
		const accessToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
			sub: user.userId,
			iat: Math.floor(Date.now() / 1000),
			exp: Math.floor(Date.now() / 1000) + 3600,
		})}.e2e-signature`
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
	await page.context().addCookies([
		{
			name: 'NEXT_LOCALE',
			value: 'vi',
			url: `${baseUrl}/`,
		},
		{
			name: 'refresh_token',
			value: 'graph-e2e-refresh-token',
			url: `${baseUrl}/`,
			httpOnly: true,
			sameSite: 'Strict',
		},
	])
	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== new URL(baseUrl).origin) {
			blockedRequests.push(url.origin + url.pathname)
			await route.abort('blockedbyclient')
			return
		}
		if (url.pathname === '/api/v1/auth/me') {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, statusCode: 200, data: user }),
			})
			return
		}
		if (
			url.pathname === '/api/v1/auth/settings/app' &&
			route.request().method() === 'GET'
		) {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, statusCode: 200, data: {} }),
			})
			return
		}
		if (url.pathname.startsWith('/api/')) {
			blockedRequests.push(url.pathname)
			await route.abort('blockedbyclient')
			return
		}
		await route.continue()
	})
	await page.route('**/api/v1/knowledge/product/foods**', async route => {
		const url = new URL(route.request().url())
		if (
			url.origin !== new URL(baseUrl).origin ||
			route.request().method() !== 'GET'
		) {
			blockedRequests.push(
				`${route.request().method()} ${url.origin}${url.pathname}`,
			)
			await route.abort('blockedbyclient')
			return
		}
		productRequests.push(`${route.request().method()} ${url.pathname}`)
		if (url.pathname === '/api/v1/knowledge/product/foods') {
			const query = (url.searchParams.get('q') ?? '').toLowerCase()
			const matches = foods.filter(food =>
				food.name.toLowerCase().includes(query),
			)
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					success: true,
					data: { provenance, foods: matches },
				}),
			})
			return
		}
		const foodId = url.pathname.match(/\/foods\/(\d+)\/compounds$/)?.[1]
		if (foodId === '667' && recordedButter) {
			detailRequests.push(foodId)
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: recordedButter,
			})
			return
		}
		if (!foodId || !compounds[foodId]) {
			await route.fulfill({ status: 404, body: 'Not found' })
			return
		}
		detailRequests.push(foodId)
		const food = foods.find(item => item.foodId === foodId)!
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				data: {
					status: 'AVAILABLE',
					provenance,
					food: {
						id: `foodb:1.0:food-id:${foodId}`,
						name: food.name,
						type: 'Food',
					},
					compounds: compounds[foodId].map(compound => ({
						...compound,
						predicate: 'has_compound',
						presence: 'PRESENT',
						contentRowSupport: 8,
						exportEligibleSupport: 8,
					})),
					filteredKnownRelationCount: 0,
				},
			}),
		})
	})
	return { provenance, detailRequests, blockedRequests, productRequests }
}

test('pinned one-food presence graph and Compare remain usable in Vietnamese', async ({
	page,
}, testInfo) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	const { provenance, detailRequests } = await prepareProductGraph(page)

	await page.goto('/explore/graph', { waitUntil: 'domcontentloaded' })
	await expect(page.getByRole('tab', { name: 'So sánh' })).toBeVisible()
	await page.getByRole('tab', { name: 'Đồ thị' }).click()
	await expect(page.getByText('BOTH')).toHaveCount(0)
	await page
		.getByRole('textbox', { name: 'Chọn một thực phẩm trong hồ sơ đã ghim' })
		.fill('rice')
	await page
		.getByRole('button', { name: /Rice.*Xem liên kết được ghi nhận/ })
		.click()
	const graph = page.getByRole('img', {
		name: 'Đồ thị tương tác gồm một Food và các liên kết Compound được ghi nhận',
	})
	await expect(graph).toBeVisible()
	await expect(
		page.getByRole('button', { name: 'Chọn nút nguồn Rice' }),
	).toBeVisible()
	await expect(
		page.getByRole('button', {
			name: 'Xem quan hệ được ghi nhận từ Rice đến Amylose',
		}),
	).toBeVisible()
	await page
		.getByRole('button', {
			name: 'Xem quan hệ được ghi nhận từ Rice đến Amylose',
		})
		.click()
	await expect(
		page.getByText('Mệnh đề được ghi trong nguồn: has_compound · PRESENT'),
	).toBeVisible()
	await expect(page.getByLabel('Chi tiết nút được chọn')).toContainText(
		'không cho biết lượng',
	)
	await expect(page.getByRole('button', { name: 'Phóng to' })).toBeVisible()
	await expect(
		page.getByRole('button', { name: 'Đặt lại góc nhìn đồ thị' }),
	).toBeVisible()
	await expect(page.getByText('Thực phẩm').first()).toBeVisible()
	await expect(page.getByText('Hợp chất').first()).toBeVisible()
	await expect(page.getByText(provenance.manifestSha256)).toBeHidden()
	await page.getByText('Nguồn của các hồ sơ này').click()
	await expect(page.getByText(provenance.manifestSha256)).toBeVisible()
	await page.getByText('Nguồn của các hồ sơ này').click()
	await expect(page.getByText(provenance.manifestSha256)).toBeHidden()
	await page.waitForTimeout(300)
	await page.screenshot({
		path: testInfo.outputPath('product-presence-graph-vi.png'),
		fullPage: true,
	})

	await page.getByRole('tab', { name: 'So sánh' }).click()
	await expect(page.getByRole('tabpanel', { name: 'So sánh' })).toBeVisible()
	if (testInfo.project.name === 'desktop-chromium') {
		await expect(page.getByText('BOTH')).toBeVisible()
	} else {
		await expect(page.getByText('BOTH')).toHaveCount(1)
	}
	await page
		.getByRole('textbox', { name: 'Tìm thực phẩm thứ nhất' })
		.fill('rice')
	await page.getByRole('button', { name: /Rice.*Chọn/ }).click()
	await page
		.getByRole('textbox', { name: 'Tìm thực phẩm thứ hai' })
		.fill('lentil')
	await page.getByRole('button', { name: /Lentil.*Chọn/ }).click()
	await page.getByRole('button', { name: /Xem các điểm chung/ }).click()
	await expect(
		page.getByRole('region', { name: 'Kết quả so sánh thực phẩm' }),
	).toContainText('Water')
	const compoundFilter = page.getByRole('searchbox', {
		name: 'Tìm hợp chất được liệt kê',
	})
	await compoundFilter.fill('water')
	await page.getByText('Xem 1 tên hợp chất trùng khớp').click()
	await expect(
		page.getByText('Đang hiển thị 1/1 tên khớp với “water”.'),
	).toBeVisible()
	await compoundFilter.fill('không-có')
	await expect(
		page
			.getByText(
				'Không có tên hợp chất nào trong danh sách khớp với “không-có”.',
			)
			.first(),
	).toBeVisible()
	await compoundFilter.fill('')
	await page.screenshot({
		path: testInfo.outputPath('product-presence-compare-vi.png'),
		fullPage: true,
	})
	expect(detailRequests).toEqual(expect.arrayContaining(['2', '3']))
	const hasHorizontalOverflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth,
	)
	expect(hasHorizontalOverflow).toBe(false)
})

test('graph search and ingredient inspection preserve evidence labels', async ({
	page,
}) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	const searchTerms: string[] = []
	const evidenceRequests: string[] = []
	let evidenceFault: 'none' | 'identity' | 'unit' | 'fingerprint' = 'none'
	const nodes = [
		{
			id: 'butter',
			name: 'Butter',
			category: 'fat',
			allergen_flags: ['milk'],
		},
		{
			id: 'coconut oil',
			name: 'Coconut Oil',
			category: 'oil',
			allergen_flags: [],
		},
	]
	const edges = [
		{
			source: 'butter',
			target: 'coconut oil',
			type: 'substitution',
			substitution_ratio: 0.75,
		},
	]

	await page.route('**/api/v1/knowledge/graph**', async route => {
		const url = new URL(route.request().url())
		const query = url.searchParams.get('q')
		if (query) searchTerms.push(query)
		if (query === 'temporary failure') {
			await route.fulfill({
				status: 503,
				contentType: 'application/json',
				body: JSON.stringify({ message: 'temporary failure' }),
			})
			return
		}
		const data = query
			? query === 'unlisted spice'
				? {
						nodes: [],
						edges: [],
						total_node_count: 3,
						has_more: true,
					}
				: {
						nodes: [
							{
								id: 'peanut',
								name: 'Peanut',
								category: 'legume',
								allergen_flags: ['peanut'],
							},
						],
						edges: [],
						total_node_count: 3,
						has_more: true,
					}
			: {
					nodes,
					edges,
					total_node_count: 3,
					has_more: true,
				}
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ success: true, statusCode: 200, data }),
		})
	})
	await page.route('**/api/v1/knowledge/ingredients/**', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				statusCode: 200,
				data: nodes[0],
			}),
		}),
	)
	await page.route('**/api/v1/compound/profile/**', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				statusCode: 200,
				data: { is_grounded: true, compounds: [{ name: 'Casein' }] },
			}),
		}),
	)
	await page.route('**/api/v1/compound/analyze-pair', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				data: {
					is_compound_grounded: true,
					overlap_percentage: 0.42,
					overlap_semantics: 'Jaccard of official presence profiles',
				},
			}),
		}),
	)
	await page.route('**/api/v1/graph/evidence**', async route => {
		const url = new URL(route.request().url())
		const sourceIngredientId = url.searchParams.get('sourceIngredientId') ?? ''
		const candidateIngredientId =
			url.searchParams.get('candidateIngredientId') ?? ''
		evidenceRequests.push(`${sourceIngredientId}:${candidateIngredientId}`)
		const resolvedSourceId =
			evidenceFault === 'identity' ? 'different-source' : sourceIngredientId
		const resolvedCandidateId =
			evidenceFault === 'identity'
				? 'different-candidate'
				: candidateIngredientId
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: 'a'.repeat(64),
					observedSha256:
						evidenceFault === 'fingerprint' ? 'b'.repeat(64) : 'a'.repeat(64),
				},
				evidence: {
					identityResolution: {
						status: 'RESOLVED',
						requestedSourceIngredientId: sourceIngredientId,
						sourceIngredientId: resolvedSourceId,
						requestedCandidateIngredientId: candidateIngredientId,
						candidateIngredientId: resolvedCandidateId,
					},
					trainPairEvidence: {
						seenInTrain: true,
						trainCount: 2,
						unit: evidenceFault === 'unit' ? 'PAIR_ROWS' : 'TRAIN_PAIRS',
					},
					calibration: { status: 'no_guarantee' },
					decision: {
						decision: 'ABSTAIN',
						reason: 'No approved decision rule.',
					},
				},
			}),
		})
	})

	await page.goto('/explore/graph')
	await expect(
		page.getByRole('heading', { name: 'Explore how ingredients connect.' }),
	).toBeVisible()
	await expect(
		page.getByTestId('graph-explorer-preview-boundary'),
	).toContainText('not the accepted hash-pinned study graph')
	await expect(page.getByText('Source: Knowledge API')).toBeVisible()

	await page.getByRole('button', { name: 'Explore Butter' }).press('Enter')
	await expect(page.getByLabel('Ingredient details')).toContainText('Butter')
	await expect(page.getByLabel('Ingredient details')).toContainText('milk')
	await expect(page.getByLabel('Ingredient details')).toContainText('Casein')

	await page
		.getByRole('textbox', { name: 'Search ingredients' })
		.fill('temporary failure')
	const searchError = page
		.getByRole('status')
		.filter({ hasText: 'Ingredient search could not be loaded.' })
	await expect(searchError).toBeVisible()

	await page
		.getByRole('textbox', { name: 'Search ingredients' })
		.fill('groundnut')
	await expect(page.getByText('1 search matches')).toBeVisible()
	await expect(
		page
			.getByRole('status')
			.filter({ hasText: 'Ingredient search could not be loaded.' }),
	).toHaveCount(0)
	await expect(
		page.getByRole('button', { name: 'Explore Peanut' }),
	).toBeVisible()
	expect(searchTerms).toContain('groundnut')
	await page
		.getByRole('textbox', { name: 'Search ingredients' })
		.fill('temporary failure')
	await expect(searchError).toBeVisible()
	await page.getByRole('textbox', { name: 'Search ingredients' }).fill('')
	await expect(searchError).toHaveCount(0)
	await page
		.getByRole('textbox', { name: 'Search ingredients' })
		.fill('unlisted spice')
	await expect(page.getByTestId('graph-search-empty')).toContainText(
		'not in the current graph',
	)
	await expect(
		page.getByRole('button', { name: 'Explore Unlisted Spice' }),
	).toHaveCount(0)
	await expect(
		page.getByRole('img', {
			name: 'Ingredient force-directed knowledge graph',
		}),
	).toBeVisible()
	expect(searchTerms).toContain('unlisted spice')

	await page.getByRole('textbox', { name: 'Search ingredients' }).fill('')
	const edge = page.getByRole('button', {
		name: 'View Butter to Coconut Oil relationship',
	})
	await expect(edge).toBeVisible()
	await edge.click()
	if (graphEvidenceEnabled) {
		const panel = page.getByTestId('graph-evidence-panel')
		await expect(panel).toContainText('Artifact manifest SHA-256')
		await expect(panel).toContainText('Decision: Abstain')
		expect(evidenceRequests).toEqual(['butter:coconut oil'])
		evidenceFault = 'identity'
		await page.getByRole('button', { name: 'Explore Butter' }).press('Enter')
		await edge.click()
		await expect(panel).toContainText(
			'Graph evidence is unavailable. No substitution decision was made.',
		)
		await expect(panel).not.toContainText('Artifact manifest SHA-256')
		evidenceFault = 'unit'
		await page.getByRole('button', { name: 'Explore Butter' }).press('Enter')
		await edge.click()
		await expect(panel).toContainText(
			'Graph evidence is unavailable. No substitution decision was made.',
		)
		await expect(panel).not.toContainText('Artifact manifest SHA-256')
		evidenceFault = 'fingerprint'
		await page.getByRole('button', { name: 'Explore Butter' }).press('Enter')
		await edge.click()
		await expect(panel).toContainText(
			'Graph evidence is unavailable. No substitution decision was made.',
		)
		await expect(panel).not.toContainText('Artifact manifest SHA-256')
		await expect(panel).not.toContainText('Decision:')
		expect(evidenceRequests).toEqual([
			'butter:coconut oil',
			'butter:coconut oil',
			'butter:coconut oil',
			'butter:coconut oil',
		])
	} else {
		await expect(page.getByTestId('graph-evidence-panel')).toHaveCount(0)
		expect(evidenceRequests).toEqual([])
	}
})

test('relationship map fits its viewport without horizontal clipping', async ({
	page,
}) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	await page.route('**/api/v1/knowledge/graph**', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				nodes: [
					{ id: 'butter', name: 'Butter', category: 'dairy' },
					{ id: 'olive oil', name: 'Olive Oil', category: 'oil' },
				],
				edges: [
					{ source: 'olive oil', target: 'butter', type: 'substitution' },
				],
			}),
		}),
	)

	await page.goto('/explore/graph')
	const graph = page.getByRole('img', {
		name: 'Ingredient force-directed knowledge graph',
	})
	await expect(graph).toBeVisible()
	const widths = await graph.evaluate(svg => ({
		graph: svg.getBoundingClientRect().width,
		viewport: svg.parentElement?.getBoundingClientRect().width ?? 0,
	}))
	expect(widths.graph).toBeLessThanOrEqual(widths.viewport + 1)
	const controls = page.locator('[aria-label="Relationship map controls"]')
	await expect(controls).toHaveCount(1)
	const controlsBox = await controls.boundingBox()
	const canvasBox = await graph.locator('..').boundingBox()
	expect(controlsBox).not.toBeNull()
	expect(canvasBox).not.toBeNull()
	expect(controlsBox!.y + controlsBox!.height).toBeLessThanOrEqual(
		canvasBox!.y + 1,
	)
})

test('graph explorer stays disabled without its explicit feature flag', async ({
	page,
}) => {
	test.skip(graphExplorerEnabled, 'Requires the Explorer build flag to be off.')
	const graphRequests: string[] = []
	await page.route('**/api/v1/knowledge/graph**', async route => {
		graphRequests.push(route.request().url())
		await route.abort()
	})

	await page.goto('/explore/graph')
	await expect(page.getByTestId('graph-explorer-disabled')).toContainText(
		'Graph Explorer is disabled',
	)
	await expect(page.getByTestId('graph-content')).toHaveCount(0)
	expect(graphRequests).toEqual([])
})

test('graph explorer refuses malformed identities and response shapes', async ({
	page,
}) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	let graphResponse: Record<string, unknown> = {
		nodes: [{ id: '', name: 'Butter' }],
		edges: [],
	}
	await page.route('**/api/v1/knowledge/graph**', async route =>
		route.fulfill({
			contentType: 'application/json',
			body: JSON.stringify(graphResponse),
		}),
	)

	await page.goto('/explore/graph')
	await expect(page.getByRole('main').getByRole('alert')).toContainText(
		'ingredient graph could not be loaded',
	)
	await expect(
		page.getByRole('img', {
			name: 'Ingredient force-directed knowledge graph',
		}),
	).toHaveCount(0)

	graphResponse = {
		nodes: [
			{ id: 'butter', name: 'Butter' },
			{ id: 'butter', name: 'Clarified Butter' },
		],
		edges: [],
	}
	await page.reload()
	await expect(page.getByRole('main').getByRole('alert')).toContainText(
		'ingredient graph could not be loaded',
	)
	await expect(
		page.getByRole('img', {
			name: 'Ingredient force-directed knowledge graph',
		}),
	).toHaveCount(0)

	graphResponse = { nodes: [] }
	await page.reload()
	await expect(page.getByRole('main').getByRole('alert')).toContainText(
		'ingredient graph could not be loaded',
	)
	await expect(
		page.getByRole('img', {
			name: 'Ingredient force-directed knowledge graph',
		}),
	).toHaveCount(0)

	graphResponse = {
		nodes: [
			{ id: 'butter', name: 'Butter' },
			{ id: 'coconut-oil', name: 'Coconut Oil' },
		],
		edges: [{ source: 'butter', target: 'coconut-oil', type: 'similar_to' }],
	}
	await page.reload()
	await expect(page.getByRole('main').getByRole('alert')).toContainText(
		'ingredient graph could not be loaded',
	)
	await expect(
		page.getByRole('img', {
			name: 'Ingredient force-directed knowledge graph',
		}),
	).toHaveCount(0)
})

test('compound detail can retry after an empty provider response', async ({
	page,
}) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	let compoundRequests = 0
	await page.route('**/api/v1/knowledge/graph**', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				nodes: [
					{ id: 'butter', name: 'Butter' },
					{ id: 'coconut oil', name: 'Coconut Oil' },
				],
				edges: [
					{ source: 'butter', target: 'coconut oil', type: 'substitution' },
				],
			}),
		}),
	)
	await page.route('**/api/v1/graph/evidence**', route =>
		route.fulfill({
			status: 503,
			contentType: 'application/json',
			body: JSON.stringify({
				contractVersion: 'graph-evidence.v1',
				status: 'UNAVAILABLE',
				unavailableReason: 'FEATURE_DISABLED',
			}),
		}),
	)
	await page.route('**/api/v1/compound/analyze-pair', async route => {
		compoundRequests += 1
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				data:
					compoundRequests === 1
						? {}
						: {
								is_compound_grounded: true,
								overlap_percentage: 0.42,
								overlap_semantics: 'Jaccard of official presence profiles',
							},
			}),
		})
	})

	await page.goto('/explore/graph')
	const edge = page.getByRole('button', {
		name: 'View Butter to Coconut Oil relationship',
	})
	await expect(edge).toBeVisible()
	await edge.click()
	await expect(page.getByLabel('Relationship details')).toContainText(
		'FooDB comparison unavailable',
	)
	await expect.poll(() => compoundRequests).toBe(1)

	await edge.click()
	await expect(page.getByLabel('Relationship details')).toContainText(
		'42% Jaccard overlap of documented compound presence',
	)
	await expect.poll(() => compoundRequests).toBe(2)
})

test('the latest selected edge owns evidence when requests finish out of order', async ({
	page,
}) => {
	test.skip(!graphEvidenceEnabled, 'Requires the explicit evidence build flag.')
	let releaseFirstResponse: (() => void) | undefined
	let markFirstRequestStarted: (() => void) | undefined
	const firstRequestStarted = new Promise<void>(resolve => {
		markFirstRequestStarted = resolve
	})
	await page.route('**/api/v1/knowledge/graph**', route =>
		route.fulfill({
			contentType: 'application/json',
			body: JSON.stringify({
				nodes: [
					{ id: 'butter', name: 'Butter' },
					{ id: 'coconut oil', name: 'Coconut Oil' },
					{ id: 'olive oil', name: 'Olive Oil' },
				],
				edges: [
					{
						source: 'butter',
						target: 'coconut oil',
						type: 'substitution',
						compound_overlap: 0,
					},
					{
						source: 'butter',
						target: 'olive oil',
						type: 'substitution',
						compound_overlap: 0,
					},
				],
			}),
		}),
	)
	await page.route('**/api/v1/graph/evidence**', async route => {
		const url = new URL(route.request().url())
		const sourceId = url.searchParams.get('sourceIngredientId') ?? ''
		const candidateId = url.searchParams.get('candidateIngredientId') ?? ''
		const trainCount = candidateId === 'coconut oil' ? 2 : 4
		if (candidateId === 'coconut oil') {
			markFirstRequestStarted?.()
			await new Promise<void>(resolve => {
				releaseFirstResponse = resolve
			})
		}
		await route.fulfill({
			contentType: 'application/json',
			body: JSON.stringify({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: 'a'.repeat(64),
					observedSha256: 'a'.repeat(64),
				},
				evidence: {
					identityResolution: {
						status: 'RESOLVED',
						requestedSourceIngredientId: sourceId,
						sourceIngredientId: sourceId,
						requestedCandidateIngredientId: candidateId,
						candidateIngredientId: candidateId,
					},
					trainPairEvidence: {
						seenInTrain: trainCount > 0,
						trainCount,
						unit: 'TRAIN_PAIRS',
					},
					calibration: { status: 'no_guarantee' },
					decision: { decision: 'ABSTAIN' },
				},
			}),
		})
	})

	await page.goto('/explore/graph')
	await page
		.getByRole('button', { name: 'View Butter to Coconut Oil relationship' })
		.click()
	await firstRequestStarted
	await page
		.getByRole('button', { name: 'View Butter to Olive Oil relationship' })
		.click()
	const panel = page.getByTestId('graph-evidence-panel')
	await expect(panel).toContainText('Train pair support: 4')

	const firstResponse = page.waitForResponse(response => {
		const url = new URL(response.url())
		return url.searchParams.get('candidateIngredientId') === 'coconut oil'
	})
	if (!releaseFirstResponse)
		throw new Error('First evidence request did not wait.')
	releaseFirstResponse()
	await firstResponse
	await expect(panel).toContainText('Train pair support: 4')
	await expect(panel).not.toContainText('Train pair support: 2')
})

test('provider error details stay out of the rendered graph page', async ({
	page,
}) => {
	test.skip(
		!graphExplorerEnabled || !graphEvidenceEnabled,
		'Requires the explicit Explorer and evidence build flags.',
	)
	const secretSentinel = 'CHEFKIX_T11_SECRET_SENTINEL_20261023'
	const browserOutput: string[] = []
	page.on('console', message => browserOutput.push(message.text()))
	page.on('pageerror', error => browserOutput.push(error.message))

	await page.route('**/api/v1/knowledge/graph**', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				data: {
					nodes: [
						{
							id: 'butter',
							name: 'Butter',
							category: 'fat',
							allergen_flags: [],
						},
						{
							id: 'coconut oil',
							name: 'Coconut Oil',
							category: 'oil',
							allergen_flags: [],
						},
					],
					edges: [
						{ source: 'butter', target: 'coconut oil', type: 'substitution' },
					],
					total_node_count: 2,
					has_more: false,
				},
			}),
		}),
	)
	await page.route('**/api/v1/compound/analyze-pair', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ success: true, data: {} }),
		}),
	)
	await page.route('**/api/v1/graph/evidence**', route =>
		route.fulfill({
			status: 503,
			contentType: 'application/json',
			body: JSON.stringify({ message: secretSentinel, debug: secretSentinel }),
		}),
	)

	await page.goto('/explore/graph')
	await page
		.getByRole('button', { name: 'View Butter to Coconut Oil relationship' })
		.click()
	const panel = page.getByTestId('graph-evidence-panel')
	await expect(panel).toContainText('Graph evidence is unavailable.')
	await expect(page.locator('body')).not.toContainText(secretSentinel)
	await expect
		.poll(() => browserOutput.join('\n'))
		.not.toContain(secretSentinel)
})

test('edge selection keeps colon-containing ingredient IDs distinct', async ({
	page,
}, testInfo) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	const evidencePairs: string[] = []
	await page.route('**/api/v1/knowledge/graph**', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				data: {
					nodes: [
						{ id: 'a:b', name: 'A:B', category: 'ingredient' },
						{ id: 'c', name: 'C', category: 'ingredient' },
						{ id: 'a', name: 'A', category: 'ingredient' },
						{ id: 'b:c', name: 'B:C', category: 'ingredient' },
					],
					edges: [
						{ source: 'a:b', target: 'c', type: 'substitution' },
						{ source: 'a', target: 'b:c', type: 'substitution' },
					],
					total_node_count: 4,
					has_more: false,
				},
			}),
		}),
	)
	await page.route('**/api/v1/compound/analyze-pair', route =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ success: true, data: {} }),
		}),
	)
	await page.route('**/api/v1/graph/evidence**', async route => {
		const url = new URL(route.request().url())
		evidencePairs.push(
			JSON.stringify([
				url.searchParams.get('sourceIngredientId'),
				url.searchParams.get('candidateIngredientId'),
			]),
		)
		await route.fulfill({
			status: 503,
			contentType: 'application/json',
			body: JSON.stringify({
				contractVersion: 'graph-evidence.v1',
				status: 'UNAVAILABLE',
				unavailableReason: 'PROVIDER_ERROR',
			}),
		})
	})

	await page.goto('/explore/graph')
	await page.getByRole('button', { name: 'View A to B:C relationship' }).click()
	await expect(page.getByLabel('Relationship details')).toContainText('A → B:C')
	if (graphEvidenceEnabled) {
		await expect
			.poll(() => evidencePairs)
			.toContain(JSON.stringify(['a', 'b:c']))
		await expect(page.getByTestId('graph-evidence-panel')).toContainText(
			'Graph evidence is unavailable.',
		)
	}
	await page.getByRole('button', { name: 'Dismiss' }).click()
	if (testInfo.project.name === 'desktop-chromium') {
		await page.screenshot({
			path: testInfo.outputPath('graph-edge-colon-ids.png'),
			fullPage: true,
		})
	}
})

test('product graph walkthrough uses only local assets and pinned food responses', async ({
	page,
}) => {
	test.skip(!graphExplorerEnabled, 'Requires the explicit Explorer build flag.')
	const { provenance, blockedRequests, productRequests, detailRequests } =
		await prepareProductGraph(page)

	await page.goto('/explore/graph')
	await page
		.getByRole('textbox', { name: 'Chọn một thực phẩm trong hồ sơ đã ghim' })
		.fill('rice')
	await page
		.getByRole('button', { name: /Rice.*Xem liên kết được ghi nhận/ })
		.click()
	await expect(
		page.getByRole('img', {
			name: 'Đồ thị tương tác gồm một Food và các liên kết Compound được ghi nhận',
		}),
	).toBeVisible()
	await page.getByText('Nguồn của các hồ sơ này').click()
	await expect(page.getByText(provenance.manifestSha256)).toBeVisible()
	await captureLocalReplay(
		page,
		page.getByRole('img', {
			name: 'Đồ thị tương tác gồm một Food và các liên kết Compound được ghi nhận',
		}),
		'product-graph',
	)
	await page.waitForLoadState('networkidle')
	expect(detailRequests).toContain('2')
	expect(productRequests).toContain('GET /api/v1/knowledge/product/foods')
	expect(productRequests).toContain(
		'GET /api/v1/knowledge/product/foods/2/compounds',
	)
	expect(blockedRequests).toEqual([])
})

test('product graph renders a pinned local FooDB response replay', async ({
	page,
}) => {
	test.skip(
		!graphExplorerEnabled || !process.env.MEMBER_PRODUCT_REPLAY_DIR,
		'Requires the explicit local artifact replay directory and Explorer flag.',
	)
	const body = readFileSync(
		join(process.env.MEMBER_PRODUCT_REPLAY_DIR!, 'composition-667.json'),
		'utf8',
	)
	expect(createHash('sha256').update(body).digest('hex')).toBe(
		'6d1b53456320df6d715d11c2e02805d7ee180f19f17d35a993583381f5b073aa',
	)
	const payload = JSON.parse(body)
	expect(payload.data.food.id).toBe('foodb:1.0:food-id:667')
	const { provenance, blockedRequests, detailRequests } =
		await prepareProductGraph(page, body)
	expect(payload.data.provenance.manifestSha256).toBe(provenance.manifestSha256)
	await page.goto('/explore/graph')
	await page
		.getByRole('textbox', { name: 'Chọn một thực phẩm trong hồ sơ đã ghim' })
		.fill('butter')
	await page
		.getByRole('button', { name: /Butter.*Xem liên kết được ghi nhận/ })
		.click()
	await expect(
		page.getByRole('img', {
			name: 'Đồ thị tương tác gồm một Food và các liên kết Compound được ghi nhận',
		}),
	).toBeVisible()
	await expect(
		page.getByRole('button', { name: 'Chọn nút nguồn Butter' }),
	).toBeVisible()
	await page.getByText('Nguồn của các hồ sơ này').click()
	await expect(page.getByText(provenance.manifestSha256)).toBeVisible()
	await captureLocalReplay(
		page,
		page.getByRole('img', {
			name: 'Đồ thị tương tác gồm một Food và các liên kết Compound được ghi nhận',
		}),
		'foodb-replay',
	)
	expect(detailRequests).toContain('667')
	expect(blockedRequests).toEqual([])
})

test('local M-03 panel renders recorded FooDB and T395 responses', async ({
	page,
}) => {
	test.skip(
		!process.env.MEMBER_PRODUCT_REPLAY_DIR ||
			!process.env.MEMBER_T395_REPLAY_DIR ||
			process.env.NEXT_PUBLIC_M03_RESEARCH_PANEL_ENABLED !== 'true',
		'Requires explicit local artifact replays and the local research flag.',
	)
	const productDirectory = process.env.MEMBER_PRODUCT_REPLAY_DIR!
	const graphDirectory = process.env.MEMBER_T395_REPLAY_DIR!
	const readProduct = (id: string) =>
		readFileSync(join(productDirectory, `composition-${id}.json`), 'utf8')
	const butter = readProduct('667')
	const coconut = readProduct('973')
	expect(createHash('sha256').update(butter).digest('hex')).toBe(
		'6d1b53456320df6d715d11c2e02805d7ee180f19f17d35a993583381f5b073aa',
	)
	expect(createHash('sha256').update(coconut).digest('hex')).toBe(
		'9834d68c2da052371873e9d8636d2348fab915026123ca7b054b88b1e315c4a7',
	)
	const pair = readFileSync(join(graphDirectory, 't395-pair.json'), 'utf8')
	const snapshot = readFileSync(
		join(graphDirectory, 't395-snapshot.json'),
		'utf8',
	)
	expect(createHash('sha256').update(pair).digest('hex')).toBe(
		'f8d34ac3ae8fdc762f6c86da42af679390724ddaaa4bb4c2b55baaeb90270cab',
	)
	expect(createHash('sha256').update(snapshot).digest('hex')).toBe(
		'a34f2c86e9b61d11e295c2aa10b07319a03f100098cfc824d5bd8aefd99533ff',
	)
	const { blockedRequests } = await prepareProductGraph(page)
	await page
		.context()
		.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: `${baseUrl}/` }])
	const requests: string[] = []
	const shellReads = new Set([
		'/api/v1/notification/unread-count',
		'/api/v1/chat/conversations/my-conversations',
		'/api/v1/presence/friends',
		'/api/v1/challenges/today',
		'/api/v1/social/suggested',
		'/api/v1/cooking-sessions',
		'/api/v1/cooking-sessions/current',
	])
	await page.route('**/api/v1/**', async route => {
		const url = new URL(route.request().url())
		const method = route.request().method()
		const shellRequest =
			(method === 'GET' && shellReads.has(url.pathname)) ||
			(method === 'POST' && url.pathname === '/api/v1/presence/heartbeat')
		if (url.origin !== new URL(baseUrl).origin || !shellRequest) {
			await route.fallback()
			return
		}
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				success: true,
				statusCode: 200,
				data: url.pathname === '/api/v1/cooking-sessions/current' ? null : [],
			}),
		})
	})
	await page.route('**/api/v1/knowledge/product/foods/**', async route => {
		const url = new URL(route.request().url())
		const id = url.pathname.match(/\/foods\/(667|973)\/compounds$/)?.[1]
		if (
			url.origin !== new URL(baseUrl).origin ||
			route.request().method() !== 'GET' ||
			!id
		) {
			await route.abort('blockedbyclient')
			return
		}
		requests.push(id)
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: id === '667' ? butter : coconut,
		})
	})
	await page.route('**/api/v1/graph/evidence**', async route => {
		const url = new URL(route.request().url())
		const isPair =
			url.pathname === '/api/v1/graph/evidence' &&
			url.searchParams.get('sourceIngredientId') === '726' &&
			url.searchParams.get('candidateIngredientId') === '1351'
		const isSnapshot =
			url.pathname === '/api/v1/graph/evidence/snapshot' &&
			url.searchParams.get('centerIngredientId') === '1'
		if (
			url.origin !== new URL(baseUrl).origin ||
			route.request().method() !== 'GET' ||
			(!isPair && !isSnapshot)
		) {
			await route.abort('blockedbyclient')
			return
		}
		requests.push(isPair ? 'pair' : 'snapshot')
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: isPair ? pair : snapshot,
		})
	})
	await page.goto('/local-research/graph')
	await page
		.getByRole('button', { name: 'Load approved pair evidence' })
		.click()
	const panel = page.getByTestId('m03-available')
	await expect(panel).toBeVisible()
	await expect(panel).toContainText('106 TRAIN_PAIRS')
	await expect(panel).toContainText('17 shared listed compounds')
	await expect(panel).toContainText(
		'ade85c3312b8d72c851c525d34869e70d759aec144b0d1c2d6d2be6f114c1ef1',
	)
	await expect(panel).toContainText(
		'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
	)
	expect(
		await panel.evaluate(
			element => element.scrollWidth <= element.clientWidth + 1,
		),
	).toBe(true)
	if (process.env.MEMBER_REPLAY_SCREENSHOT_DIR) {
		await page.addStyleTag({
			content:
				'[data-testid="m03-available"] { outline: 4px solid #e11d48 !important; outline-offset: 5px !important; }',
		})
		if ((page.viewportSize()?.width ?? 0) < 600) {
			await panel.evaluate(element =>
				element.scrollIntoView({ block: 'center' }),
			)
			await page.waitForTimeout(250)
		}
		await page.screenshot({
			path: join(
				process.env.MEMBER_REPLAY_SCREENSHOT_DIR,
				`m03-${page.viewportSize()?.width}.png`,
			),
			fullPage: true,
		})
	}
	expect(requests.sort()).toEqual(['667', '973', 'pair', 'snapshot'])
	await page.getByRole('button', { name: /Show refused case/ }).click()
	await expect(page.getByTestId('m03-refused')).toBeVisible()
	expect(requests).toHaveLength(4)
	expect(blockedRequests).toEqual([])
})
