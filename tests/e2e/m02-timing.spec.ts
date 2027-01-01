import { expect, test } from '@playwright/test'

// The detector and graph are fixtures. This verifies browser instrumentation.
for (const mode of ['single', 'standard'] as const) test(`measures a ${mode} photo through the visible suggestion`, async ({ page, baseURL }) => {
	test.skip(process.env.NEXT_PUBLIC_M02_TIMING_ENABLED !== 'true', 'diagnostics are opt-in')
	const user = { userId: 'm02-timing-test', username: 'timing-test', displayName: 'Timing Test' }
	await page.addInitScript(user => {
		const encode = (value: object) => btoa(JSON.stringify(value))
			.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
		const accessToken = `${encode({ alg: 'none' })}.${encode({ sub: user.userId, exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture`
		localStorage.setItem('auth-storage', JSON.stringify({
			state: { isAuthenticated: true, accessToken, user, isLoading: false, isHydrated: true },
			version: 0,
		}))
		localStorage.setItem('accessToken', accessToken)
	}, user)
	await page.context().addCookies([
		{ name: 'NEXT_LOCALE', value: 'en', url: baseURL! },
		{ name: 'refresh_token', value: 'timing-fixture', url: baseURL!, httpOnly: true, sameSite: 'Strict' },
	])
	await page.routeWebSocket('**/*', socket => socket.close())
	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== new URL(baseURL!).origin) return route.abort('blockedbyclient')
		if (url.pathname === '/api/v1/auth/me')
			return route.fulfill({ json: { success: true, data: user } })
		if (url.pathname === '/api/ingredient-detection')
			return route.fulfill({ json: { success: true, data: { detections: [
				{ id: 'butter', name: 'Butter', confidence: 0.99,
					boundingBox: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
			] } } })
		if (url.pathname === '/api/photo-intelligence/photo-substitutions')
			return route.fulfill({ json: { success: true, data: {
				status: 'recommendations', dishName: '', sourceIngredient: 'Butter',
				allergenConstraints: [], graphScope: 'ingredient_level',
				candidates: [{ alternative: 'Olive oil', context: 'general', ratio: 1, targetResolved: true,
					contextSources: [{ kind: 'SUBSTITUTION_GUIDE', title: 'Fixture pair guide',
						url: 'https://example.org/guide', description: 'Fixture source', descriptionVi: 'Nguồn thử nghiệm' }],
				}],
				withheldCount: 0, blockedCount: 0,
			} } })
		if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: false } })
		return route.continue()
	})
	await page.goto('/scan')
	if (mode === 'single') await page.getByRole('checkbox', { name: 'Scan one ingredient' }).check()
	await page.getByTestId('ingredient-scanner-file-input').setInputFiles({
		name: 'synthetic.png',
		mimeType: 'image/png',
		buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=', 'base64'),
	})
	if (mode === 'single') {
		await page.getByRole('button', { name: 'Confirm Butter and show substitutes' }).click()
	} else {
		await page.getByRole('checkbox', { name: 'Use Butter in recipe search' }).check()
		await page.getByRole('button', { name: 'Find graph options for Butter' }).click()
	}
	await expect(page.getByText('Olive oil', { exact: true }).first()).toBeInViewport()
	await expect.poll(async () => page.evaluate(() =>
		performance.getEntriesByName('m02.scan_to_visible', 'measure').length,
	)).toBe(1)
	const measures = await page.evaluate(() => Object.fromEntries(
		performance.getEntriesByType('measure')
			.filter(entry => entry.name.startsWith('m02.'))
			.map(entry => [entry.name, entry.duration]),
	))
	expect(Object.keys(measures).sort()).toEqual([
		'm02.confirm_to_visible', 'm02.confirmation_wait', 'm02.graph_open_wait',
		'm02.request_to_visible',
		'm02.scan_to_detection', 'm02.scan_to_visible',
	])
	expect(measures['m02.scan_to_visible']).toBeCloseTo(
		measures['m02.scan_to_detection'] + measures['m02.confirmation_wait'] + measures['m02.confirm_to_visible'], 2,
	)
	expect(measures['m02.confirm_to_visible']).toBeCloseTo(
		measures['m02.graph_open_wait'] + measures['m02.request_to_visible'], 2,
	)
})
