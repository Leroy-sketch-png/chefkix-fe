// Exercise one actual uploaded ingredient photo after the allergen UI rollout.
const { chromium, expect } = require('@playwright/test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const out = path.join(
	root,
	'output',
	process.env.CHEFKIX_AUDIT_RUN || 'evidence-rules-v3',
)
fs.mkdirSync(out, { recursive: true })
const result = {
	scope:
		'Actual garlic image, explicit name confirmation, real graph and shared backend assessment',
	pageErrors: [],
}
async function main() {
	const browser = await chromium.launch({ channel: 'msedge', headless: true })
	try {
		const context = await browser.newContext({
			serviceWorkers: 'allow',
			viewport: { width: 1440, height: 1000 },
		})
		await context.addCookies([
			{ name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3300' },
		])
		const page = await context.newPage()
		page.setDefaultTimeout(25000)
		const quiet = page.getByRole('button', { name: 'Stay quiet', exact: true })
		await page.addLocatorHandler(quiet, () => quiet.click())
		page.on('pageerror', error => result.pageErrors.push(error.message))
		await page.goto('http://localhost:3300/auth/sign-in', {
			waitUntil: 'domcontentloaded',
		})
		await page.getByTestId('signin-username').fill('chef_minh')
		await page
			.getByTestId('signin-password')
			.fill(process.env.CHEFKIX_DEMO_PASSWORD)
		await page.getByTestId('signin-submit').click()
		await page.waitForURL(url => !url.pathname.includes('sign-in'), {
			timeout: 45000,
		})
		await page.goto('http://localhost:3300/scan', {
			waitUntil: 'domcontentloaded',
		})
		let graphRequests = 0
		page.on('request', r => {
			if (
				new URL(r.url()).pathname ===
				'/api/photo-intelligence/photo-substitutions'
			)
				graphRequests++
		})
		await page.getByRole('checkbox', { name: 'Scan one ingredient' }).check()
		const detected = page.waitForResponse(
			r => new URL(r.url()).pathname === '/api/ingredient-detection',
			{ timeout: 120000 },
		)
		await page
			.getByTestId('ingredient-scanner-file-input')
			.setInputFiles(
				path.join(
					process.env.CHEFKIX_PHOTO_DIR ||
						path.join(
							root,
							'chefkix-monolith/evidence/m02-supplement-20261215/images',
						),
					'garlic-01.jpg',
				),
			)
		const detection = await detected
		result.detectionHttp = detection.status()
		const payload = await detection.json()
		assert.equal(payload.meta?.source, 'real')
		const garlic = payload.data.detections.find(
			d => d.method === 'yolo' && d.name.toLowerCase() === 'garlic',
		)
		assert.ok(garlic)
		result.model = payload.meta.model
		result.confidence = garlic.confidence
		assert.equal(result.detectionHttp, 200)
		const choice = page
			.getByRole('checkbox', { name: /^Use garlic in recipe search$/i })
			.first()
		await expect(choice).toBeVisible()
		assert.equal(await choice.isChecked(), false)
		result.graphRequestsBeforeConfirmation = graphRequests
		assert.equal(graphRequests, 0)
		await choice.check()
		const graph = page.waitForResponse(
			r =>
				new URL(r.url()).pathname ===
				'/api/photo-intelligence/photo-substitutions',
		)
		await page
			.getByRole('button', {
				name: /^See alternatives for garlic if unavailable or insufficient$/i,
			})
			.click()
		const graphResponse = await graph
		assert.equal(graphResponse.status(), 200)
		result.graphStatus = (await graphResponse.json()).data.status
		const map = page.getByTestId('scan-graph-results').getByTestId('swap-map')
		await expect(map).toBeVisible({ timeout: 45000 })
		result.nodes = await map.getByTestId('swap-node').allTextContents()
		await map
			.locator('[data-testid=swap-node][data-candidate="garlic powder" i]')
			.click()
		const box = map.getByTestId('swap-selection')
		await box
			.locator('summary')
			.filter({ hasText: 'Allergen details and references' })
			.click()
		const card = page
			.getByTestId('scan-graph-results')
			.getByTestId('backend-allergen-assessment')
			.first()
		await expect(card.getByTestId('allergen-profile-match')).toBeVisible({
			timeout: 45000,
		})
		result.groupRows = await card.locator('[data-group-id]').count()
		assert.equal(result.groupRows, 15)
		result.profileComparison = await card
			.getByTestId('allergen-profile-match')
			.innerText()
		result.sources = await card
			.getByTestId('allergen-evidence-sources')
			.locator('a')
			.evaluateAll(xs => xs.map(a => ({ title: a.textContent, url: a.href })))
		assert.ok(result.sources.length > 0)
		assert.deepEqual(result.pageErrors, [])
		const ingredientCard = box
		const measure = ingredientCard.getByTestId('ingredient-clarification')
		const enterCloves = async () => {
			await measure.locator('[data-field=quantity]').fill('2')
			await measure.locator('[data-field=unit]').selectOption('medium clove')
			await measure.locator('[data-field=operation]').selectOption('seasoning')
			await measure.getByRole('button', { name: 'Recalculate' }).click()
			await expect(measure.locator('[data-field]')).toHaveCount(1)
			await expect(measure.locator('[data-field=candidateForm]')).toBeVisible()
		}
		await enterCloves()
		await measure.locator('[data-field=candidateForm]').selectOption('unknown')
		await measure.getByRole('button', { name: 'Recalculate' }).click()
		await expect(
			ingredientCard.getByTestId('cook-result-amount'),
		).toContainText(/product|specific form/i)
		result.unsure = await ingredientCard
			.getByTestId('cook-result-amount')
			.innerText()
		assert.doesNotMatch(result.unsure, /0\.5 tsp/)
		await measure
			.getByRole('button', { name: 'Edit supplied information' })
			.click()
		await enterCloves()
		await measure
			.locator('[data-field=candidateForm]')
			.selectOption('mccormick culinary 21 oz')
		await measure.getByRole('button', { name: 'Recalculate' }).click()
		await expect(ingredientCard.getByTestId('cook-result-amount')).toHaveText(
			'0.5 tsp',
			{ timeout: 45000 },
		)
		result.measuredInput = {
			quantity: 2,
			unit: 'medium clove',
			form: 'McCormick Culinary Garlic Powder 21 oz',
			source: 'user_confirmed',
		}
		result.amount = await ingredientCard
			.getByTestId('cook-result-amount')
			.innerText()
		result.usedProductSource = (
			await ingredientCard.locator('a').evaluateAll(xs => xs.map(a => a.href))
		).some(href => href.includes('mccormick-culinary-garlic-powder-21-oz'))
		assert.equal(result.usedProductSource, true)
		await card.scrollIntoViewIfNeeded()
		await page.screenshot({
			path: path.join(out, 'photo-garlic-allergen-groups.png'),
			fullPage: false,
		})
		await box.getByRole('button', { name: 'Choose substitute' }).click()
		await expect(page.getByText(/Selected for this scan/)).toBeVisible()
		result.passed = true
		result.completedAtUtc = new Date().toISOString()
	} finally {
		fs.writeFileSync(
			path.join(out, 'live-photo-acceptance.json'),
			JSON.stringify(result, null, 2) + '\n',
		)
		await browser.close()
	}
	console.log(
		'Actual photo: garlic confirmation, graph and 15-group backend assessment passed.',
	)
}
main().catch(error => {
	console.error(error.stack || error.message)
	process.exitCode = 1
})
