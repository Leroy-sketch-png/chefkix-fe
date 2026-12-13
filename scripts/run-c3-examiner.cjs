// Run from installed dependencies; never fetch, install, or consult local settings exports.
const { spawnSync, execFileSync } = require('node:child_process')
const { existsSync, readdirSync, realpathSync } = require('node:fs')
const { relative, resolve } = require('node:path')

const expectedAI = '3496ef60c39c93d42e563ec1a23e335900bfb9e9'
const root = resolve(__dirname, '..')
const arg = process.argv[2]

function fail(message) {
	console.error(message)
	process.exit(1)
}

if (!arg || process.argv.length !== 3)
	fail('Usage: node scripts/run-c3-examiner.cjs <clean AI checkout>')
const ai = resolve(arg)
if (!existsSync(ai)) fail('AI checkout directory does not exist.')
const git = (checkout, ...args) =>
	execFileSync('git', ['-C', checkout, ...args], { encoding: 'utf8' }).trim()
try {
	if (
		relative(
			realpathSync(ai),
			realpathSync(git(ai, 'rev-parse', '--show-toplevel')),
		)
	)
		fail('Pass the AI checkout root, not a subdirectory.')
	if (
		git(ai, 'rev-parse', 'HEAD') !== expectedAI ||
		git(ai, 'status', '--porcelain')
	)
		fail(`Use a clean AI checkout at ${expectedAI}.`)
	if (git(root, 'status', '--porcelain', '--untracked-files=no'))
		fail('Use a FE checkout with no tracked changes.')
	for (const checkout of [root, ai]) {
		if (
			readdirSync(checkout).some(name =>
				/^\.env(?:$|\.(?!example$))/iu.test(name),
			)
		)
			fail(
				'Use clean checkouts without environment files (sample .env.example is fine).',
			)
	}
} catch {
	fail('Cannot verify the local checkout; check the path and Git installation.')
}

const jest = resolve(root, 'node_modules/jest/bin/jest.js')
if (!existsSync(jest)) fail('FE test dependencies are not installed.')
const env = Object.fromEntries(
	Object.entries(process.env).filter(([key]) =>
		/^(path|systemroot|windir|comspec|temp|tmp|tmpdir|pathext|home|userprofile|appdata|localappdata)$/i.test(
			key,
		),
	),
)
Object.assign(env, {
	CI: 'true',
	PYTHONDONTWRITEBYTECODE: '1',
	PYTHONUTF8: '1',
	COOK_NOW_C3_AI_CHECKOUT: ai,
	COOK_NOW_C3_PORTABLE: '1',
})
const result = spawnSync(
	process.execPath,
	[
		jest,
		'--runInBand',
		'--runTestsByPath',
		'src/app/api/v1/[...aiPath]/__tests__/route.test.ts',
		'--testNamePattern',
		'^compound AI proxy routes replays the frozen unresolved mixture pantry through the saved profile proxy$',
		'--json',
	],
	{ cwd: root, env, encoding: 'utf8', timeout: 210_000 },
)
if (result.stderr) process.stderr.write(result.stderr)
if (result.status !== 0)
	fail('Examiner replay failed. Check installed FE and Python dependencies.')
let receipt
try {
	receipt = JSON.parse(result.stdout)
} catch {
	fail('Examiner replay did not produce a Jest receipt.')
}
if (receipt.numPassedTests !== 1 || receipt.numFailedTests !== 0)
	fail('Expected exactly one executed examiner replay; skipped is not a pass.')
console.log(
	'PASS: actual FE proxy → ASGI; 3 fixed responses, 1 unknown profile stopped before AI.',
)
