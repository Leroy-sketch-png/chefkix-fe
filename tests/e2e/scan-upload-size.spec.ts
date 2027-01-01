import { expect, test } from '@playwright/test'

test('prepares a large phone JPEG at the scan input before sending', async ({
	page,
	baseURL,
}) => {
	const user = {
		userId: 'upload-fixture',
		username: 'upload-fixture',
		displayName: 'Upload Fixture',
	}
	await page.addInitScript(user => {
		const encode = (v: object) =>
			btoa(JSON.stringify(v))
				.replace(/=/g, '')
				.replace(/\+/g, '-')
				.replace(/\//g, '_')
		const token = `${encode({ alg: 'none' })}.${encode({ sub: user.userId, exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture`
		localStorage.setItem(
			'auth-storage',
			JSON.stringify({
				state: {
					isAuthenticated: true,
					accessToken: token,
					user,
					isLoading: false,
					isHydrated: true,
				},
				version: 0,
			}),
		)
		localStorage.setItem('accessToken', token)
		const send = XMLHttpRequest.prototype.send
		XMLHttpRequest.prototype.send = function (body) {
			if (body instanceof FormData) {
				const image = body.get('image')
				if (image instanceof File)
					Reflect.set(window, 'scanUploadBytes', image.size)
			}
			return send.call(this, body)
		}
	}, user)
	await page.context().addCookies([
		{ name: 'NEXT_LOCALE', value: 'en', url: baseURL! },
		{
			name: 'refresh_token',
			value: 'upload-fixture',
			url: baseURL!,
			httpOnly: true,
			sameSite: 'Strict',
		},
	])
	await page.routeWebSocket('**/*', socket => socket.close())
	await page.route('**/*', async route => {
		const url = new URL(route.request().url())
		if (url.origin !== new URL(baseURL!).origin)
			return route.abort('blockedbyclient')
		if (url.pathname === '/api/v1/auth/me')
			return route.fulfill({ json: { success: true, data: user } })
		if (url.pathname === '/api/ingredient-detection')
			return route.fulfill({
				json: { success: true, data: { detections: [] } },
			})
		if (url.pathname.startsWith('/api/'))
			return route.fulfill({ json: { success: false } })
		return route.continue()
	})
	await page.goto('/scan')
	await expect(page.getByTestId('ingredient-scanner-file-input')).toBeAttached()
	await expect(page.getByRole('button', { name: 'Upload photo' })).toBeEnabled()
	const response = page.waitForResponse(
		r => new URL(r.url()).pathname === '/api/ingredient-detection',
	)
	const originalSize = await page.evaluate(async () => {
		const canvas = document.createElement('canvas')
		canvas.width = 5646
		canvas.height = 3753
		const ctx = canvas.getContext('2d')!
		const pixels = ctx.createImageData(canvas.width, canvas.height)
		let seed = 123456789
		for (let i = 0; i < canvas.width * 2400 * 4; i += 4) {
			seed ^= seed << 13
			seed ^= seed >>> 17
			seed ^= seed << 5
			pixels.data[i] = seed & 255
			pixels.data[i + 1] = (seed >>> 8) & 255
			pixels.data[i + 2] = (seed >>> 16) & 255
			pixels.data[i + 3] = 255
		}
		ctx.putImageData(pixels, 0, 0)
		const blob = await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				b => (b ? resolve(b) : reject(Error('JPEG encoding failed'))),
				'image/jpeg',
				0.97,
			),
		)
		const input = document.querySelector<HTMLInputElement>(
			'[data-testid="ingredient-scanner-file-input"]',
		)!
		const transfer = new DataTransfer()
		transfer.items.add(new File([blob], 'phone.jpg', { type: 'image/jpeg' }))
		input.files = transfer.files
		input.dispatchEvent(new Event('change', { bubbles: true }))
		return blob.size
	})
	expect(originalSize).toBeGreaterThan(10 * 1048576)
	expect(originalSize).toBeLessThanOrEqual(20 * 1048576)
	expect((await response).status()).toBe(200)
	const uploaded = await page.evaluate(() =>
		Number(Reflect.get(window, 'scanUploadBytes')),
	)
	expect(uploaded).toBeGreaterThan(0)
	expect(uploaded).toBeLessThanOrEqual(10 * 1048576)
})
