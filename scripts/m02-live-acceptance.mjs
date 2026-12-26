// Run only against an authorized deployment and test account. No network mocks.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { identity, matchingBox, supportedCandidate, usableSource } from './lib/m02-live-evidence.mjs'

const require = createRequire(import.meta.url)
const { chromium, request } = require('@playwright/test')
const [manifestFile, outputFile] = process.argv.slice(2)
const base = process.env.M02_LIVE_URL
const username = process.env.M02_TEST_USER
const password = process.env.M02_TEST_PASSWORD
if (!manifestFile || !outputFile || !base || !username || !password) {
	throw new Error('Supply a manifest, output path, M02_LIVE_URL and authorized test credentials.')
}
const origin = new URL(base)
if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) {
	throw new Error('Use HTTPS or a local development server.')
}
const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
if (!Array.isArray(manifest.cases) || !manifest.cases.length) throw new Error('Manifest has no cases.')
const report = {
	recordedUtc: new Date().toISOString(), origin: origin.origin,
	scope: 'Unmocked browser session. Images are supplied by the operator. No server revision attestation.', cases: [],
}
const url = route => new URL(route, origin).href
const endpoint = (response, route) => new URL(response.url()).pathname === route && response.request().method() === 'POST'
const fail = (row, condition, reason) => { if (!condition) row.failures.push(reason) }
const write = () => writeFile(outputFile, JSON.stringify(report, null, 2) + '\n')
const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

let browser, api
try {
	api = await request.newContext()
	const login = await api.post(url('/api/v1/auth/login'), {
		data: { emailOrUsername: username, password }, timeout: 60000,
	})
	if (!login.ok()) throw new Error(`Login failed with HTTP ${login.status()}`)
	const token = (await login.json()).data?.accessToken
	if (!token) throw new Error('Login did not return a token')
	const me = await api.get(url('/api/v1/auth/me'), {
		headers: { Authorization: `Bearer ${token}` }, timeout: 60000,
	})
	if (!me.ok()) throw new Error(`Profile read failed with HTTP ${me.status()}`)
	const profile = (await me.json()).data
	const user = profile?.user ?? profile
	if (!user?.userId) throw new Error('Profile did not identify the test account')
	const storageState = await api.storageState()
	browser = await chromium.launch({
		...(process.env.M02_BROWSER_EXECUTABLE ? { executablePath: process.env.M02_BROWSER_EXECUTABLE } : {}),
	})
	for (const item of manifest.cases) {
		const row = { id: item.id, label: item.label, expectation: item.expect, failures: [] }
		let stage = 'case-validation'
		report.cases.push(row)
		const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', storageState })
		try {
			if (!item.id || !identity(item.label) || typeof item.file !== 'string' || !['suggestion', 'withheld', 'not-detected'].includes(item.expect)) {
				throw new Error('Invalid case definition')
			}
			if (item.maxMachineMs !== undefined && (!Number.isFinite(item.maxMachineMs) || item.maxMachineMs <= 0)) {
				throw new Error('Invalid latency target')
			}
			const image = path.resolve(path.dirname(manifestFile), item.file)
			row.imageSha256 = createHash('sha256').update(await readFile(image)).digest('hex')
			if (!/^[a-f0-9]{64}$/i.test(item.sha256) || row.imageSha256 !== item.sha256.toLowerCase()) {
				throw new Error('Image hash mismatch')
			}
			if (item.requiredAllergen) {
				fail(row, (user.allergenFlags ?? []).some(flag => identity(flag) === identity(item.requiredAllergen)),
					'Required allergen is not present in the test account profile')
			}
			await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: origin.origin }])
			await context.addInitScript(({ token, user }) => {
				localStorage.setItem('auth-storage', JSON.stringify({ state: {
					isAuthenticated: true, accessToken: token, user, isLoading: false, isHydrated: true,
				}, version: 0 }))
				localStorage.setItem('accessToken', token)
			}, { token, user })
			const page = await context.newPage()
			stage = 'scan-page'
			let graphRequests = 0
			page.on('request', request => {
				if (new URL(request.url()).pathname === '/api/photo-intelligence/photo-substitutions') graphRequests++
			})
			await page.goto(url('/scan'), { waitUntil: 'domcontentloaded', timeout: 90000 })
			await page.getByRole('checkbox', { name: 'Scan one ingredient' }).check({ timeout: 30000 })
			const detectionResponse = page.waitForResponse(r => endpoint(r, '/api/ingredient-detection'), { timeout: 90000 })
			detectionResponse.catch(() => {})
			await page.evaluate(() => { window.__m02Acceptance = { start: performance.now() } })
			await page.getByTestId('ingredient-scanner-file-input').setInputFiles(image)
			stage = 'detection-response'
			const detection = await detectionResponse
			const detected = await detection.json().catch(() => ({}))
			row.detectionHttp = detection.status()
			row.detectorSource = detected.meta?.source ?? null
			const matches = (detected.data?.detections ?? []).filter(d => identity(d.name) === identity(item.label))
			row.matchingYoloBox = matches.some(matchingBox)
			row.graphRequestsBeforeConfirmation = graphRequests
			fail(row, detection.ok() && detected.success === true && row.detectorSource === 'real', 'Detector was not a successful real provider')
			fail(row, graphRequests === 0, 'Graph request occurred before confirmation')
			if (item.expect === 'not-detected') {
				fail(row, matches.length === 0, 'Unexpected matching detection')
				continue
			}
			fail(row, matches.length > 0, 'Expected label was not returned for this image')
			if (item.requireYolo ?? item.expect === 'suggestion') fail(row, row.matchingYoloBox, 'No matching YOLO box in the same response')
			const confirm = page.getByRole('button', { name: new RegExp(`^Confirm ${escaped(item.label)} and show substitutes$`, 'i') })
			stage = 'confirmation'
			await confirm.waitFor({ state: 'visible', timeout: 15000 })
			row.graphRequestsBeforeConfirmation = graphRequests
			fail(row, graphRequests === 0, 'Graph request occurred before the confirmation action')
			await confirm.evaluate(element => {
				window.__m02Acceptance.ready = performance.now()
				element.addEventListener('click', () => {
					const timing = window.__m02Acceptance
					timing.clicked = performance.now()
					const visible = () => {
						const title = document.querySelector('[data-testid="scan-graph-results"] ul > li > p:first-child')
						if (!title || document.visibilityState !== 'visible') return false
						const r = title.getBoundingClientRect()
						if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return false
						const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
						return hit === title || title.contains(hit)
					}
					const tick = () => {
						if (performance.now() - timing.clicked > 60000) return
						if (visible()) requestAnimationFrame(() => {
							if (visible()) timing.visible = performance.now()
							else requestAnimationFrame(tick)
						})
						else requestAnimationFrame(tick)
					}
					requestAnimationFrame(tick)
				}, { once: true, capture: true })
			})
			const graphResponse = page.waitForResponse(r => endpoint(r, '/api/photo-intelligence/photo-substitutions'), { timeout: 60000 })
			graphResponse.catch(() => {})
			await confirm.click()
			stage = 'graph-response'
			const graph = await graphResponse
			const result = (await graph.json().catch(() => ({}))).data ?? {}
			row.graphHttp = graph.status()
			row.graphStatus = result.status ?? null
			const graphRequest = graph.request().postDataJSON()
			fail(row, identity(graphRequest?.ingredientToReplace) === identity(item.label), 'Graph request used a different ingredient')
			if (item.requiredAllergen) {
				fail(row, (result.allergenConstraints ?? []).some(flag => identity(flag) === identity(item.requiredAllergen)),
					'Response did not include the required allergen constraint')
			}
			row.graphCandidates = (result.candidates ?? []).map(c => ({ alternative: c.alternative, resolved: c.targetResolved === true, sourceCount: (c.contextSources ?? []).filter(usableSource).length }))
			fail(row, graph.ok(), 'Graph request failed')
			stage = 'graph-render'
			const root = page.getByTestId('scan-graph-results')
			await root.waitFor({ state: 'visible', timeout: 20000 })
			await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="scan-graph-results"] > div')), null, { timeout: 20000 })
			const cards = root.locator('ul > li')
			if (item.expect === 'withheld') {
				fail(row, await cards.count() === 0, 'A card was displayed for a withheld case')
			} else {
				fail(row, result.status === 'recommendations', 'Graph did not return recommendations')
				const firstSupported = (result.candidates ?? []).find(c => c.targetResolved && (c.contextSources ?? []).some(usableSource))
				if (!firstSupported) {
					fail(row, false, 'Graph returned no resolved candidate with a usable source')
				} else {
					stage = 'visible-suggestion'
					const card = cards.first()
					const title = card.locator(':scope > p:first-child')
					await title.waitFor({ state: 'visible', timeout: 15000 })
					await page.waitForFunction(() => Boolean(window.__m02Acceptance.visible), null, { timeout: 15000, polling: 'raf' })
					row.firstCandidate = (await title.innerText()).trim()
					const candidate = supportedCandidate(result.candidates, row.firstCandidate)
					fail(row, Boolean(candidate), 'Visible title has no resolved, pair-specific source in the same response')
					const source = candidate?.contextSources?.find(usableSource)
					if (source) {
						const link = card.getByRole('link', { name: source.title, exact: true })
						const rendered = await link.count() > 0 && await link.isVisible()
						fail(row, rendered && await link.getAttribute('href') === source.url,
							'The matching source link was not rendered inside the first card')
						row.source = { kind: source.kind, title: source.title, url: source.url }
						if (rendered) row.sourceInViewport = await link.evaluate(element => {
							const r = element.getBoundingClientRect()
							if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return false
							const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
							return hit === element || element.contains(hit)
						})
						if (item.requireSourceInViewport) fail(row, row.sourceInViewport, 'Source link was outside the viewport or obscured')
					}
					const times = await page.evaluate(() => window.__m02Acceptance)
					if (Number.isFinite(times.clicked) && Number.isFinite(times.visible)) {
						row.timingMs = {
							scanToReady: Math.round(times.ready - times.start),
							confirmationWait: Math.round(times.clicked - times.ready),
							confirmToVisible: Math.round(times.visible - times.clicked),
							machineTotal: Math.round(times.ready - times.start + times.visible - times.clicked),
						}
						if (item.maxMachineMs !== undefined) fail(row, row.timingMs.machineTotal < item.maxMachineMs, 'Latency target exceeded')
					} else fail(row, false, 'Browser timing was unavailable')
				}
			}
			stage = 'unconfirm'
			const selected = page.getByRole('checkbox', { name: new RegExp(`^Use ${escaped(item.label)} in recipe search$`, 'i') })
			await selected.uncheck({ timeout: 10000 })
			await root.waitFor({ state: 'hidden', timeout: 10000 })
			row.unconfirmClearedGraph = true
		} catch (error) {
			// Do not include request bodies, tokens or local file paths in the receipt.
			row.failures.push(`Execution failed at ${stage} (${error?.name ?? 'Error'})`)
			const firstLine = String(error?.message ?? '').split('\n')[0]
			row.errorCategory = /strict mode violation/i.test(firstLine) ? 'ambiguous-selector' : /timeout/i.test(firstLine) ? 'timeout' : /execution context/i.test(firstLine) ? 'context-destroyed' : /ReferenceError|TypeError|SyntaxError/i.test(firstLine) ? 'browser-evaluation' : 'other'
		} finally {
			await context.close()
			row.passed = row.failures.length === 0
			await write()
		}
	}
} finally {
	await browser?.close()
	await api?.dispose()
	report.passed = report.cases.length === manifest.cases.length && report.cases.every(row => row.passed)
	await write()
}
console.log(JSON.stringify({ passed: report.passed, cases: report.cases.map(({ id, passed, failures }) => ({ id, passed, failures })) }, null, 2))
if (!report.passed) process.exitCode = 1
