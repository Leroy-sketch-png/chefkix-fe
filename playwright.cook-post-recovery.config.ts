import { defineConfig } from '@playwright/test'

process.env.MISSION230_OUTPUT_ID ??= `${Date.now()}-${process.pid}`

export default defineConfig({
	testDir: './tests/browser-contract',
	testMatch: process.env.MISSION230_BRIDGE_FILE
		? 'cook-post-joined.spec.ts'
		: 'cook-post-recovery.spec.ts',
	outputDir: `../playwright-cook-post-recovery-${process.env.MISSION230_OUTPUT_ID}`,
	workers: 1,
	retries: 0,
	timeout: process.env.MISSION230_BRIDGE_FILE ? 360_000 : 180_000,
	expect: { timeout: 30_000 },
	use: {
		baseURL: 'http://127.0.0.1:3217',
		browserName: 'chromium',
		serviceWorkers: 'block',
	},
	webServer: {
		command:
			'node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3217',
		port: 3217,
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			NEXT_TELEMETRY_DISABLED: '1',
			NEXT_PUBLIC_BASE_URL: process.env.MISSION230_BRIDGE_FILE
				? '/'
				: 'http://127.0.0.1:3218',
			NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3217',
			NEXT_PUBLIC_KEYCLOAK_URL: 'http://127.0.0.1:3218',
		},
	},
})
