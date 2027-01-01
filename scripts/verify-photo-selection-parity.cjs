// Requires the local demo stack, the two garlic photos and an unused demo account.
// Set CHEFKIX_PHOTO_DIR to evidence/m02-supplement-20261215/images.
const {
	signedIn,
	chromium,
	expect,
	assert,
	base,
	out,
	messages,
	receipt,
} = require('./verify-evidence-rules-vi.cjs')
const fs = require('node:fs'),
	path = require('node:path'),
	{ createHash } = require('node:crypto')
const t = require('./cook-now-allergen-cases.json').find(x => x.no === '16')
const flags = ['eggs', 'milk', 'sesame', 'soybeans']
const prefs = '/api/v1/auth/settings/cooking',
	create = '/api/v1/cooking-sessions',
	current = create + '/current'
const policy = '/ingredient-policy/evaluate',
	graph = '/api/photo-intelligence/photo-substitutions'
const log = {
	flags,
	recipe: t.recipe,
	step: t.step,
	photos: [],
	checks: [],
	closed: false,
	restored: false,
}
const dir = process.env.CHEFKIX_PHOTO_DIR
const shot = (x, name) => x.screenshot({ path: path.join(out, name + '.png') })
async function main() {
	assert.equal(base, 'http://localhost:3300')
	assert.ok(dir, 'Set CHEFKIX_PHOTO_DIR')
	fs.mkdirSync(out, { recursive: true })
	const browser = await chromium.launch({ channel: 'msedge', headless: true })
	try {
		const { page, request } = await signedIn(browser, 'chef_minh')
		assert.ok(!(await request(current)))
		const before = await request(prefs)
		assert.deepEqual(before.allergies, [])
		assert.deepEqual(before.dietaryRestrictions, [])
		let created,
			graphCount = 0
		page.on('request', r => {
			if (new URL(r.url()).pathname.endsWith(graph)) graphCount++
		})
		const matchPolicy = (r, term) =>
			new URL(r.url()).pathname.endsWith(policy) &&
			r.request().method() === 'POST' &&
			r.request().postData().toLowerCase().includes(term.toLowerCase())
		async function scan(file) {
			await page.goto(base + '/scan', { waitUntil: 'domcontentloaded' })
			await page
				.getByRole('checkbox', { name: 'Quét một nguyên liệu', exact: true })
				.check()
			const count = graphCount
			const response = page.waitForResponse(
				r => new URL(r.url()).pathname.endsWith('/api/ingredient-detection'),
				{ timeout: 120000 },
			)
			const jpg = path.join(dir, file)
			await page.getByTestId('ingredient-scanner-file-input').setInputFiles(jpg)
			const res = await response
			assert.equal(res.status(), 200)
			const { data, meta } = await res.json()
			const detail = {
				file,
				sha256: createHash('sha256').update(fs.readFileSync(jpg)).digest('hex'),
				meta,
				detections: data.detections,
			}
			log.photos.push(detail)
			assert.equal(meta.source, 'real')
			const garlic = data.detections.find(
				x => x.name.toLowerCase() === 'garlic',
			)
			assert.ok(garlic, 'No garlic detection')
			assert.equal(garlic.method, 'yolo')
			assert.ok(garlic.boundingBox?.width > 0 && garlic.boundingBox.height > 0)
			fs.writeFileSync(
				path.join(out, 'detection-' + file + '.json'),
				JSON.stringify(detail, null, 2),
			)
			const choice = page
				.getByRole('checkbox', {
					name: /^Dùng (tỏi|garlic) để tìm công thức$/i,
				})
				.first()
			await expect(choice).toBeVisible()
			assert.equal(await choice.isChecked(), false)
			detail.graphBeforeConfirm = graphCount - count
			assert.equal(detail.graphBeforeConfirm, 0)
			await choice.scrollIntoViewIfNeeded()
			await shot(page, file + '-detect')
			await choice.check()
			const ready = page.waitForResponse(r =>
				new URL(r.url()).pathname.endsWith(graph),
			)
			await page
				.getByRole('button', {
					name: /Xem cách thay nếu thiếu hoặc không dùng được (tỏi|garlic)/i,
				})
				.last()
				.click()
			const gr = await ready
			assert.equal(gr.status(), 200)
			const row = (await gr.json()).data
			detail.contextSources = row.candidates.map(c => ({
				name: c.alternative,
				resolved: c.targetResolved,
				sources: (c.contextSources || []).map(x => x.url),
			}))
			detail.graph = [
				...(row.candidates || []),
				...(row.excludedCandidates || []),
			].map(x => x.alternative)
			const panel = page.getByTestId('scan-graph-results').first()
			await expect(
				panel.getByTestId('scan-recipe-context').locator('summary'),
			).toContainText('Bước 1', { timeout: 20000 })
			return panel
		}
		async function cook() {
			await page.goto(base + '/cook', { waitUntil: 'domcontentloaded' })
			await page
				.getByRole('button', { name: messages.allIngredients, exact: true })
				.click()
			const region = page.getByRole('region', {
				name: messages.allIngredients,
				exact: true,
			})
			await region
				.getByRole('button', {
					name: /Tìm nguyên liệu thay thế cho (tỏi|garlic)$/i,
				})
				.click()
			return page.getByTestId('recipe-grounded-preview').first()
		}
		async function check(mode, answer) {
			const item = { mode, answer }
			log.checks.push(item)
			const panel = mode === 'cook' ? await cook() : await scan(mode)
			const nodes = panel.getByTestId('swap-node')
			await expect(nodes.first()).toBeVisible({ timeout: 30000 })
			const node = name =>
				panel
					.locator('[data-testid=swap-node][data-candidate="' + name + '" i]')
					.first()
			await expect(node('garlic powder')).toHaveAttribute(
				'data-selection',
				'locked',
				{ timeout: 14000 },
			)
			item.nodes = await nodes.evaluateAll(ns =>
				ns.map(n => ({
					name: n.dataset.candidate,
					mode: n.dataset.selection,
					decision: n.dataset.decision,
				})),
			)
			await shot(panel, mode + '-nodes')
			const paste = node('garlic paste')
			await expect(paste).toHaveAttribute(
				'data-selection',
				'manual_confirmation',
				{ timeout: 5500 },
			)
			await paste.click()
			const entry = panel.getByTestId('excluded-ingredient').first()
			const manual = entry.getByTestId('manual-swap')
			await expect(manual).toBeDisabled()
			await entry.getByRole('checkbox').first().check()
			await expect(manual).toBeEnabled()
			if (mode === 'garlic-01.jpg') {
				const verified = page.waitForResponse(r =>
					matchPolicy(r, 'garlic paste'),
				)
				await manual.click()
				const assessment = (await (await verified).json()).data.results.find(
					x => x.candidate.toLowerCase() === 'garlic paste',
				).allergenAssessment
				assert.equal(assessment.selectionPolicy.mode, 'manual_confirmation')
				assert.equal(assessment.decision, 'unknown')
				const chosen = panel.getByText(/Đã chọn trong lần quét này/).first()
				await expect(chosen).toBeVisible()
				await expect(chosen).toContainText(/Chưa xác minh dị ứng/)
				await shot(chosen, 'scan-manual')
				await chosen.getByRole('button', { name: 'Bỏ chọn' }).click()
				await expect(chosen).not.toBeVisible()
				item.manualConfirmed = true
				if (!(await entry.isVisible())) await paste.click()
				await entry.getByRole('checkbox').first().check()
				await expect(manual).toBeEnabled()
			}
			await entry
				.locator('summary')
				.filter({ hasText: /Kiểm tra thành phần trên nhãn/ })
				.first()
				.click()
			await entry.locator('[data-field=allergyExtras]').fill(answer)
			await expect(manual).toBeDisabled()
			const wait = page.waitForResponse(r => matchPolicy(r, answer))
			await entry.getByTestId('allergen-recheck').click()
			const res = await wait
			assert.equal(res.status(), 200)
			const a = (await res.json()).data.results.find(
				x => x.candidate.toLowerCase() === 'garlic paste',
			).allergenAssessment
			item.result = {
				decision: a.decision,
				selection: a.selectionPolicy,
				matched: a.matchedAllergens,
				requested: a.requestedGroups,
				revision: a.graphRevision,
			}
			assert.deepEqual([...a.requestedGroups].sort(), flags)
			assert.equal(a.selectionPolicy.mode, 'locked')
			assert.equal(
				a.decision,
				answer.includes('Có thể') ? 'unknown' : 'blocked',
			)
			if (a.decision === 'blocked')
				assert.ok(a.matchedAllergens.includes('milk'))
			await expect(paste).toHaveAttribute('data-selection', 'locked')
			if (!(await entry.isVisible())) await paste.click()
			await expect(
				entry.getByRole('button', { name: 'Không thể chọn', exact: true }),
			).toBeDisabled()
			await expect(manual).toHaveCount(0)
			await shot(entry, mode + '-' + a.decision)
		}
		try {
			await request(prefs, { allergies: flags }, 'PUT')
			assert.deepEqual(
				[...(await request('/api/v1/auth/me')).allergenFlags].sort(),
				flags,
			)
			created = await request(create, { recipeId: t.rid }, 'POST')
			const direct = 'Thành phần: whey 10%, nước',
				risk = 'Có thể chứa sữa'
			for (const [photo, label] of [
				['garlic-01.jpg', direct],
				['garlic-02.jpg', risk],
			]) {
				await check(photo, label)
				await check('cook', label)
				for (const node of log.checks.at(-2).nodes) {
					const matching = log.checks
						.at(-1)
						.nodes.find(n => n.name.toLowerCase() === node.name.toLowerCase())
					assert.deepEqual(matching, node)
				}
				assert.deepEqual(log.checks.at(-1).result, log.checks.at(-2).result)
			}
			assert.deepEqual(receipt.pageErrors, [])
			log.ok = true
		} catch (err) {
			await shot(page, 'error').catch(() => {})
			throw err
		} finally {
			try {
				if (created) {
					const c = await request(current)
					assert.ok(
						c?.sessionId === created.sessionId &&
							!c.completedSteps.length &&
							c.currentStep === 1,
					)
					await request(
						create + '/' + created.sessionId + '/abandon',
						undefined,
						'POST',
					)
					log.closed = true
				}
			} finally {
				const after = await request(prefs)
				if (
					JSON.stringify([...after.allergies].sort()) === JSON.stringify(flags)
				)
					await request(prefs, { allergies: before.allergies }, 'PUT')
				assert.deepEqual(await request(prefs), before)
				log.restored = true
			}
		}
	} finally {
		await browser.close()
		fs.writeFileSync(
			path.join(out, 'parity.json'),
			JSON.stringify(log, null, 2),
		)
	}
}
main().catch(e => {
	console.error(String(e).slice(0, 660))
	process.exitCode = 1
})
