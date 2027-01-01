const {
	signedIn,
	chromium,
	expect,
	assert,
	base,
	out,
	messages,
} = require('./verify-evidence-rules-vi.cjs')
const fs = require('fs'),
	path = require('path')
fs.mkdirSync(out, { recursive: true })
const log = { tests: [], restored: false, closed: false }
const prefs = '/api/v1/auth/settings/cooking',
	current = '/api/v1/cooking-sessions/current',
	create = '/api/v1/cooking-sessions'
const flags = ['cereals_gluten']
const rid = require('./cook-now-allergen-cases.json')[1].rid
;(async () => {
	assert.ok(
		['localhost', '127.0.0.1'].includes(new URL(base).hostname),
		'Use a local demo stack',
	)
	const browser = await chromium.launch({ channel: 'msedge', headless: true })
	try {
		const { page, request } = await signedIn(browser, 'chef_minh')
		assert.ok(!(await request(current)))
		const before = await request(prefs)
		assert.deepEqual(before.allergies, [])
		assert.deepEqual(before.dietaryRestrictions, [])
		let created
		try {
			await request(prefs, { allergies: flags }, 'PUT')
			assert.deepEqual((await request('/api/v1/auth/me')).allergenFlags, flags)
			async function test(mode, answer) {
				let panel
				try {
					if (mode === 'scan') {
						await page.goto(base + '/scan', { waitUntil: 'domcontentloaded' })
						const input = page.locator('#manual-ingredient')
						await input.fill('soy sauce')
						await input.press('Enter')
						await page
							.getByRole('button', {
								name: /Xem cách thay nếu thiếu hoặc không dùng được/i,
							})
							.last()
							.click()
						panel = page.getByTestId('scan-graph-results')
					} else {
						await page.goto(base + '/cook', { waitUntil: 'domcontentloaded' })
						await page
							.getByRole('button', {
								name: messages.allIngredients,
								exact: true,
							})
							.click()
						const region = page.getByRole('region', {
							name: messages.allIngredients,
							exact: true,
						})
						const combo = region.getByRole('combobox', {
							name: /Chọn bước cho (nước tương|soy sauce)/i,
						})
						if (await combo.count()) await combo.selectOption('5')
						await region
							.getByRole('button', {
								name: /Tìm nguyên liệu thay thế cho (nước tương|soy sauce)/i,
							})
							.click()
						panel = page.getByTestId('recipe-grounded-preview').first()
					}
					const node = panel
						.getByTestId('swap-node')
						.filter({ hasText: /tamari/i })
						.first()
					await node.click({ timeout: 15000 })
					const entry = panel.getByTestId('excluded-ingredient').first()
					const summary = entry
						.locator('summary')
						.filter({ hasText: /Kiểm tra thành phần trên nhãn/ })
						.first()
					await summary.click({ timeout: 5000 })
					await entry.locator('[data-field=allergyExtras]').fill(answer)
					const wait = page.waitForResponse(
						r =>
							r.url().endsWith('/ingredient-policy/evaluate') &&
							r.request().method() === 'POST' &&
							r.request().postData().includes(answer),
					)
					await entry.getByTestId('allergen-recheck').click()
					const policy = (await (await wait).json()).data.results.find(
						x => x.candidate.toLowerCase() === 'tamari',
					).allergenAssessment
					const t = {
						mode,
						answer,
						decision: policy.decision,
						reason: policy.reasonCode,
						requested: policy.requestedGroups,
						modeSelect: policy.selectionPolicy?.mode,
					}
					log.tests.push(t)
					await page.waitForTimeout(650)
					if (!(await entry.isVisible())) await node.click()
					const btn = entry.getByTestId('manual-swap')
					t.button = await btn.count()
					assert.strictEqual(t.button, 0)
					assert.strictEqual(t.modeSelect, 'locked')
					assert.strictEqual(
						t.decision,
						answer.includes('Có thể chứa') ? 'unknown' : 'blocked',
					)
					await expect(entry.getByText(/Không thể chọn/).last()).toBeVisible()
					await entry.screenshot({
						path: path.join(out, mode + '-' + t.decision + '.png'),
					})
					if (mode === 'scan' && answer.includes('10%')) {
						const other = panel
							.getByTestId('swap-node')
							.filter({ hasText: /coconut aminos/i })
							.first()
						await other.click()
						const own = entry.getByTestId('manual-swap')
						await expect(own).toBeDisabled()
						await entry.getByRole('checkbox').first().check()
						await expect(own).toBeEnabled()
						const waiting = page.waitForResponse(
							r =>
								r.url().endsWith('/ingredient-policy/evaluate') &&
								r.request().method() === 'POST' &&
								r.request().postData().toLowerCase().includes('coconut aminos'),
						)
						await own.click()
						const check = (await (await waiting).json()).data.results.find(
							x => x.candidate.toLowerCase() === 'coconut aminos',
						).allergenAssessment
						assert.equal(check.selectionPolicy.mode, 'manual_confirmation')
						await expect(
							page.getByText(/Đã chọn trong lần quét này/).first(),
						).toBeVisible({ timeout: 8000 })
						log.scanControl = {
							candidate: 'Coconut aminos',
							mode: check.selectionPolicy.mode,
							confirmed: true,
						}
						await page.screenshot({
							path: path.join(out, 'scan-confirmed.png'),
						})
					}
				} catch (e) {
					log.tests.push({ mode, error: String(e).slice(0, 230) })
					await page.screenshot({ path: path.join(out, mode + '-error.png') })
				}
			}
			await test('scan', 'bột mì')
			await test('scan', 'Có thể chứa bột mì')
			await test('scan', 'Thành phần: bột mì 10%, nước')
			created = await request(create, { recipeId: rid }, 'POST')
			await test('cook', 'Có thể chứa bột mì')
			await test('cook', 'Thành phần: bột mì 10%, nước')
		} finally {
			try {
				if (created) {
					const c = await request(current)
					if (
						c?.sessionId === created.sessionId &&
						!c.completedSteps.length &&
						c.currentStep === 1
					) {
						await request(
							create + '/' + created.sessionId + '/abandon',
							undefined,
							'POST',
						)
						log.closed = true
					}
				}
			} finally {
				const after = await request(prefs)
				if (
					['wheat', 'cereals_gluten'].includes(after.allergies[0]) &&
					after.allergies.length === 1
				)
					await request(prefs, { allergies: before.allergies }, 'PUT')
				assert.deepEqual((await request(prefs)).allergies, before.allergies)
				log.restored = true
			}
		}
		assert.equal(log.tests.length, 5)
		assert.ok(
			log.tests.every(
				t => !t.error && t.button === 0 && t.modeSelect === 'locked',
			),
		)
		assert.ok(log.closed && log.restored && log.scanControl?.confirmed)
	} finally {
		await browser.close()
		fs.writeFileSync(path.join(out, 'web.json'), JSON.stringify(log))
		console.log(JSON.stringify(log))
	}
})().catch(e => {
	console.log(String(e).slice(0, 150))
	process.exitCode = 1
})
