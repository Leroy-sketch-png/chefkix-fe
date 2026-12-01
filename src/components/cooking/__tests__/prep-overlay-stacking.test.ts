import fs from 'node:fs'
import path from 'node:path'

const playerSource = fs.readFileSync(
	path.join(process.cwd(), 'src/components/cooking/CookingPlayer.tsx'),
	'utf8',
)

describe('cooking mode overlay stacking', () => {
	it('keeps PREP overlaid and monitoring content in normal flow', () => {
		expect(playerSource).toContain(
			"className='absolute inset-0 z-10 flex flex-col items-center justify-start gap-1 overflow-y-auto bg-bg-card p-2 sm:gap-6 sm:p-6'",
		)
		expect(playerSource).toContain(
			"'relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-6'",
		)
		expect(playerSource).toContain(
			"className='relative mx-3 mb-2 mt-2 flex flex-wrap items-center justify-between gap-2",
		)
		expect(playerSource).toContain(
			"className='relative flex min-h-0 flex-1 flex-col overflow-hidden'",
		)
		expect(playerSource).not.toContain('pt-20 sm:pt-24')
		expect(playerSource).toContain("interactionMode === 'PREP' && (")
		expect(
			playerSource.indexOf("data-testid='timer-monitoring-banner'"),
		).toBeLessThan(
			playerSource.indexOf(
				"'relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-6'",
			),
		)
	})
})
