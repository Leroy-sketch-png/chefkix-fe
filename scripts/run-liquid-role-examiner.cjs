// Local-only replay. It does not fetch or install dependencies.
const { execFileSync, spawnSync } = require('node:child_process')
const {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	rmdirSync,
} = require('node:fs')
const { tmpdir } = require('node:os')
const { resolve } = require('node:path')

const aiPin = 'f5d9b8521271fd35e5e205d6fb56c53058a23d8a'
const root = resolve(__dirname, '..')

function requireCondition(condition, message) {
	if (!condition) throw new Error(message)
}

function git(checkout, ...args) {
	return execFileSync('git', ['-C', checkout, ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
	}).trim()
}

function checkCheckout(path) {
	requireCondition(existsSync(path), 'Checkout directory does not exist.')
	requireCondition(
		realpathSync(path) ===
			realpathSync(git(path, 'rev-parse', '--show-toplevel')),
		'Pass the Git checkout root, not a subdirectory.',
	)
	requireCondition(!git(path, 'status', '--porcelain'), 'Use clean checkouts.')
	requireCondition(
		!readdirSync(path).some(name => /^\.env(?:$|\.(?!example$))/iu.test(name)),
		'Use clean checkouts without local environment files.',
	)
}

let scratch
try {
	requireCondition(
		process.argv.length === 3,
		'Usage: node scripts/run-liquid-role-examiner.cjs <AI checkout>',
	)
	const ai = resolve(process.argv[2])
	checkCheckout(ai)
	requireCondition(
		git(ai, 'rev-parse', 'HEAD') === aiPin,
		`AI checkout must be at ${aiPin}.`,
	)
	checkCheckout(root)
	const jest = resolve(root, 'node_modules/jest/bin/jest.js')
	requireCondition(
		existsSync(jest),
		'Install FE test dependencies before the replay.',
	)
	const env = Object.fromEntries(
		Object.entries(process.env).filter(([key]) =>
			/^(path|systemroot|windir|comspec|temp|tmp|tmpdir|pathext|home|userprofile|appdata|localappdata)$/i.test(
				key,
			),
		),
	)
	scratch = mkdtempSync(resolve(tmpdir(), 'chefkix-liquid-role-'))
	const wire = resolve(scratch, 'wire.json')
	Object.assign(env, {
		CI: 'true',
		PYTHONDONTWRITEBYTECODE: '1',
		PYTHONUTF8: '1',
		LIQUID_AI: ai,
		LIQUID_WIRE: wire,
	})
	function jestCheck(file, name, expected) {
		const result = spawnSync(
			process.execPath,
			[
				jest,
				'--runInBand',
				'--runTestsByPath',
				file,
				'--testNamePattern',
				name,
				'--json',
			],
			{ cwd: root, env, encoding: 'utf8', timeout: 210_000 },
		)
		if (result.status !== 0) {
			if (result.stderr) process.stderr.write(result.stderr)
			throw new Error(
				`Offline test failed: ${file}. Check Node/Jest and AI Python dependencies.`,
			)
		}
		const report = JSON.parse(result.stdout)
		requireCondition(
			report.numPassedTests === expected && report.numFailedTests === 0,
			`Expected exactly ${expected} executed tests in ${file}; skipped is not a pass.`,
		)
	}
	jestCheck(
		'src/app/api/v1/[...aiPath]/__tests__/route.test.ts',
		'^compound AI proxy routes fresh liquid role proxy bridge$',
		1,
	)
	requireCondition(
		JSON.parse(readFileSync(wire, 'utf8')).length === 6,
		'Expected six fresh ASGI envelopes.',
	)
	jestCheck(
		'src/components/cooking/__tests__/cooking-substitution-feedback.test.tsx',
		'^CookingSubstitutionButton engineering contract fresh liquid role drawer in (en|vi)$',
		2,
	)
	checkCheckout(ai)
	checkCheckout(root)
	console.log(
		'PASS: 6 fresh FE proxy/ASGI cases; 12 drawer renders (6 each in EN and VI).',
	)
} catch (error) {
	console.error(error.message)
	process.exitCode = 1
} finally {
	if (scratch) {
		rmSync(resolve(scratch, 'wire.json'), { force: true })
		rmdirSync(scratch)
	}
}
