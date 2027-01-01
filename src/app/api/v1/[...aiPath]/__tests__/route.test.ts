/** @jest-environment node */

import { NextRequest } from 'next/server'
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { GET, POST } from '../route'
import { authenticateAiProxyCaller } from '@/lib/ai-proxy-auth'
import * as rateLimitSubject from '@/lib/ai-rate-limit-subject'

jest.mock('@/lib/ai-proxy-auth', () => ({
	...jest.requireActual('@/lib/ai-proxy-auth'),
	authenticateAiProxyCaller: jest.fn(),
}))
jest.mock('@/lib/ai-rate-limit-subject', () => ({
	AI_RATE_LIMIT_SUBJECT_HEADER: 'X-ChefKix-Rate-Limit-Subject',
	createAiRateLimitSubject: jest.fn(() => 'subject-123'),
	isAiRateLimitSubjectSecretConfigured: jest.fn(() => true),
}))

const context = (aiPath: string[]) => ({ params: Promise.resolve({ aiPath }) })
const request = (
	path: string,
	method = 'GET',
	body?: string,
	extraHeaders: Record<string, string> = {},
) =>
	new NextRequest(`http://localhost/api/v1/${path}`, {
		method,
		headers: {
			Authorization: 'Bearer user-token',
			'Content-Type': 'application/json',
			...extraHeaders,
		},
		body,
	})

describe('compound AI proxy routes', () => {
	const originalEnvironment = { ...process.env }

	beforeEach(() => {
		jest.clearAllMocks()
		delete process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED
		delete process.env.IRON_CHEF_RESEARCH_API_KEY
		process.env.AI_SERVICE_API_KEY = 'server-secret'
		process.env.AI_SERVICE_URL = 'http://ai.internal:8000'
		process.env.BACKEND_URL = 'http://backend.internal:8080'
		jest
			.mocked(rateLimitSubject.createAiRateLimitSubject)
			.mockReturnValue('subject-123')
		jest
			.mocked(rateLimitSubject.isAiRateLimitSubjectSecretConfigured)
			.mockReturnValue(true)
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: true,
			userId: 'user-123',
		})
	})

	afterEach(() => {
		jest.restoreAllMocks()
		process.env = { ...originalEnvironment }
	})
	afterAll(() => {
		process.env = originalEnvironment
	})

	const cookRequest = (token: string) =>
		request(
			'suggest_substitutions',
			'POST',
			JSON.stringify({
				ingredient: 'milk powder',
				reason: 'unavailable',
				confirmed_available: ['sodium caseinate'],
				allergen_flags: ['soy'],
			}),
			{
				Authorization: `Bearer ${token}`,
				'X-ChefKix-Allergen-Flags': '["tree_nuts"]',
			},
		)

	function useActualAuthBoundary() {
		const actual = jest.requireActual<typeof import('@/lib/ai-proxy-auth')>(
			'@/lib/ai-proxy-auth',
		)
		jest
			.mocked(authenticateAiProxyCaller)
			.mockImplementation(actual.authenticateAiProxyCaller)
	}

	;(process.env.LIQUID_WIRE ? it : it.skip)(
		'fresh liquid role proxy bridge',
		async () => {
			const ai = process.env.LIQUID_AI!
			expect(ai).toBeTruthy()
			useActualAuthBoundary()
			process.env.AI_RATE_LIMIT_SUBJECT_SECRET =
				'synthetic-l02-rate-limit-signing-value'
			process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET =
				'synthetic-l02-rate-limit-pseudonym-value'
			const limiter = jest.requireActual<typeof rateLimitSubject>(
				'@/lib/ai-rate-limit-subject',
			)
			jest
				.mocked(rateLimitSubject.createAiRateLimitSubject)
				.mockImplementation(limiter.createAiRateLimitSubject)
			jest
				.mocked(rateLimitSubject.isAiRateLimitSubjectSecretConfigured)
				.mockImplementation(limiter.isAiRateLimitSubjectSecretConfigured)
			const receipts = []
			let bridgeError = ''
			jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
				switch (String(url)) {
					case 'http://backend.internal:8080/api/v1/auth/me':
						return Response.json({
							data: { userId: 'user-123', allergenFlags: [] },
						})
					case 'http://backend.internal:8080/api/v1/auth/settings/cooking':
						return Response.json({
							success: true,
							data: { allergies: [], dietaryRestrictions: [] },
						})
					case 'http://ai.internal:8000/api/v1/suggest_substitutions': {
						const child = spawnSync(
							'python',
							[resolve('scripts/l02-proxy-filter-offline.py')],
							{
								cwd: ai,
								env: {
									...process.env,
									PYTHONPATH: ai,
									PYTHONUTF8: '1',
									COOK_NOW_C3_PORTABLE: '1',
								},
								input: JSON.stringify({
									body: init?.body,
									headers: Object.fromEntries(new Headers(init?.headers)),
									liquid_review: true,
								}),
								encoding: 'utf8',
								timeout: 55_000,
							},
						)
						if (child.status !== 0) {
							bridgeError = child.stderr || String(child.error)
							throw new Error('Offline bridge failed')
						}
						const line = child.stdout
							.split(/\r?\n/)
							.find(row => row.startsWith('L02_BRIDGE='))!
						const receipt = JSON.parse(line.slice('L02_BRIDGE='.length))
						return Response.json(receipt.response, { status: receipt.status })
					}
					default:
						throw new Error('Unexpected network endpoint')
				}
			})
			const extract = 'pure vanilla extract'
			const pancake =
				'Sift the flour. Whisk 1.5 cups of milk into the pancake batter; rest.'
			const viExtract = 'chiết xuất vani nguyên chất'
			const viPancake =
				'Rây bột. Cho 125 ml sữa tươi vào tô bột, khuấy đều. Để bột nghỉ.'
			for (const [ingredient, step, pantry, expected] of [
				[
					'milk',
					pancake,
					[extract, 'soy milk', 'rice milk'],
					['soy milk', 'rice milk'],
				],
				['milk', pancake, [extract], []],
				[
					'sữa tươi',
					viPancake,
					[viExtract, 'sữa đậu nành', 'sữa gạo'],
					['sữa đậu nành', 'sữa gạo'],
				],
				['sữa tươi', viPancake, [viExtract], []],
				['vani', 'Cho vani vào bột để tạo mùi.', [viExtract], [viExtract]],
				[
					'vanilla',
					'Add the vanilla to perfume the batter.',
					[extract],
					[extract],
				],
			] as const) {
				const path = 'suggest_substitutions'
				const res = await POST(
					request(
						path,
						'POST',
						JSON.stringify({
							ingredient,
							reason: 'unavailable',
							current_step: step,
							confirmed_available: pantry,
							recipe_context: 'Nothing has been added yet.',
							ingredient_action_state: 'unfinished',
						}),
					),
					context([path]),
				)
				const response = await res.json()
				if (bridgeError) throw new Error(bridgeError)
				expect(response).toEqual(expect.objectContaining({ success: true }))
				expect(
					response.data.substitutions
						.map((row: { name: string }) => row.name)
						.sort(),
				).toEqual([...expected].sort())
				if (!expected.length)
					expect(response.data.suggestionWithheldReasons).toEqual([
						'batter_liquid_role_conflict',
					])
				receipts.push({ ingredient, step, pantry, expected, response })
			}
			writeFileSync(process.env.LIQUID_WIRE!, JSON.stringify(receipts))
		},
		180_000,
	)
	;(process.env.COOK_NOW_C3_AI_CHECKOUT || process.env.COOK_NOW_C3_PORTABLE
		? it
		: it.skip)(
		'replays the frozen unresolved mixture pantry through the saved profile proxy',
		async () => {
			useActualAuthBoundary()
			const ai = process.env.COOK_NOW_C3_AI_CHECKOUT
			if (!ai)
				throw new Error(
					'Missing AI checkout; use the documented examiner command.',
				)
			const portable = process.env.COOK_NOW_C3_PORTABLE === '1'
			process.env.AI_RATE_LIMIT_SUBJECT_SECRET =
				'synthetic-l02-rate-limit-signing-value'
			process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET =
				'synthetic-l02-rate-limit-pseudonym-value'
			const actual = jest.requireActual<typeof rateLimitSubject>(
				'@/lib/ai-rate-limit-subject',
			)
			jest
				.mocked(rateLimitSubject.createAiRateLimitSubject)
				.mockImplementation(actual.createAiRateLimitSubject)
			jest
				.mocked(rateLimitSubject.isAiRateLimitSubjectSecretConfigured)
				.mockImplementation(actual.isAiRateLimitSubjectSecretConfigured)
			const persisted = JSON.parse(
				readFileSync(
					portable
						? resolve('scripts/fixtures/c3-examiner-accounts.json')
						: process.env.COOK_NOW_PROXY_PERSISTED_SETTINGS!,
					'utf8',
				),
			)
			const pantry = [
				'rice milk',
				'soy milk',
				'waffle beverage blend',
				'vanilla extract',
				'maple syrup',
			]
			const tested = [
				[
					'unavailable',
					'settings-only',
					['rice milk', 'soy milk', 'vanilla extract'],
				],
				['allergy', 'settings-only', ['rice milk', 'soy milk']],
				['unavailable', 'removed', pantry],
			] as const
			const results: unknown[] = []
			const wireReceipts: unknown[] = []
			let bridgeFailure: string | undefined
			let account: string
			let flags: string[]
			let aiRequests = 0
			const profileReads: string[] = []
			const settingsReads: string[] = []
			const unexpectedEndpoints: string[] = []
			jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
				const endpoint = String(url)
				const headers = new Headers(init?.headers)
				const saved = persisted[`proxy-${account}`]
				if (
					endpoint === 'http://backend.internal:8080/api/v1/auth/me' ||
					endpoint ===
						'http://backend.internal:8080/api/v1/auth/settings/cooking'
				) {
					expect(headers.get('authorization')).toBe(`Bearer ${account}`)
					expect(init?.cache).toBe('no-store')
					const seen = endpoint.endsWith('/auth/me')
						? profileReads
						: settingsReads
					seen.push(account)
					return Response.json(
						endpoint.endsWith('/auth/me')
							? { data: { userId: account, allergenFlags: saved.profileFlags } }
							: saved.settings,
					)
				}
				if (
					endpoint !== 'http://ai.internal:8000/api/v1/suggest_substitutions'
				) {
					unexpectedEndpoints.push(endpoint)
					throw new Error('Unexpected fixture endpoint')
				}
				aiRequests++
				const child = spawnSync(
					'python',
					[resolve('scripts/l02-proxy-filter-offline.py')],
					{
						cwd: ai,
						env: { ...process.env, PYTHONPATH: ai },
						input: JSON.stringify({
							body: init?.body,
							headers: Object.fromEntries(headers),
						}),
						encoding: 'utf8',
						timeout: 55_000,
					},
				)
				if (child.status !== 0) {
					bridgeFailure = (child.stderr || String(child.error)).slice(-2200)
					throw new Error('Offline bridge failed')
				}
				const line = child.stdout
					.split(/\r?\n/)
					.find(row => row.startsWith('L02_BRIDGE='))
				expect(line).toBeDefined()
				const receipt = JSON.parse(line!.slice('L02_BRIDGE='.length))
				wireReceipts.push(receipt.filter)
				results.push(receipt.filter.after)
				return Response.json(receipt.response, { status: receipt.status })
			})
			const runs: ReadonlyArray<readonly [string, string, readonly string[]]> =
				portable ? [...tested, ['unavailable', 'unknown', []] as const] : tested
			for (const [reason, actor] of runs) {
				account = actor
				flags = actor === 'settings-only' ? ['custom:maple'] : []
				const previousAiRequests = aiRequests
				const res = await POST(
					request(
						'suggest_substitutions',
						'POST',
						JSON.stringify({
							ingredient: 'milk',
							reason,
							recipe_context: 'Waffle batter. Nothing has been added yet.',
							current_step: 'Whisk the milk into the waffle batter.',
							ingredient_action_state: 'unfinished',
							confirmed_available: pantry,
							allergen_flags: [],
						}),
						{
							Authorization: `Bearer ${actor}`,
							'X-ChefKix-Allergen-Flags': '["soy"]',
						},
					),
					context(['suggest_substitutions']),
				)
				if (actor === 'unknown') {
					expect(res.status).toBe(503)
					expect(aiRequests).toBe(previousAiRequests)
					continue
				}
				expect(bridgeFailure).toBeUndefined()
				expect(res.status).toBe(200)
				expect(wireReceipts.at(-1)).toMatchObject({
					before: pantry,
					wireFlags: flags,
					flags: flags.length ? flags : null,
				})
				const response = await res.json()
				expect(
					response.data.substitutions.map(
						(candidate: { name: string }) => candidate.name,
					),
				).toEqual(results.at(-1))
			}
			expect(aiRequests).toBe(tested.length)
			expect(unexpectedEndpoints).toEqual([])
			expect(profileReads).toEqual(runs.map(([, actor]) => actor))
			expect(settingsReads).toEqual(runs.map(([, actor]) => actor))
			expect(results).toEqual(tested.map(([, , expected]) => expected))
		},
		180_000,
	)

	it('binds context AI suggestions to the persisted allergy and dietary profile', async () => {
		useActualAuthBoundary()
		const upstream = jest.spyOn(global, 'fetch')
			.mockResolvedValueOnce(Response.json({data: {userId: 'cook', allergenFlags: ['milk']}}))
			.mockResolvedValueOnce(Response.json({success: true, data: {allergies: ['soybeans'], dietaryRestrictions: ['vegan']}}))
			.mockResolvedValueOnce(Response.json({success: true, data: {substitutions: [], provenance: 'ai_context_estimate_v1'}}))
		const result = await POST(request('suggest_substitutions', 'POST', JSON.stringify({
			discovery_mode: 'cook_context', ingredient: 'butter', reason: 'unavailable',
			current_step: 'Mix butter into batter.', recipe_context: 'Banana bread',
			pantry_context: 'I have coconut oil.', cook_state: 'Nothing added.', allergen_flags: [], dietary_tags: [],
		})), context(['suggest_substitutions']))
		expect(result.status).toBe(200)
		expect(upstream).toHaveBeenCalledTimes(3)
		const forwarded = JSON.parse(String(upstream.mock.calls[2][1]?.body))
		expect(forwarded.allergen_flags).toEqual(['milk', 'soybeans'])
		expect(forwarded.dietary_tags).toEqual(['vegan'])
	})

	it('withholds context AI when saved allergy settings cannot be read', async () => {
		useActualAuthBoundary()
		const upstream = jest.spyOn(global, 'fetch')
			.mockResolvedValueOnce(Response.json({data: {userId: 'cook', allergenFlags: ['milk']}}))
			.mockResolvedValueOnce(Response.json({success: false}, {status: 503}))
		const result = await POST(request('suggest_substitutions', 'POST', JSON.stringify({
			discovery_mode: 'cook_context', ingredient: 'butter', reason: 'unavailable',
			current_step: 'Mix butter.', recipe_context: 'Bread', pantry_context: 'Oil', cook_state: 'Not added.',
		})), context(['suggest_substitutions']))
		expect(result.status).toBe(503)
		expect(upstream).toHaveBeenCalledTimes(2)
	})

	it.each(['allergy', 'diet'] as const)(
		'binds confirmed pantry %s to same-account persisted settings',
		async lane => {
			useActualAuthBoundary()
			const path = process.env.COOK_NOW_PROXY_PERSISTED_SETTINGS
			const persisted = path
				? JSON.parse(readFileSync(path, 'utf8'))
				: undefined
			const aiCheckout = process.env.COOK_NOW_L02_AI_CHECKOUT
			const filterReceipts: unknown[] = []
			if (aiCheckout) {
				expect(path).toBeTruthy()
				const revision = (ref: string) =>
					execFileSync('git', ['-C', aiCheckout, 'rev-parse', ref], {
						encoding: 'utf8',
					}).trim()
				expect(revision('HEAD')).toBe(process.env.COOK_NOW_L02_AI_SHA)
				expect(
					execFileSync('git', ['-C', aiCheckout, 'status', '--porcelain'], {
						encoding: 'utf8',
					}),
				).toBe('')
				process.env.AI_RATE_LIMIT_SUBJECT_SECRET =
					'synthetic-l02-rate-limit-signing-value'
				process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET =
					'synthetic-l02-rate-limit-pseudonym-value'
				const actual = jest.requireActual<typeof rateLimitSubject>(
					'@/lib/ai-rate-limit-subject',
				)
				jest
					.mocked(rateLimitSubject.createAiRateLimitSubject)
					.mockImplementation(actual.createAiRateLimitSubject)
				jest
					.mocked(rateLimitSubject.isAiRateLimitSubjectSecretConfigured)
					.mockImplementation(actual.isAiRateLimitSubjectSecretConfigured)
			}
			const allergyAccounts = {
				'settings-only': { profile: [], flags: ['custom:maple'], status: 200 },
				'profile-only': {
					profile: ['custom:maple syrup'],
					flags: ['custom:maple syrup'],
					status: 200,
				},
				removed: { profile: [], flags: [], status: 200 },
				unknown: { profile: [], flags: null, status: 503 },
			}
			const dietAccounts = {
				vegetarian: { profile: [], flags: [], status: 200 },
				'vegetarian-maple': { profile: [], flags: [], status: 200 },
				no_pork: { profile: [], flags: [], status: 200 },
				unsupported: { profile: [], flags: [], status: 200 },
				missing: { profile: [], flags: [], status: 503 },
				removed: { profile: [], flags: [], status: 200 },
				'vegetarian-oil': { profile: [], flags: [], status: 200 },
				'no_pork-oil': { profile: [], flags: [], status: 200 },
			}
			const accounts: Record<
				string,
				{ profile: string[]; flags: string[] | null; status: number }
			> = lane === 'diet' ? dietAccounts : allergyAccounts
			const forwarded: unknown[] = []
			const observedSettings: string[] = []
			const dietOutcomes: unknown[] = []
			const namedOilPantries: string[][] = []
			const upstream = jest
				.spyOn(global, 'fetch')
				.mockImplementation(async (url, init) => {
					const headers = new Headers(init?.headers)
					const endpoint = String(url)
					if (
						endpoint.endsWith('/auth/me') ||
						endpoint.endsWith('/auth/settings/cooking')
					) {
						const id = headers
							.get('authorization')
							?.replace('Bearer ', '') as keyof typeof accounts
						const actor = accounts[id]
						expect(actor).toBeDefined()
						expect(init?.cache).toBe('no-store')
						const saved =
							lane === 'diet'
								? {
										settings:
											persisted?.[
												id === 'vegetarian-maple'
													? 'vegetarian'
													: id.replace(/-oil$/, '')
											],
									}
								: persisted?.[`proxy-${id}`]
						if (path && id !== 'unsupported' && id !== 'missing')
							expect(saved?.settings?.success).toBe(true)
						if (endpoint.endsWith('/auth/me')) {
							return Response.json({
								data: {
									userId: id,
									allergenFlags: saved?.profileFlags ?? actor.profile,
								},
							})
						}
						observedSettings.push(id)
						return Response.json(
							saved?.settings ?? {
								success: true,
								data: {
									allergies: actor.flags,
									...(id === 'missing'
										? {}
										: {
												dietaryRestrictions:
													lane === 'diet' && id !== 'removed'
														? [
																id === 'vegetarian-maple'
																	? 'vegetarian'
																	: id.replace(/-oil$/, ''),
															]
														: [],
											}),
								},
							},
						)
					}
					expect(endpoint).toBe(
						'http://ai.internal:8000/api/v1/suggest_substitutions',
					)
					expect(headers.get('authorization')).toBeNull()
					const body = JSON.parse(String(init?.body))
					const oil = (body.confirmed_available as string[]).find(name =>
						name.startsWith('Virgin '),
					)
					if (oil) namedOilPantries.push(body.confirmed_available)
					forwarded.push({
						flags: body.allergen_flags,
						header: headers.get('x-chefkix-allergen-flags'),
					})
					if (aiCheckout) {
						const probe = spawnSync(
							'python',
							[resolve('scripts/l02-proxy-filter-offline.py')],
							{
								input: JSON.stringify({
									headers: Object.fromEntries(headers),
									body: init?.body,
								}),
								encoding: 'utf8',
								timeout: 55_000,
								cwd: aiCheckout,
								env: {
									...process.env,
									PYTHONPATH: aiCheckout,
									PYTHONDONTWRITEBYTECODE: '1',
								},
							},
						)
						if (probe.status !== 0)
							throw new Error(
								probe.error?.message ?? probe.stdout + probe.stderr,
							)
						const line = probe.stdout
							.split(/\r?\n/)
							.find(value => value.startsWith('L02_BRIDGE='))
						if (!line) throw new Error('Missing offline filter receipt')
						const result = JSON.parse(line.slice('L02_BRIDGE='.length))
						filterReceipts.push({
							...result.filter,
							disposition: result.response.data?.suggestionDisposition ?? null,
						})
						return Response.json(result.response, { status: result.status })
					}
					return Response.json(
						oil
							? {
									success: true,
									data: {
										originalIngredient: body.ingredient,
										reason: body.reason,
										currentStepGrounded: true,
										currentStepTechniquePolicy: 'egg-white-peaks-exact-fats-v1',
										substitutions: [
											{
												name: oil,
												notes: 'Unverified instruction',
												ratio: '2:1',
												allergenSafe: true,
											},
											{ name: 'Lard' },
											{ name: 'Unknown cooking fat' },
											{
												name:
													oil === 'Virgin coconut oil'
														? 'Virgin sunflower oil'
														: 'Virgin coconut oil',
											},
										],
									},
								}
							: { success: true },
					)
				})
			for (const id of Object.keys(accounts) as (keyof typeof accounts)[]) {
				const lard = lane === 'diet' && id !== 'vegetarian-maple'
				const oil =
					id === 'vegetarian-oil'
						? 'Virgin coconut oil'
						: id === 'no_pork-oil'
							? 'Virgin sunflower oil'
							: null
				const transfer = oil === 'Virgin sunflower oil'
				const response = await POST(
					request(
						'suggest_substitutions',
						'POST',
						JSON.stringify({
							ingredient: transfer ? 'Butter' : lard ? 'Oil' : 'Honey',
							reason: 'unavailable',
							ingredient_action_state: 'unfinished',
							confirmed_available: oil
								? [
										'Lard',
										oil,
										'Unknown cooking fat',
										'Virgin coconut oil blend',
									]
								: [lard ? 'Lard' : 'Maple syrup'],
							current_step: transfer
								? 'Stir the melted butter into the batter.'
								: lard
									? 'Fry the garlic in oil.'
									: 'Add the honey to the oats.',
							recipe_context: transfer
								? 'Cornbread. Nothing has been added yet.'
								: lard
									? 'Garlic Fried Rice. Nothing has been added yet.'
									: 'Overnight Oats. Nothing has been added yet.',
							allergen_flags: ['soy'],
							dietary_tags: [],
						}),
						{
							Authorization: `Bearer ${id}`,
							'X-ChefKix-Allergen-Flags': '["tree_nuts"]',
						},
					),
					context(['suggest_substitutions']),
				)
				if (id === 'settings-only') {
					expect(forwarded).toEqual([{ flags: ['custom:maple'], header: null }])
				}
				if (lane === 'diet') {
					const data = (await response.json()).data
					if (oil) {
						expect(data?.savedDietOriginScope).toBe('codex_named_oil')
						expect(data?.substitutions).toEqual([
							{
								name: oil,
								notes: '',
								ratio: null,
								confidenceScore: null,
								source: 'llm',
							},
						])
					}
					dietOutcomes.push([
						id,
						response.status,
						data?.suggestionDisposition ?? null,
						data?.suggestionAbstentionReason ?? null,
						(data?.substitutions ?? []).map(
							(row: { name: string }) => row.name,
						),
					])
				} else expect(response.status).toBe(accounts[id].status)
			}
			expect(observedSettings).toEqual(Object.keys(accounts))
			if (lane === 'diet') {
				expect(dietOutcomes).toEqual([
					['vegetarian', 200, 'abstain', 'saved_diet_unverified', []],
					['vegetarian-maple', 200, 'abstain', 'saved_diet_unverified', []],
					['no_pork', 200, 'abstain', 'saved_diet_unverified', []],
					['unsupported', 200, 'abstain', 'saved_diet_unverified', []],
					['missing', 503, null, null, []],
					['removed', 200, null, null, aiCheckout ? ['Lard'] : []],
					['vegetarian-oil', 200, null, null, ['Virgin coconut oil']],
					['no_pork-oil', 200, null, null, ['Virgin sunflower oil']],
				])
				expect(namedOilPantries).toEqual([
					['Virgin coconut oil'],
					['Virgin sunflower oil'],
				])
				expect(forwarded).toEqual(
					Array.from({ length: 3 }, () => ({ flags: [], header: null })),
				)
				expect(upstream).toHaveBeenCalledTimes(19)
				if (aiCheckout)
					expect(filterReceipts).toEqual([
						{
							wireFlags: [],
							flags: null,
							before: ['Lard'],
							after: ['Lard'],
							disposition: null,
						},
						{
							wireFlags: [],
							flags: null,
							before: ['Virgin coconut oil'],
							after: ['Virgin coconut oil'],
							disposition: null,
						},
						{
							wireFlags: [],
							flags: null,
							before: ['Virgin sunflower oil'],
							after: ['Virgin sunflower oil'],
							disposition: null,
						},
					])
				return
			}
			expect(forwarded).toEqual([
				{ flags: ['custom:maple'], header: null },
				{ flags: ['custom:maple syrup'], header: null },
				{ flags: [], header: null },
			])
			expect(upstream).toHaveBeenCalledTimes(11)
			if (aiCheckout)
				expect(filterReceipts).toEqual([
					{
						wireFlags: ['custom:maple'],
						flags: ['custom:maple'],
						before: ['Maple syrup'],
						after: [],
						disposition: 'withheld',
					},
					{
						wireFlags: ['custom:maple syrup'],
						flags: ['custom:maple syrup'],
						before: ['Maple syrup'],
						after: [],
						disposition: 'withheld',
					},
					{
						wireFlags: [],
						flags: null,
						before: ['Maple syrup'],
						after: ['Maple syrup'],
						disposition: null,
					},
				])
		},
		175_000,
	)

	it('stops a fully added ingredient before forwarding to AI', async () => {
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({
					ingredient: 'milk',
					reason: 'unavailable',
					ingredient_action_state: 'fully_added',
					confirmed_available: ['soy milk'],
				}),
			),
			context(['suggest_substitutions']),
		)
		expect(response.status).toBe(409)
		expect(upstream).not.toHaveBeenCalled()
	})

	const techniqueCheckout = process.env.COOK_NOW_TECHNIQUE_AI_CHECKOUT
	;(techniqueCheckout ? it : it.skip)(
		'replays frozen named-oil peak boundaries through actual proxy and ASGI',
		async () => {
			const aiRoot = resolve(techniqueCheckout!)
			const git = (...args: string[]) =>
				execFileSync('git', ['-C', aiRoot, ...args], {
					encoding: 'utf8',
				}).trim()
			expect(git('rev-parse', 'HEAD')).toBe(
				process.env.COOK_NOW_TECHNIQUE_AI_SHA,
			)
			expect(git('status', '--porcelain')).toBe('')
			const path = process.env.COOK_NOW_PROXY_PERSISTED_SETTINGS
			expect(path).toBeTruthy()
			const persisted = JSON.parse(readFileSync(path!, 'utf8'))
			const planBytes = readFileSync(
				resolve('scripts/fixtures/named-oil-peaks-v1.json'),
			)
			expect(
				createHash('sha256')
					.update(planBytes.toString('utf8').replace(/\r\n/g, '\n'))
					.digest('hex'),
			).toBe('95cc930b53a485ebe4da2f3eb2528177aa040f1b4e47669b57590530d401e386')
			const plan = JSON.parse(planBytes.toString('utf8'))
			process.env.AI_RATE_LIMIT_SUBJECT_SECRET =
				'synthetic-l02-rate-limit-signing-value'
			process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET =
				'synthetic-l02-rate-limit-pseudonym-value'
			const actual = jest.requireActual<typeof rateLimitSubject>(
				'@/lib/ai-rate-limit-subject',
			)
			jest
				.mocked(rateLimitSubject.createAiRateLimitSubject)
				.mockImplementation(actual.createAiRateLimitSubject)
			jest
				.mocked(rateLimitSubject.isAiRateLimitSubjectSecretConfigured)
				.mockImplementation(actual.isAiRateLimitSubjectSecretConfigured)
			useActualAuthBoundary()
			const asgi: unknown[] = []
			const shown: unknown[] = []
			const expected = plan.cases.map(
				(item: { id: string; expected: string[] }) => [item.id, item.expected],
			)
			const spy = jest
				.spyOn(global, 'fetch')
				.mockImplementation(async (url, init) => {
					const headers = new Headers(init?.headers)
					const endpoint = String(url)
					if (endpoint.endsWith('/auth/me'))
						return Response.json({
							data: { userId: headers.get('authorization'), allergenFlags: [] },
						})
					if (endpoint.endsWith('/auth/settings/cooking')) {
						const actor =
							headers.get('authorization')?.replace('Bearer ', '') ?? ''
						return Response.json(persisted[actor])
					}
					expect(endpoint).toBe(
						'http://ai.internal:8000/api/v1/suggest_substitutions',
					)
					expect(headers.get('x-chefkix-allergen-flags')).toBeNull()
					const probe = spawnSync(
						'python',
						[resolve('scripts/l02-proxy-filter-offline.py')],
						{
							input: JSON.stringify({
								headers: Object.fromEntries(headers),
								body: init?.body,
							}),
							encoding: 'utf8',
							timeout: 55_000,
							cwd: aiRoot,
							env: {
								...process.env,
								PYTHONPATH: aiRoot,
								PYTHONDONTWRITEBYTECODE: '1',
							},
						},
					)
					if (probe.status !== 0)
						throw new Error(probe.error?.message ?? probe.stdout + probe.stderr)
					const line = probe.stdout
						.split(/\r?\n/)
						.find(value => value.startsWith('L02_BRIDGE='))
					if (!line) throw new Error('Missing offline result')
					const result = JSON.parse(line.slice('L02_BRIDGE='.length))
					asgi.push([
						result.filter.before,
						result.filter.after,
						result.response.data?.suggestionWithheldReasons ?? [],
					])
					return Response.json(result.response, { status: result.status })
				})
			for (const item of plan.cases) {
				const result = await POST(
					request(
						'suggest_substitutions',
						'POST',
						JSON.stringify({
							ingredient: item.ingredient,
							reason: 'unavailable',
							ingredient_action_state: 'unfinished',
							current_step: item.step,
							recipe_context: 'Technique fixture. Nothing has been added yet.',
							confirmed_available: [item.pantry],
							allergen_flags: ['soy'],
							dietary_tags: [],
						}),
						{
							Authorization: `Bearer ${item.settings}`,
							'X-ChefKix-Allergen-Flags': '["tree_nuts"]',
						},
					),
					context(['suggest_substitutions']),
				)
				expect(result.status).toBe(200)
				const body = await result.json()
				shown.push([
					item.id,
					body.data.substitutions.map((row: { name: string }) => row.name),
				])
			}
			expect(shown).toEqual(expected)
			expect(asgi).toEqual([
				[['Virgin sunflower oil'], ['Virgin sunflower oil'], []],
				[[], [], ['source_defined_technique_conflict']],
				[[], [], ['source_defined_technique_conflict']],
				[[], [], []],
			])
			expect(spy).toHaveBeenCalledTimes(12)
		},
		230_000,
	)

	it.each([
		{
			name: 'unsupported joint diet',
			diet: ['vegetarian', 'halal'],
			tries: 2,
			status: 200,
		},
		{ name: 'saved allergy', allergy: ['milk'], tries: 2, status: 200 },
		{
			name: 'unknown form',
			pantry: ['Coconut oil', 'Virgin coconut oil blend'],
			tries: 2,
			status: 200,
		},
		{ name: 'missing action state', action: null, tries: 2, status: 200 },
		{ name: 'missing step', step: '', tries: 2, status: 200 },
		{ name: 'stale response identity', stale: true, tries: 3, status: 503 },
		{
			name: 'old AI without technique capability',
			legacy: true,
			tries: 3,
			status: 503,
		},
		{
			name: 'non-OK success-shaped response',
			upstream: 502,
			tries: 3,
			status: 503,
		},
	])('does not surface a scoped candidate for $name', async fixture => {
		useActualAuthBoundary()
		const spy = jest
			.spyOn(global, 'fetch')
			.mockResolvedValueOnce(
				Response.json({ data: { userId: 'cook', allergenFlags: [] } }),
			)
			.mockResolvedValueOnce(
				Response.json({
					success: true,
					data: {
						allergies: fixture.allergy ?? [],
						dietaryRestrictions: fixture.diet ?? ['vegetarian'],
					},
				}),
			)
			.mockResolvedValueOnce(
				Response.json(
					{
						success: true,
						data: {
							originalIngredient: fixture.stale ? 'Butter' : 'Oil',
							reason: 'unavailable',
							currentStepGrounded: true,
							...(!fixture.legacy && {
								currentStepTechniquePolicy: 'egg-white-peaks-exact-fats-v1',
							}),
							substitutions: [{ name: 'Virgin coconut oil' }],
						},
					},
					{ status: fixture.upstream ?? 200 },
				),
			)
		const result = await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({
					ingredient: 'Oil',
					reason: 'unavailable',
					ingredient_action_state:
						fixture.action === null ? undefined : 'unfinished',
					current_step: fixture.step ?? 'Fry the garlic in oil.',
					confirmed_available: fixture.pantry ?? ['Virgin coconut oil'],
				}),
			),
			context(['suggest_substitutions']),
		)
		expect(result.status).toBe(fixture.status)
		expect(spy).toHaveBeenCalledTimes(fixture.tries)
		const body = await result.json()
		expect(body.data?.substitutions ?? []).toEqual([])
		expect(body.data?.savedDietOriginScope).toBeUndefined()
	})

	it('binds the Cook Now request to the authenticated account profile, not stale browser flags', async () => {
		useActualAuthBoundary()
		const sent: { flags: string[]; header: string | null }[] = []
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockImplementation(async (url, init) => {
				const headers = new Headers(init?.headers)
				if (String(url).endsWith('/auth/me')) {
					const account = headers.get('authorization')
					if (account === 'Bearer first-account') {
						return Response.json({
							data: { userId: 'first', allergenFlags: ['milk'] },
						})
					}
					if (account === 'Bearer second-account') {
						return Response.json({
							data: { userId: 'second', allergenFlags: [] },
						})
					}
					throw new Error('unexpected account')
				}
				if (String(url).endsWith('/auth/settings/cooking')) {
					return Response.json({
						success: true,
						data: { allergies: [], dietaryRestrictions: [] },
					})
				}
				sent.push({
					flags: JSON.parse(String(init?.body)).allergen_flags,
					header: headers.get('x-chefkix-allergen-flags'),
				})
				return Response.json({ success: true })
			})
		for (const account of ['first-account', 'second-account']) {
			expect(
				(await POST(cookRequest(account), context(['suggest_substitutions'])))
					.status,
			).toBe(200)
		}
		expect(sent).toEqual([
			{ flags: ['milk'], header: null },
			{ flags: [], header: null },
		])
		expect(upstream).toHaveBeenCalledTimes(6)
	})

	it('re-reads a changed saved allergen profile on consecutive requests for one account', async () => {
		useActualAuthBoundary()
		let savedProfileFlags = ['milk']
		const sent: { flags: string[]; header: string | null }[] = []
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockImplementation(async (url, init) => {
				const endpoint = String(url)
				if (endpoint.endsWith('/auth/me'))
					return Response.json({
						data: { userId: 'same-account', allergenFlags: savedProfileFlags },
					})
				if (endpoint.endsWith('/auth/settings/cooking'))
					return Response.json({
						success: true,
						data: { allergies: [], dietaryRestrictions: [] },
					})
				sent.push({
					flags: JSON.parse(String(init?.body)).allergen_flags,
					header: new Headers(init?.headers).get('x-chefkix-allergen-flags'),
				})
				return Response.json({ success: true })
			})

		const first = await POST(
			cookRequest('same-account'),
			context(['suggest_substitutions']),
		)
		expect(first.status).toBe(200)

		// The saved profile changes between requests; the browser header stays stale.
		savedProfileFlags = []
		const second = await POST(
			cookRequest('same-account'),
			context(['suggest_substitutions']),
		)
		expect(second.status).toBe(200)
		expect(sent).toEqual([
			{ flags: ['milk'], header: null },
			{ flags: [], header: null },
		])
		expect(upstream).toHaveBeenCalledTimes(6)
	})

	it.each([
		[200, { data: { userId: 'first' } }],
		[200, { data: { userId: 'first', allergenFlags: ['milk', null] } }],
		[503, {}],
	])(
		'does not send an AI request without a valid saved profile (%s)',
		async (status, profile) => {
			useActualAuthBoundary()
			const upstream = jest
				.spyOn(global, 'fetch')
				.mockResolvedValue(Response.json(profile, { status }))
			expect(
				(
					await POST(
						cookRequest('first-account'),
						context(['suggest_substitutions']),
					)
				).status,
			).toBe(503)
			expect(upstream).toHaveBeenCalledTimes(1)
		},
	)

	it('does not send AI work while the authenticated profile lookup is still pending', async () => {
		useActualAuthBoundary()
		let resolveProfile!: (response: Response) => void
		let started!: () => void
		const profileStarted = new Promise<void>(resolve => {
			started = resolve
		})
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockImplementationOnce(() => {
				started()
				return new Promise(resolve => {
					resolveProfile = resolve
				})
			})
			.mockResolvedValueOnce(
				Response.json({
					success: true,
					data: { allergies: [], dietaryRestrictions: [] },
				}),
			)
			.mockResolvedValueOnce(Response.json({ success: true }))
		const pending = POST(
			cookRequest('first-account'),
			context(['suggest_substitutions']),
		)
		await profileStarted
		expect(upstream).toHaveBeenCalledTimes(1)
		resolveProfile(
			Response.json({ data: { userId: 'first', allergenFlags: [] } }),
		)
		expect((await pending).status).toBe(200)
		expect(upstream).toHaveBeenCalledTimes(3)
	})

	it.each([
		[503, { success: false }],
		[
			200,
			{
				success: true,
				data: { dietaryRestrictions: [], allergies: ['custom:maple', null] },
			},
		],
		[
			200,
			{ success: true, data: { dietaryRestrictions: [], allergies: [' '] } },
		],
		[
			200,
			{
				success: true,
				data: { dietaryRestrictions: ['vegetarian', null], allergies: [] },
			},
		],
		[
			200,
			{
				success: true,
				data: {
					dietaryRestrictions: [],
					allergies: Array.from(
						{ length: 100 },
						(_, index) => `custom:fixture-${index}`,
					),
				},
			},
		],
	] as const)(
		'does not forward invalid or oversized consolidated flags (%s)',
		async (status, payload) => {
			useActualAuthBoundary()
			const fetchMock = jest
				.spyOn(global, 'fetch')
				.mockResolvedValueOnce(
					Response.json({ data: { userId: 'first', allergenFlags: ['milk'] } }),
				)
				.mockResolvedValueOnce(Response.json(payload, { status }))
			const response = await POST(
				cookRequest('first-account'),
				context(['suggest_substitutions']),
			)
			expect(response.status).toBe(503)
			expect(fetchMock).toHaveBeenCalledTimes(2)
		},
	)

	it('does not use cooking settings for a legacy substitution without confirmed pantry', async () => {
		useActualAuthBoundary()
		const fetchMock = jest
			.spyOn(global, 'fetch')
			.mockResolvedValueOnce(Response.json({ data: { userId: 'first' } }))
			.mockResolvedValueOnce(Response.json({ success: true }))
		const response = await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'oil', reason: 'unavailable' }),
			),
			context(['suggest_substitutions']),
		)
		expect(response.status).toBe(200)
		expect(fetchMock).toHaveBeenCalledTimes(2)
		expect(fetchMock.mock.calls[1]?.[0]).toBe(
			'http://ai.internal:8000/api/v1/suggest_substitutions',
		)
	})

	const aiCheckout = process.env.CHEFKIX_L02_AI_CHECKOUT
	const bridge = aiCheckout ? it : it.skip
	bridge(
		'bridges Cook Now wire bytes to the real ASGI policy on a fixed identical candidate',
		async () => {
			const aiRoot = resolve(aiCheckout!)
			const signingSecret = 'synthetic-l02-rate-limit-signing-value'
			const pseudonymSecret = 'synthetic-l02-rate-limit-pseudonym-value'
			const git = (...args: string[]) =>
				execFileSync('git', ['-C', aiRoot, ...args], {
					encoding: 'utf8',
				}).trim()
			expect(git('rev-parse', 'HEAD')).toBe(
				'079f6d659dc84ac28dabc2ea770361bf7a07a769',
			)
			expect(git('status', '--porcelain')).toBe('')
			process.env.AI_RATE_LIMIT_SUBJECT_SECRET = signingSecret
			process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET = pseudonymSecret
			useActualAuthBoundary()
			const actualRateLimit = jest.requireActual<typeof rateLimitSubject>(
				'@/lib/ai-rate-limit-subject',
			)
			jest
				.mocked(rateLimitSubject.createAiRateLimitSubject)
				.mockImplementation(actualRateLimit.createAiRateLimitSubject)
			jest
				.mocked(rateLimitSubject.isAiRateLimitSubjectSecretConfigured)
				.mockImplementation(
					actualRateLimit.isAiRateLimitSubjectSecretConfigured,
				)
			const decisions: unknown[] = []
			const failures: string[] = []
			const contextValue =
				'Recipe: Sauce\nCook-reported bowl or pan state: Nothing has been added yet.'
			jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
				const headers = new Headers(init?.headers)
				if (String(url).endsWith('/auth/me')) {
					const authenticated =
						headers.get('authorization') === 'Bearer milk-account'
					return Response.json({
						data: {
							userId: authenticated ? 'milk-account' : 'ordinary-account',
							allergenFlags: authenticated ? ['milk'] : [],
						},
					})
				}
				if (String(url).endsWith('/auth/settings/cooking')) {
					return Response.json({
						success: true,
						data: { allergies: [], dietaryRestrictions: [] },
					})
				}
				expect(String(url)).toBe(
					'http://ai.internal:8000/api/v1/suggest_substitutions',
				)
				const result = spawnSync(
					'python',
					[resolve('scripts/l02-proxy-filter-offline.py')],
					{
						input: JSON.stringify({
							headers: Object.fromEntries(headers),
							body: init?.body,
						}),
						encoding: 'utf8',
						timeout: 55_000,
						cwd: aiRoot,
						env: {
							...process.env,
							PYTHONPATH: aiRoot,
							PYTHONDONTWRITEBYTECODE: '1',
						},
					},
				)
				if (result.status !== 0) {
					failures.push(result.error?.message ?? result.stdout + result.stderr)
					return Response.json(
						{ error: 'local ASGI diagnostic failed' },
						{ status: 502 },
					)
				}
				const bridgeLine = result.stdout
					.split(/\r?\n/)
					.find(line => line.startsWith('L02_BRIDGE='))
				if (!bridgeLine) throw new Error(result.stdout)
				const bridge = JSON.parse(bridgeLine.substring('L02_BRIDGE='.length))
				decisions.push(bridge.filter)
				return Response.json(bridge.response, { status: bridge.status })
			})
			const responses = []
			for (const token of ['milk-account', 'ordinary-account']) {
				const rawBody = JSON.stringify({
					ingredient: 'milk powder',
					reason: 'unavailable',
					recipe_context: contextValue,
					current_step: 'Whisk the milk powder into the sauce.',
					confirmed_available: ['sodium caseinate'],
					allergen_flags: ['soy'],
				})
				const result = await POST(
					request('suggest_substitutions', 'POST', rawBody, {
						Authorization: `Bearer ${token}`,
						'X-ChefKix-Allergen-Flags': '["tree_nuts"]',
					}),
					context(['suggest_substitutions']),
				)
				expect(failures).toEqual([])
				expect(result.status).toBe(200)
				responses.push((await result.json()).data)
			}
			expect(decisions).toEqual([
				{
					wireFlags: ['milk'],
					flags: ['milk'],
					before: ['sodium caseinate'],
					after: [],
				},
				{
					wireFlags: [],
					flags: null,
					before: ['sodium caseinate'],
					after: ['sodium caseinate'],
				},
			])
			expect(responses[0]).toMatchObject({
				currentStepGrounded: true,
				substitutions: [],
				suggestionDisposition: 'withheld',
				suggestionWithheldCount: 1,
				suggestionWithheldReasons: ['bounded_ingredient_policy'],
			})
			expect(responses[1].substitutions).toMatchObject([
				{ name: 'sodium caseinate' },
			])
		},
		115_000,
	)

	it('rejects other GET paths before authentication', async () => {
		const response = await GET(
			request('copilot/query'),
			context(['copilot', 'query']),
		)
		expect(response.status).toBe(404)
		expect(authenticateAiProxyCaller).not.toHaveBeenCalled()
	})

	it('rejects a profile path that escapes its single ingredient segment', async () => {
		const response = await GET(
			request('compound/profile/butter'),
			context(['compound', 'profile', '../admin']),
		)
		expect(response.status).toBe(404)
		expect(authenticateAiProxyCaller).not.toHaveBeenCalled()
	})

	it('requires caller authentication before proxying compound profiles', async () => {
		jest.mocked(authenticateAiProxyCaller).mockResolvedValueOnce({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const upstream = jest.spyOn(global, 'fetch')
		const response = await GET(
			request('compound/profile/butter'),
			context(['compound', 'profile', 'butter']),
		)
		expect(response.status).toBe(401)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('proxies authenticated compound profiles without leaking the service key', async () => {
		const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(
			new Response('{"is_grounded":true,"compounds":[]}', {
				status: 200,
				headers: { 'content-type': 'application/json' },
			}),
		)
		const response = await GET(
			request('compound/profile/coconut%20oil'),
			context(['compound', 'profile', 'coconut oil']),
		)
		expect(response.status).toBe(200)
		expect(upstream).toHaveBeenCalledWith(
			'http://ai.internal:8000/api/v1/compound/profile/coconut%20oil',
			expect.objectContaining({
				method: 'GET',
				headers: expect.objectContaining({
					'X-AI-Service-Key': 'server-secret',
					'X-ChefKix-Rate-Limit-Subject': 'subject-123',
				}),
			}),
		)
		expect(response.headers.get('X-AI-Service-Key')).toBeNull()
	})

	it('proxies authenticated pair analysis with its request body', async () => {
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockResolvedValue(
				new Response('{"is_compound_grounded":false}', { status: 200 }),
			)
		const body = JSON.stringify({
			original: 'butter',
			substitute: 'coconut oil',
		})
		const response = await POST(
			request('compound/analyze-pair', 'POST', body),
			context(['compound', 'analyze-pair']),
		)
		expect(response.status).toBe(200)
		expect(upstream).toHaveBeenCalledWith(
			'http://ai.internal:8000/api/v1/compound/analyze-pair',
			expect.objectContaining({ method: 'POST', body }),
		)
	})

	it('keeps the research substitution route disabled without server opt-in', async () => {
		process.env.IRON_CHEF_RESEARCH_API_KEY = 'research-secret'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(503)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('requires the purpose key before proxying an opted-in research request', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(503)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('requires an authenticated caller for the research substitution route', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		jest.mocked(authenticateAiProxyCaller).mockResolvedValueOnce({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(401)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('forwards only the source ingredient with a server-held research credential', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(
			new Response(
				JSON.stringify({
					success: true,
					statusCode: 200,
					message: null,
					data: {
						contractVersion: 'graph-preflight-v2',
						sourceIdentityStatus: 'ambiguous',
						sourceIngredientId: null,
						graphStatus: 'not_evaluated',
						disposition: 'abstain',
						abstentionReason: 'source_identity_ambiguous',
					},
				}),
				{
					status: 200,
					headers: { 'content-type': 'application/json' },
				},
			),
		)
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
				{ 'X-ChefKix-Allergen-Flags': 'peanut' },
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(200)
		const responseBody = await response.text()
		expect(JSON.parse(responseBody)).toMatchObject({
			success: true,
			data: { contractVersion: 'graph-preflight-v2' },
		})
		expect(upstream).toHaveBeenCalledWith(
			'http://ai.internal:8000/api/v1/suggest_substitutions',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ ingredient: 'butter', reason: 'unavailable' }),
				headers: expect.objectContaining({
					'X-AI-Service-Key': 'server-secret',
					'X-Iron-Chef-Research-Key':
						'research-secret-that-is-more-than-thirty-two-characters',
					'X-ChefKix-Rate-Limit-Subject': 'subject-123',
				}),
			}),
		)
		expect(upstream.mock.calls[0][1]?.headers).not.toHaveProperty(
			'X-ChefKix-Allergen-Flags',
		)
		expect(response.headers.get('X-Iron-Chef-Research-Key')).toBeNull()
		expect(responseBody).not.toContain(
			'research-secret-that-is-more-than-thirty-two-characters',
		)
	})

	it('rejects research payloads that contain recipe, session, or profile context', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({
					ingredient: 'butter',
					recipeContext: 'private recipe',
					dietaryTags: ['vegan'],
					sessionId: 'session-1',
				}),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(400)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('rejects an overlong research ingredient before calling the AI service', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'x'.repeat(201) }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(400)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('forwards only bounded opaque AI trace headers from the upstream service', async () => {
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ success: true, data: {} }), {
					status: 200,
					headers: {
						'content-type': 'application/json',
						'x-chefkix-ai-trace': 'opaque_trace_1234567890',
					},
				}),
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ success: true, data: {} }), {
					status: 200,
					headers: {
						'content-type': 'application/json',
						'x-chefkix-ai-trace': 'user-id/private-context',
					},
				}),
			)

		const first = await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'milk', reason: 'unavailable' }),
			),
			context(['suggest_substitutions']),
		)
		const second = await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'milk', reason: 'unavailable' }),
			),
			context(['suggest_substitutions']),
		)

		expect(first.headers.get('X-ChefKix-AI-Trace')).toBe(
			'opaque_trace_1234567890',
		)
		expect(second.headers.get('X-ChefKix-AI-Trace')).toBeNull()
		expect(upstream).toHaveBeenCalledTimes(2)
	})

	it('forwards only the exact screened-pantry fallback opt-in', async () => {
		const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ success: true, data: {} }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			}),
		)

		await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'ground pork', reason: 'unavailable' }),
				{ 'X-ChefKix-Cook-Pantry-Fallback': 'v1' },
			),
			context(['suggest_substitutions']),
		)
		await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'ground pork', reason: 'unavailable' }),
			),
			context(['suggest_substitutions']),
		)
		await POST(
			request(
				'suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'ground pork', reason: 'unavailable' }),
				{ 'X-ChefKix-Cook-Pantry-Fallback': 'v2' },
			),
			context(['suggest_substitutions']),
		)

		expect(upstream).toHaveBeenCalledTimes(3)
		expect(upstream.mock.calls[0][1]?.headers).toMatchObject({
			'X-ChefKix-Cook-Pantry-Fallback': 'v1',
		})
		expect(upstream.mock.calls[1][1]?.headers).not.toHaveProperty(
			'X-ChefKix-Cook-Pantry-Fallback',
		)
		expect(upstream.mock.calls[2][1]?.headers).not.toHaveProperty(
			'X-ChefKix-Cook-Pantry-Fallback',
		)
	})
})
