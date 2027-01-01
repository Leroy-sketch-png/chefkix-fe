// Local T-10 recorded walkthrough. Input files stay outside the repository.
import { createHash } from 'node:crypto'
import {
	copyFileSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'

const pins = [
	[
		'MEMBER_PRODUCT_REPLAY_DIR',
		'composition-667.json',
		'6d1b53456320df6d715d11c2e02805d7ee180f19f17d35a993583381f5b073aa',
	],
	[
		'MEMBER_PRODUCT_REPLAY_DIR',
		'composition-973.json',
		'9834d68c2da052371873e9d8636d2348fab915026123ca7b054b88b1e315c4a7',
	],
	[
		'MEMBER_T395_REPLAY_DIR',
		't395-pair.json',
		'f8d34ac3ae8fdc762f6c86da42af679390724ddaaa4bb4c2b55baaeb90270cab',
	],
	[
		'MEMBER_T395_REPLAY_DIR',
		't395-snapshot.json',
		'a34f2c86e9b61d11e295c2aa10b07319a03f100098cfc824d5bd8aefd99533ff',
	],
]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
for (const [variable, name, expected] of pins) {
	const dir = process.env[variable]
	if (!dir || !isAbsolute(dir))
		throw new Error(variable + '_absolute_path_required')
	const bytes = readFileSync(join(dir, name))
	if (hash(bytes) !== expected) throw new Error(name + '_hash_mismatch')
	JSON.parse(bytes.toString('utf8'))
}

const env = {
	...process.env,
	NEXT_TELEMETRY_DISABLED: '1',
	CHEFKIX_LOCAL_PREVIEW: '1',
	NEXT_PUBLIC_LOCAL_PREVIEW: 'true',
	NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED: 'true',
	NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED: 'true',
	NEXT_PUBLIC_M03_RESEARCH_PANEL_ENABLED: 'true',
	NEXT_PUBLIC_DISABLE_EVENT_TRACKING: 'true',
	NEXT_PUBLIC_BASE_URL: '/',
	BACKEND_URL: 'http://127.0.0.1:1',
}
// The Playwright configuration must start its own local server.
delete env.PLAYWRIGHT_BASE_URL
delete env.MEMBER_T10_VIDEO_OUTPUT_DIR
const recordingRoot = process.env.MEMBER_T10_RECORDING_DIR
if (
	recordingRoot &&
	(!isAbsolute(recordingRoot) || !statSync(recordingRoot).isDirectory())
) {
	throw new Error('absolute_existing_recording_directory_required')
}
function run(args, extra = {}) {
	const result = spawnSync(process.execPath, args, {
		cwd: process.cwd(),
		env: { ...env, ...extra },
		stdio: 'inherit',
		windowsHide: true,
	})
	if (result.error || result.status !== 0)
		throw new Error('command_failed:' + args[0])
}
const temporary = mkdtempSync(join(tmpdir(), 'member-t10-report-'))
try {
	run(['node_modules/next/dist/bin/next', 'build'])
	run(['scripts/prepare-standalone-e2e.mjs'])
	const report = join(temporary, 'results.json')
	const videoOutput = join(temporary, 'playwright')
	run(
		[
			'node_modules/@playwright/test/cli.js',
			'test',
			'--config=playwright.e2e.config.ts',
			'tests/e2e/graph-explorer.spec.ts',
			'--grep',
			'product graph walkthrough uses only local assets and pinned food responses|product graph renders a pinned local FooDB response replay|local M-03 panel renders recorded FooDB and T395 responses',
			'--reporter=json',
		],
		{
			PLAYWRIGHT_JSON_OUTPUT_NAME: report,
			...(recordingRoot ? { MEMBER_T10_VIDEO_OUTPUT_DIR: videoOutput } : {}),
		},
	)
	const results = JSON.parse(readFileSync(report, 'utf8'))
	const stats = results.stats
	if (
		stats.expected !== 6 ||
		stats.unexpected ||
		stats.flaky ||
		stats.skipped
	) {
		throw new Error('walkthrough_count_mismatch')
	}
	const output = process.argv[2]
	if (!output || !isAbsolute(output))
		throw new Error('absolute_receipt_path_required')
	const receipt = {
		scope: 'Local recorded replay; synthetic auth; no human evaluation',
		build: 'passed',
		standalone: 'prepared',
		stats,
		inputSha256: Object.fromEntries(
			pins.map(([, name, digest]) => [name, digest]),
		),
		buildId: readFileSync(resolve('.next/BUILD_ID'), 'utf8').trim(),
	}
	if (recordingRoot) {
		const videos = []
		function collect(suite) {
			for (const spec of suite.specs || []) {
				for (const test of spec.tests || []) {
					for (const result of test.results || []) {
						for (const attachment of result.attachments || []) {
							if (attachment.name !== 'video' || !attachment.path) continue
							const source = resolve(attachment.path)
							const rel = relative(videoOutput, source)
							if (
								!rel ||
								rel === '..' ||
								rel.startsWith('..' + sep) ||
								isAbsolute(rel)
							) {
								throw new Error('video_outside_temporary_output')
							}
							videos.push({
								source,
								title: spec.title,
								project: test.projectName,
							})
						}
					}
				}
			}
			for (const child of suite.suites || []) collect(child)
		}
		for (const suite of results.suites || []) collect(suite)
		if (videos.length !== 6) throw new Error('recording_count_mismatch')
		const destination = mkdtempSync(join(recordingRoot, 't10-'))
		const files = videos.map(({ source, title, project }, index) => {
			const file = 'walkthrough-' + String(index + 1).padStart(2, '0') + '.webm'
			const target = join(destination, file)
			copyFileSync(source, target)
			return { file, title, project, sha256: hash(readFileSync(target)) }
		})
		receipt.recordings = {
			count: files.length,
			files,
			scope: 'Local replay only; review before sharing',
		}
		writeFileSync(
			join(destination, 'recording-index.json'),
			JSON.stringify(
				{
					buildId: receipt.buildId,
					...receipt.recordings,
				},
				null,
				2,
			) + '\n',
		)
		console.log('T-10 local recordings: ' + destination)
	}
	// Do not copy response bodies, credentials or traces into the receipt.
	writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n')
	console.log('T-10 recorded walkthrough: 6 passed')
} finally {
	rmSync(temporary, { recursive: true, force: true })
}
