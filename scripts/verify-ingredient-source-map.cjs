const { chromium } = require('@playwright/test')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')

async function main() {
	const out = path.resolve(__dirname, '../../output/source-completion-20261231')
	const edge = path.join(
		process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
		'Microsoft/Edge/Application/msedge.exe',
	)
	const browser = await chromium.launch({
		headless: true,
		...(fs.existsSync(edge) ? { channel: 'msedge' } : {}),
	})
	try {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 900 },
		})
		const errors = []
		page.on('pageerror', error => errors.push(error.message))
		await page.goto(pathToFileURL(path.join(out, 'source-map-79.html')).href)
		assert.equal(await page.locator('details.ingredient').count(), 79)
		await page.screenshot({ path: path.join(out, 'source-map-desktop.png') })
		await page.locator('#search').fill('flax eggs')
		assert.equal(await page.locator('details.ingredient').count(), 1)
		await page.locator('details.ingredient > summary').click()
		await page
			.getByRole('button', { name: /Flax egg — 7 g ground flaxseed/ })
			.click()
		assert.ok(
			await page
				.getByText(
					'Tổng khối lượng đầu vào: 52 g. Gram thành phẩm: chưa gán.',
					{ exact: true },
				)
				.isVisible(),
		)
		await page.locator('#search').fill('')
		await page.locator('#nine').click()
		assert.equal(await page.locator('details.ingredient').count(), 9)
		await page.locator('#search').fill('thai basil')
		await page.locator('details.ingredient > summary').click()
		assert.ok(
			await page.getByRole('button', { name: /Thai FCD N37/ }).isVisible(),
		)
		await page.locator('#all').click()
		await page.locator('#search').fill('garlic powder')
		await page.locator('details.ingredient > summary').click()
		await page
			.locator('.detail.native details')
			.first()
			.locator('summary')
			.click()
		assert.ok(
			(await page
				.locator('.detail.native table')
				.first()
				.locator('tr')
				.count()) > 8,
		)
		await page.setViewportSize({ width: 390, height: 844 })
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		)
		await page.screenshot({ path: path.join(out, 'source-map-mobile.png') })
		assert.deepEqual(errors, [])
		const result = {
			desktop: '1280x900',
			mobile: '390x844',
			ingredientRows: 79,
			completionRows: 9,
			quantifiedFlaxInputGrams: 52,
			fullNativeNutrients: 'verified',
			mobileHorizontalOverflow: false,
			pageErrors: errors,
		}
		fs.writeFileSync(
			path.join(out, 'browser-verification.json'),
			JSON.stringify(result, null, 2) + '\n',
		)
		process.stdout.write(JSON.stringify(result) + '\n')
	} finally {
		await browser.close()
	}
}
main().catch(error => {
	process.stderr.write(String(error.stack ?? error) + '\n')
	process.exitCode = 1
})
