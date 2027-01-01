const {
	signedIn,
	chromium,
	expect,
	assert,
	base,
	receipt,
	out,
} = require('./verify-evidence-rules-vi.cjs')
const fs = require('node:fs'),
	path = require('node:path')
fs.mkdirSync(out, { recursive: true })
;(async () => {
	const browser = await chromium.launch({ channel: 'msedge', headless: true })
	const results = []
	try {
		const { page, request } = await signedIn(browser, 'testuser')
		const flags = (await request('/api/v1/auth/me')).allergenFlags
		assert.ok(flags.includes('milk'))
		await page.setViewportSize({ width: 390, height: 844 })
		for (const name of ['butter', 'soy sauce']) {
			await page.goto(base + '/scan', { waitUntil: 'domcontentloaded' })
			const input = page.locator('#manual-ingredient')
			await input.fill(name)
			await input.press('Enter')
			const res = page.waitForResponse(
				r =>
					new URL(r.url()).pathname ===
					'/api/photo-intelligence/photo-substitutions',
			)
			await page
				.getByRole('button', {
					name: /Xem cách thay nếu thiếu hoặc không dùng được/i,
				})
				.last()
				.click()
			const response = await res
			assert.equal(response.status(), 200)
			const panel = page.getByTestId('scan-graph-results')
			await expect(panel.getByTestId('swap-map')).toBeVisible({
				timeout: 30000,
			})
			const nodes = panel.getByTestId('swap-node')
			const row = {
				name,
				nodes: await nodes.evaluateAll(ns => ns.map(x => ({ ...x.dataset }))),
			}
			results.push(row)
			await panel
				.getByTestId('swap-map')
				.screenshot({ path: path.join(out, name + '-map.png') })
			if (name === 'butter') {
				const ghee = nodes.filter({ hasText: /ghee/i })
				await expect(ghee).toHaveAttribute('data-decision', 'blocked')
				await ghee.click()
				await expect(panel.getByTestId('allergen-profile-match')).toContainText(
					'Sữa',
				)
				await expect(
					panel.getByRole('button', { name: 'Không thể chọn', exact: true }),
				).toBeDisabled()
				await panel
					.getByTestId('swap-selection')
					.screenshot({ path: path.join(out, 'ghee.png') })
				row.blocked = true
				const oil = nodes.filter({ hasText: /dầu dừa|coconut oil/i })
				if (await oil.count()) {
					await oil.click()
					await panel.getByRole('button', { name: /đồ thị hợp chất/i }).click()
					const dialog = page.getByRole('dialog').last()
					await expect(dialog).toContainText(/chưa có dữ liệu|[0-9]+–[0-9]+/i, {
						timeout: 25000,
					})
					row.compound = (await dialog.innerText()).slice(0, 285)
					await dialog.screenshot({ path: path.join(out, 'compounds.png') })
					await page.keyboard.press('Escape')
				}
			} else {
				const yellow = panel
					.locator('[data-testid=swap-node][data-decision=unknown]')
					.first()
				if (await yellow.count()) {
					await yellow.click()
					await expect(panel.getByTestId('manual-swap')).toBeDisabled()
					await panel
						.getByTestId('excluded-ingredient')
						.getByRole('checkbox')
						.first()
						.check()
					await panel.getByTestId('manual-swap').click()
					await expect(
						panel.getByText(/Đã chọn trong lần quét này/),
					).toBeVisible()
					row.manual = true
				}
			}
		}
		assert.deepEqual(receipt.pageErrors, [])
		console.log('Scan OK')
	} catch (e) {
		console.error(String(e).slice(0, 390))
		process.exitCode = 1
	} finally {
		fs.writeFileSync(
			path.join(out, 'checks.json'),
			JSON.stringify({ results, receipt }, null, 2),
		)
		await browser.close()
	}
})()
