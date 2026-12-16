import { defineConfig, devices } from '@playwright/test'
import { isAbsolute } from 'node:path'

const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3200'
const reuseExistingServer = process.env.PLAYWRIGHT_BASE_URL !== undefined
const recordingOutput = process.env.MEMBER_T10_VIDEO_OUTPUT_DIR
if (recordingOutput && !isAbsolute(recordingOutput)) {
	throw new Error('MEMBER_T10_VIDEO_OUTPUT_DIR must be absolute')
}

export default defineConfig({
	testDir: './tests/e2e',
	outputDir: recordingOutput || './test-results/e2e',
	timeout: 60_000,
	expect: { timeout: 10_000 },
	workers: 1,
	retries: 0,
	reporter: 'list',
	use: {
		baseURL,
		trace: recordingOutput ? 'off' : 'retain-on-failure',
		video: recordingOutput ? 'on' : 'off',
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
