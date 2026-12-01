import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

describe('Next build output isolation', () => {
	it.each([
		['development', '0', '.next-dev', null],
		['development', '1', '.next-preview', 'tsconfig.preview.json'],
		['production', '0', '.next', null],
		['production', '1', '.next', null],
		['test', '1', '.next', null],
	] as const)(
		'isolates output for NODE_ENV=%s and local preview=%s',
		(nodeEnv, preview, expectedOutput, expectedTsconfig) => {
			// Load the real exported config in a fresh process: ESM caches and
			// Jest's NODE_ENV must not leak between the build-mode cases.
			const result = execFileSync(
				process.execPath,
				[
					'--input-type=module',
					'--eval',
					`import config from './next.config.mjs';
					console.log(JSON.stringify({
						output: config.output,
						distDir: config.distDir,
						tsconfigPath: config.typescript.tsconfigPath ?? null,
					}));`,
				],
				{
					cwd: process.cwd(),
					env: {
						...process.env,
						NODE_ENV: nodeEnv,
						CHEFKIX_LOCAL_PREVIEW: preview,
					},
					encoding: 'utf8',
					timeout: 30_000,
				},
			)
			expect(JSON.parse(result)).toEqual({
				output: 'standalone',
				distDir: expectedOutput,
				tsconfigPath: expectedTsconfig,
			})
		},
	)

	it('keeps all generated output directories out of source control', () => {
		const gitignore = fs.readFileSync(
			path.join(process.cwd(), '.gitignore'),
			'utf8',
		)

		expect(gitignore).toContain('/.next/')
		expect(gitignore).toContain('/.next-dev/')
		expect(gitignore).toContain('/.next-preview/')
	})

	it('includes generated development route types in TypeScript checks', () => {
		const tsconfig = fs.readFileSync(
			path.join(process.cwd(), 'tsconfig.json'),
			'utf8',
		)

		expect(tsconfig).toContain('".next-dev/types/**/*.ts"')
	})
})
