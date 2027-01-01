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
	onlyCase === undefined ? planned : planned.filter(t => onlyCase.split(',').includes(t.no))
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
		amountStatus: g.amountStatus,
		methodText: g.method,
		questions: g.questions?.map(q => q.key),
		sourceRefs: g.amountSourceRefs,
		methodRefs: g.methodSourceRefs,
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
				cause: body?.data?.discoveryFallbackReason,
				revision: body?.data?.graphRevision,
				picks: body?.data?.substitutions?.map(item => item.name),
				hints: body?.data?.culinaryHints,
                    model: r.headers()['x-chefkix-ai-model'],
                    picksWithIds: body?.data?.substitutions?.map(item => [item.candidateId,item.name]),
				slate: r
					.request()
					.postDataJSON()
					.candidate_slate?.map(item => item.name),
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
			.poll(() => policies.length, { timeout: 20000 })
			.toBeGreaterThan(0)
		const preview = dialog.getByTestId('recipe-grounded-preview')
		await preview.waitFor({ state: 'attached', timeout: 20000 })
		await expect
			.poll(() => row.ranking.length, { timeout: 16000 })
			.toBeGreaterThan(0)
		await sleep(260)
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
		const opts = dialog.getByTestId('cook-recipe-options').first()
		row.wasOpen = await opts.evaluate(el => el.open)
		row.source = await preview.getAttribute('data-source')
		const rank = row.ranking.at(-1)
		const nodes = preview.getByTestId('swap-node')
		await expect(nodes.first()).toBeVisible({ timeout: 15000 })
		row.visible = []
		row.cards = []
		row.excluded = []
		row.nodeCount = await nodes.count()
		if (!control && rank.disposition !== 'abstain')
			assert.equal(row.nodeCount, row.autoRows.length)
		if (
			!control &&
			rank.disposition === 'abstain' &&
			row.autoRows.some(a => a.decision === 'allow_bounded')
		)
			throw Error('Model abstained on an eligible pair')
		await preview.screenshot({
			path: path.join(out, t.no + '-nodes.png'),
			animations: 'disabled',
		})
		for (const node of await nodes.all()) {
			const name = await node.getAttribute('data-candidate')
			const item = row.autoRows.find(a => norm(a.name) === norm(name))
			assert.ok(item)
			assert.equal(await node.getAttribute('data-decision'), item.decision)
			await node.click()
			const box = preview.getByTestId('swap-selection')
			await expect(box).toBeVisible()
			if (item.decision === 'allow_bounded') {
				const card = box.getByTestId('cook-discovery-candidate')
				assert.equal(
					norm(await card.getAttribute('data-candidate')),
					norm(name),
				)
				assert.equal(
					await card
						.getByTestId('backend-allergen-assessment')
						.getAttribute('data-decision'),
					'allow_bounded',
				)
				const amount = await card.getByTestId('cook-result-amount').innerText()
				const method = await card.getByTestId('cook-result-method').innerText()
				if (item.amount) assert.equal(amount.trim(), item.amount.trim())
				if (item.methodText) assert.equal(method.trim(), item.methodText.trim())
				const canPick = await card.locator('button[aria-pressed]').isEnabled()
				assert.equal(canPick, item.amountStatus !== 'not_applicable')
				row.visible.push(name)
				const tip = await box.getByText(/AI gợi ý thử, chưa xác minh/).first().innerText({timeout:150}).catch(()=>null)
                row.cards.push({
                    tip,
					name,
					source: await card.getAttribute('data-source'),
					visible: true,
					canPick,
					amount,
					method,
				})
				if (['01', '05', '13'].includes(t.no) && !row.compound) {
					await box.getByRole('button', { name: /đồ thị hợp chất/i }).click()
					const modal = page.getByRole('dialog').last()
					await expect(modal).toContainText(/chưa có dữ liệu|[0-9]+–[0-9]+/i, {
						timeout: 15000,
					})
					row.compound = (await modal.innerText()).slice(0, 320)
					await modal.screenshot({
						path: path.join(out, t.no + '-compound.png'),
					})
					await page.keyboard.press('Escape')
				}
			} else {
				const entry = box.getByTestId('excluded-ingredient')
				const button = entry.getByTestId('manual-swap')
				const manual = await button.count()
				if (item.decision === 'blocked') {
					assert.equal(manual, 0)
					await expect(
						entry.getByRole('button', { name: 'Không thể chọn', exact: true }),
					).toBeDisabled()
				} else if (manual) {
					await expect(button).toBeDisabled()
					const confirm = entry.getByRole('checkbox').first()
					await confirm.check()
					await expect(button).toBeEnabled()
					await confirm.uncheck()
					await expect(button).toBeDisabled()
				} else
					await expect(
						entry.getByRole('button', { name: 'Không thể chọn', exact: true }),
					).toBeDisabled()
				row.excluded.push({
					candidate: name,
					decision: item.decision,
					disabled: true,
					manualAfterConfirmation: !!manual,
					why: await entry.getByTestId('allergen-profile-match').innerText(),
				})
			}
			await box.screenshot({
				path: path.join(
					out,
					t.no + '-detail-' + (row.cards.length + row.excluded.length) + '.png',
				),
				animations: 'disabled',
			})
			await node.click()
		}
		if (rank.disposition === 'ranked') {
            assert.equal(rank.http,200)
            assert.equal(rank.provenance,'model_ranked_v1')
            assert.ok(rank.picks.length)
            assert.deepEqual(row.cards.filter(c=>c.source==='ai').map(c=>c.name),rank.picks)
            for (const c of row.cards) {
                if (c.tip) {
                    assert.equal(c.source,'ai')
                    assert.equal(c.name.toLowerCase(),'shallot')
                    assert.ok(rank.hints)
                }
            }
        }
        if (rank.disposition === 'graph_reference') {
			assert.equal(rank.provenance, 'screened_ingredient_graph_v1')
			assert.equal(rank.revision, revision)
			assert.ok(row.cards.length && row.wasOpen)
			assert.ok(
				row.cards.every(
					c => c.source === 'knowledge_graph' && rank.picks.includes(c.name),
				),
			)
			assert.deepEqual(
				row.cards.map(c => c.name).sort(),
				[...rank.picks].sort(),
			)
		}
		if (rank.provenance === 'ingredient_policy_before_ranking_v1') {
			assert.ok(row.wasOpen)
			assert.equal(row.cards.length, 0)
			assert.equal(rank.provider, 'not_called')
		}
		if (!row.autoRows.some(a => a.decision === 'allow_bounded'))
			assert.equal(row.cards.length, 0)
		row.expandedAndChecked = true
		if (row.cards.length > 0) {
			await preview.screenshot({
				path: path.join(out, t.no + '-options.png'),
				animations: 'disabled',
			})
		}
		if ((await opts.count()) && (await opts.getAttribute('open')) === null)
			await opts.locator('summary').first().click()
		row.cardText = (await dialog.innerText()).slice(0, 1900)
		if (process.argv.includes('--full-panel')) {
			const title = opts.locator('summary').first()
			await expect(title).toHaveText('Gợi ý tham khảo từ công thức')
			await title.evaluate(element =>
				element.scrollIntoView({ block: 'start', behavior: 'instant' }),
			)
			await sleep(250)
			const bounds = await opts.boundingBox()
			assert.ok(bounds && bounds.y >= 0)
			await page.screenshot({
				path: path.join(out, t.no + '-panel.png'),
				animations: 'disabled',
				clip: { ...bounds, height: Math.min(575, bounds.height) },
			})
		}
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
		if (t.no === '16' && process.argv.includes('--label-check')) {
			const label = own.locator('[data-field=allergyExtras]')
			await label.fill('olive')
			await send(() => submit.click(), 'olive', 'unknown', [])
			assert.equal(row.typed.at(-1).reason, 'unverified_product_label')
			await expect(label).toHaveValue('olive')
			await expect(submit).toBeDisabled()
		}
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
		if (process.argv.includes('--manual-confirm') && ['02','16'].includes(t.no)) {
            const alternative=t.no==='02'?'Coconut aminos':'garlic paste'
			await own.locator('summary').first().click()
			await preview
				.locator('[data-testid=swap-node][data-candidate="'+alternative+'"]')
				.click()
			const entry = preview.getByTestId('excluded-ingredient')
			await entry.getByRole('checkbox').first().check()
			const policy = page.waitForResponse(
				r =>
					r.request().method() === 'POST' &&
					new URL(r.url()).pathname === policyPath,
			)
			await entry.getByTestId('manual-swap').click()
			const fresh = (await (await policy).json()).data.results[0]
			assert.equal(fresh.candidate, alternative)
			assert.equal(fresh.allergenAssessment.decision, 'unknown')
			await expect(entry).not.toBeVisible({ timeout: 7000 })
			await sleep(450)
			await page.screenshot({ path: path.join(out, 'yellow-selected.png') })
			row.manualChoice = 'unknown acknowledged, rechecked, selection accepted'
            if(t.no==='16'){
              const apply=page.getByRole('button',{name:/Thêm lựa chọn của tôi vào bước 1/i})
              await expect(apply).toBeEnabled({timeout:7000})
              await apply.click()
              await expect(page.getByText(messages.ownCookChoiceRecorded,{exact:true}).first()).toBeVisible({timeout:4500})
              row.applied=true
              await page.screenshot({ path: path.join(out, 'yellow-applied.png') })
            }
		}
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
			'rank',
			row.ranking.at(-1)?.cause ?? row.ranking.at(-1)?.disposition,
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
		if (process.argv.includes('--full-panel'))
			await page.setViewportSize({ width: 1440, height: 2180 })
		if (process.argv.includes('--mobile'))
			await page.setViewportSize({ width: 390, height: 844 })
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
                        if (process.argv.includes('--pace-groq')) await sleep(4600)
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
