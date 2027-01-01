// Live test of the local demo. Start with the fixture accounts described in docs/cook-now-allergen-audit.md.
const fs = require('node:fs'),
	path = require('node:path')
process.env.CHEFKIX_AUDIT_RUN ||= 'cook-now-20/live'
const {
	signedIn,
	chromium,
	expect,
	assert,
	base,
	messages,
	out,
	receipt,
} = require('./verify-evidence-rules-vi.cjs')
const all = require('./cook-now-allergen-cases.json')
const control = process.argv.includes('--no-profile')
const onlyCase = process.argv.find(arg => arg.startsWith('--case='))?.slice(7)
const planned = control
	? all
			.filter(t => ['02', '05', '09', '20'].includes(t.no))
			.map(t => ({
				...t,
				no: 'pair-' + t.no,
				expected: 'allow_bounded',
				groups: [],
			}))
	: all
const plan =
	onlyCase === undefined ? planned : planned.filter(t => t.no === onlyCase)
assert.ok(plan.length, 'Unknown test case for this profile')
fs.mkdirSync(out, { recursive: true })
assert.equal(base, 'http://localhost:3300')

const revision = process.env.CHEFKIX_GRAPH_REVISION
assert.match(
	revision || '',
	/^[a-f0-9]{64}$/,
	'Set the approved CHEFKIX_GRAPH_REVISION',
)
const flags = control ? [] : ['eggs', 'milk', 'sesame', 'soybeans'].sort()
const current = '/api/v1/cooking-sessions/current',
	create = '/api/v1/cooking-sessions',
	prefs = '/api/v1/auth/settings/cooking'
const write = (f, d) =>
	fs.writeFileSync(path.join(out, f), JSON.stringify(d, null, 2) + '\n')
const norm = x => String(x).normalize('NFC').trim().toLowerCase()
const sleep = ms => new Promise(done => setTimeout(done, ms))
const policyPath = '/api/v1/knowledge/ingredient-policy/evaluate'
function simplify(row) {
	const a = row.allergenAssessment,
		g = row.guidance
	return {
		name: row.candidate,
		decision: a.decision,
		groups: a.presentGroups,
		matched: a.matchedAllergens,
		requested: a.requestedGroups,
		reason: a.reasonCode,
		canonical: a.evidence.canonicalName,
		components: a.evidence.leafIngredients,
		cross: a.crossContactStatus,
		revision: a.graphRevision,
		coverage: a.groupEvidence.length,
		amount: g.amount,
		usesLLM: g.usesLlm,
		auto: g.canAutoApply,
		method: g.methodStatus,
		claims: a.explanation.claims.map(q => ({
			kind: q.kind,
			path: q.path,
			url: q.source.url,
			locator: q.source.locator,
		})),
	}
}
function checkRow(row) {
	assert.equal(row.revision, revision)
	assert.deepEqual([...row.requested].sort(), flags)
	assert.equal(row.coverage, 15)
	assert.equal(row.cross, 'unknown')
	assert.ok(
		row.claims.length && row.claims.every(c => c.url.startsWith('https://')),
	)
	assert.equal(row.auto, false)
	assert.equal(row.usesLLM, false)
	if (row.decision !== 'allow_bounded') assert.equal(row.amount, null)
	if (row.groups.some(g => flags.includes(g)))
		assert.equal(row.decision, 'blocked')
}
async function runOne(page, t) {
	const row = {
		...t,
		started: new Date().toISOString(),
		ranking: [],
		autoRows: [],
		typed: [],
	}
	const policies = [],
		pending = []
	let manual = false
	const observe = async r => {
		const p = new URL(r.url()).pathname
		if (r.request().method() !== 'POST' || manual) return
		if (p.endsWith('/suggest_substitutions')) {
			let body = await r.json().catch(() => ({}))
			row.ranking.push({
				http: r.status(),
				disposition: body?.data?.discoveryDisposition,
				provider: body?.data?.discoveryProvider,
				provenance: body?.data?.discoveryProvenance,
			})
		} else if (p === policyPath) {
			const sent = r.request().postDataJSON()
			if (
				r.status() !== 200 ||
				sent.recipeId !== t.rid ||
				Number(sent.stepNumber) !== t.step ||
				norm(sent.original) !== norm(t.original)
			)
				return
			const data = (await r.json()).data
			policies.push(data.results.map(simplify))
		}
	}
	const handler = r =>
		pending.push(
			observe(r).catch(e => {
				row.networkError = String(e).slice(0, 130)
			}),
		)
	try {
		await page.goto(base + '/cook', { waitUntil: 'domcontentloaded' })
		await page
			.getByRole('button', { name: messages.allIngredients, exact: true })
			.click({ timeout: 20000 })
		const region = page.getByRole('region', {
			name: messages.allIngredients,
			exact: true,
		})
		const labels = await region
			.locator('button[aria-label^="Tìm nguyên liệu thay thế cho "]')
			.evaluateAll(xs =>
				xs.map(x => x.getAttribute('aria-label').split('thế cho ')[1]),
			)
		const name = labels.find(x =>
			[t.display, t.original].map(norm).includes(norm(x)),
		)
		assert.ok(name, 'Unexpected labels ' + JSON.stringify(labels))
		const combo = region.getByRole('combobox', {
			name: 'Chọn bước cho ' + name,
			exact: true,
		})
		if (await combo.count()) await combo.selectOption(String(t.step))
		page.on('response', handler)
		const tick = Date.now()
		await region
			.getByRole('button', {
				name: 'Tìm nguyên liệu thay thế cho ' + name,
				exact: true,
			})
			.click()
		const own = page.getByTestId('check-own-ingredient').first()
		await own.waitFor({ timeout: 9000 })
		const dialog = own.locator('xpath=parent::*')
		const top = dialog.getByTestId('cook-result-summary')
		const excluded = dialog.getByTestId('excluded-ingredient')
		await expect
			.poll(async () => policies.length, { timeout: 12500 })
			.toBeGreaterThan(0)
		await expect
			.poll(
				async () =>
					!!(await top.count()) ||
					!!(await excluded.count()) ||
					!!(await dialog.getByTestId('recipe-grounded-preview').count()),
				{ timeout: 15500 },
			)
			.toBe(true)
		const start = Date.now()
		while (
			!(await top.count()) &&
			Date.now() - start < 5500 &&
			!(row.ranking.length && Date.now() - start > 850)
		)
			await sleep(230)
		await sleep(470)
		await Promise.all(pending)
		row.observationMs = Date.now() - tick
		const uniq = new Map()
		for (const batch of policies)
			for (const entry of batch) {
				checkRow(entry)
				uniq.set(norm(entry.name), entry)
			}
		row.autoRows = Array.from(uniq.values())
		assert.ok(row.autoRows.length)
		row.excluded = await excluded.evaluateAll(ns =>
			ns.map(n => ({
				candidate: n.dataset.candidate,
				decision: n.dataset.decision,
				disabled: !!n.querySelector('button[disabled]'),
				why: n.querySelector('[data-testid=allergen-profile-match]')?.innerText,
			})),
		)
		row.visible = await top.evaluateAll(ns =>
			ns.map(n => ({
				text: n.innerText.slice(0, 188),
				amount: n.querySelector('[data-testid=cook-result-amount]')?.innerText,
			})),
		)
		row.autoShown =
			(await dialog.getByTestId('recipe-grounded-preview').count()) > 0
		const opts = dialog.getByTestId('cook-recipe-options').first()
		if ((await opts.count()) && (await opts.getAttribute('open')) === null)
			await opts.locator('summary').first().click()
		row.cardText = (await dialog.innerText()).slice(0, 1900)
		row.uiDifferences = []
		for (const item of row.autoRows.filter(
			x => x.decision !== 'allow_bounded',
		)) {
			const hit = row.excluded.find(x => norm(x.candidate) === norm(item.name))
			if (!hit || hit.decision !== item.decision || !hit.disabled)
				row.uiDifferences.push(item.name)
		}
		for (const hit of row.excluded) assert.ok(hit.disabled)
		const blocked = dialog
			.locator('[data-testid="excluded-ingredient"][data-decision="blocked"]')
			.first()
		if (
			(await blocked.count()) &&
			(await blocked.getByTestId('ingredient-claim-evidence').count())
		)
			await blocked
				.getByTestId('ingredient-claim-evidence')
				.locator('summary')
				.click()
		await dialog.screenshot({
			path: path.join(out, t.no + '-cook.png'),
			animations: 'disabled',
			timeout: 9500,
		})
		manual = true
		await own.locator('summary').first().click()
		const input = own.locator('input').first()
		const submit = own.getByTestId('allergen-recheck')
		async function send(action, category, end, matched, selector) {
			const wait = page.waitForResponse(
				r => {
					if (
						new URL(r.url()).pathname !== policyPath ||
						r.request().method() !== 'POST'
					)
						return false
					const b = r.request().postDataJSON()
					return b.candidates?.length === 1 && b.candidates[0] === t.check
				},
				{ timeout: 13500 },
			)
			await action()
			const res = await wait,
				sent = res.request().postDataJSON()
			assert.equal(res.status(), 200)
			assert.equal(sent.recipeId, t.rid)
			assert.equal(Number(sent.stepNumber), t.step)
			assert.equal(norm(sent.original), norm(t.original))
			const data = (await res.json()).data
			const record = simplify(data.results[0])
			row.typed.push({
				...record,
				category,
				quantityStatus: data.quantityContext?.status,
			})
			checkRow(record)
			assert.equal(record.decision, end)
			assert.deepEqual([...record.matched].sort(), [...matched].sort())
			const result = own.getByTestId(
				end === 'allow_bounded'
					? 'backend-allergen-assessment'
					: 'excluded-ingredient',
			)
			await expect(result).toHaveAttribute('data-decision', end, {
				timeout: 6000,
			})
			if (end !== 'allow_bounded')
				await expect(
					result.getByRole('button', { name: 'Không thể chọn' }),
				).toBeDisabled()
			if (selector !== false) {
				const src = result.getByTestId('ingredient-claim-evidence').first()
				if ((await src.count()) && (await src.getAttribute('open')) === null)
					await src.locator('summary').click()
				const urls = await result
					.locator('a[href^="https://"]')
					.evaluateAll(xs => xs.map(i => i.href))
				row.typed.at(-1).uiLinks = urls
				assert.ok(urls.length)
				await own.screenshot({
					path: path.join(out, t.no + '-' + category + '.png'),
					animations: 'disabled',
					timeout: 11000,
				})
			}
		}
		await input.fill(t.check)
		await send(() => input.press('Enter'), 'lookup', t.expected, t.groups)
		if (t.extra === 'whey') {
			await own.locator('[data-field=allergyExtras]').fill('nước, bột whey')
			await send(() => submit.click(), 'whey', 'blocked', ['milk'])
		}
		if (t.extra === 'tahini') {
			await own.locator('[data-field=allergyTahini]').selectOption('yes')
			await send(() => submit.click(), 'sesame', 'blocked', ['sesame'])
			await send(
				() => own.getByText('Nhập lại thông tin', { exact: true }).click(),
				'reset',
				'unknown',
				[],
				false,
			)
			await own.locator('[data-field=allergyTahini]').selectOption('no')
			await send(() => submit.click(), 'partial', 'unknown', [], false)
			await own
				.locator('[data-field=allergyExtras]')
				.fill('tỏi, dầu ô liu, nước, muối')
			await own.locator('[data-field=allergyList]').selectOption('complete')
			await send(() => submit.click(), 'full', 'allow_bounded', [])
		}
		assert.deepEqual(row.uiDifferences, [])
		assert.ok(!row.networkError, row.networkError)
		row.ok = true
	} catch (err) {
		row.ok = false
		row.error = String(err).slice(0, 310)
		await page
			.screenshot({ path: path.join(out, t.no + '-debug.png') })
			.catch(() => {})
	} finally {
		page.off('response', handler)
		write(t.no + '.json', row)
		console.log(
			t.no,
			t.recipe,
			t.original,
			row.ok ? 'pass' : row.error,
			'auto',
			row.autoRows.length,
			'cards',
			row.visible?.length,
			'denied',
			row.excluded?.length,
			'provider',
			row.ranking.map(x => x.http).join(','),
			'own',
			row.typed.map(x => x.decision).join('/'),
		)
	}
	return row.ok
}

async function main() {
	const browser = await chromium.launch({ channel: 'msedge', headless: true })
	const log = {
		created: [],
		restored: false,
		closed: [],
		pageErrors: receipt.pageErrors,
	}
	const tag = plan[0].no + '-' + Date.now()
	let failed = 0
	try {
		// Never reuse an active cooking session or touch a personal profile.
		const { page, context, request } = await signedIn(browser, 'chef_minh')
		const start = await request(current),
			before = await request(prefs)
		assert.ok(!start, 'An active session exists on the demo account')
		assert.equal(before.allergies.length, 0)
		assert.equal(before.dietaryRestrictions.length, 0)
		let change = false
		try {
			if (!control) {
				const updated = await request(prefs, { allergies: flags }, 'PUT')
				change = true
				assert.deepEqual([...updated.allergies].sort(), flags)
			}
			assert.deepEqual(
				[...(await request('/api/v1/auth/me')).allergenFlags].sort(),
				flags,
			)
			for (const rid of new Set(plan.map(t => t.rid))) {
				const batch = plan.filter(t => t.rid === rid)
				let created
				try {
					assert.ok(!(await request(current)))
					created = await request(create, { recipeId: rid }, 'POST')
					assert.ok(created.sessionId)
					log.created.push(batch[0].recipe)
					const prior = await request(current)
					assert.equal(prior.recipeId, rid)
					if (created) assert.equal(prior.sessionId, created.sessionId)
					for (const t of batch) {
						if (!(await runOne(page, t))) failed++
					}
					const after = await request(current)
					for (const k of [
						'sessionId',
						'currentStep',
						'completedSteps',
						'status',
					])
						assert.deepEqual(prior[k], after[k])
				} finally {
					if (created) {
						const held = await request(current)
						assert.ok(
							held?.sessionId === created.sessionId &&
								held.recipeId === rid &&
								held.currentStep === 1 &&
								!held.completedSteps?.length,
							'Concurrent change, leave session untouched',
						)
						await request(
							create + '/' + created.sessionId + '/abandon',
							undefined,
							'POST',
						)
						log.closed.push(batch[0].recipe)
					}
				}
			}
		} finally {
			if (change) {
				const check = await request(prefs)
				assert.deepEqual([...check.allergies].sort(), flags)
				await request(prefs, { allergies: before.allergies }, 'PUT')
				assert.deepEqual((await request('/api/v1/auth/me')).allergenFlags, [])
			}
			const after = await request(prefs)
			assert.deepEqual(after, before)
			log.restored = true
			assert.ok(!(await request(current)))
			await context.close()
		}
		assert.deepEqual(log.created, log.closed)
		assert.equal(failed, 0, 'case failures ' + failed)
		assert.deepEqual(log.pageErrors, [])
	} finally {
		write('run-' + tag + '.json', log)
		await browser.close()
	}
}
main().catch(e => {
	console.error(
		String(e).slice(0, 500),
		e.stack
			?.split('\n')
			.find(l => l.includes('verify-cook-now-allergens.cjs')) || '',
	)
	process.exitCode = 1
})
