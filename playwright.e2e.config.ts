import { defineConfig, devices } from '@playwright/test'

const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'
const reuseExistingServer = process.env.PLAYWRIGHT_BASE_URL !== undefined

export default defineConfig({
	testDir: './tests/e2e',
	outputDir: './test-results/e2e',
	timeout: 60_000,
	expect: { timeout: 10_000 },
	workers: 1,
	retries: 0,
	reporter: 'list',
	use: {
		baseURL,
		trace: 'retain-on-failure',
		serviceWorkers: 'block',
		...(executablePath ? { launchOptions: { executablePath } } : {}),
	},
	webServer: reuseExistingServer
		? undefined
		: {
				command: 'node .next/standalone/server.js',
				url: 'http://localhost:3200',
				reuseExistingServer: false,
				timeout: 120_000,
				env: {
					HOSTNAME: 'localhost',
					PORT: '3200',
				},
			},
	projects: [
		{
			name: 'desktop-chromium',
			use: { ...devices['Desktop Chrome'] },
		},
		{
			name: 'mobile-iphone',
			use: { ...devices['iPhone 14'], browserName: 'chromium' },
		},
	],
})
