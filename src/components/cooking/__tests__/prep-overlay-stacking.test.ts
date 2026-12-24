import fs from 'node:fs'
import path from 'node:path'

const playerSource = fs.readFileSync(
	path.join(process.cwd(), 'src/components/cooking/CookingPlayer.tsx'),
	'utf8',
)
const stepRenderGuard = playerSource.indexOf(
	"{interactionMode !== 'PREP' && step && (",
)

describe('cooking mode overlay stacking', () => {
	it('removes the step/timer from PREP and keeps monitoring content in normal flow', () => {
		expect(playerSource).toContain(
			"className='absolute inset-0 z-10 flex min-h-0 flex-col items-center gap-2 overflow-y-auto bg-bg-card p-3 sm:gap-6 sm:p-6'",
		)
		expect(playerSource).toContain("{interactionMode !== 'PREP' && step && (")
		expect(stepRenderGuard).toBeGreaterThanOrEqual(0)
		expect(
			playerSource.indexOf('<StepV2Renderer', stepRenderGuard),
		).toBeGreaterThan(stepRenderGuard)
		const timerRowGuard = playerSource.indexOf("data-testid='active-timer-row'")
		expect(timerRowGuard).toBeGreaterThanOrEqual(0)
		expect(timerRowGuard).toBeLessThan(stepRenderGuard)
		expect(playerSource.indexOf('<StepTimer', timerRowGuard)).toBeGreaterThan(
			timerRowGuard,
		)
		expect(playerSource).toContain(
			'min-h-24 max-h-[40vh] w-full max-w-sm shrink-0 overflow-y-auto',
		)
		expect(playerSource).not.toContain('max-h-12 w-full max-w-sm')
		expect(playerSource).not.toContain('mb-auto min-h-11 rounded-full bg-brand')
		expect(playerSource).toContain(
			"'relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-6'",
		)
		expect(playerSource).toContain(
			"className='relative mx-3 mb-2 mt-2 hidden flex-wrap items-center justify-between gap-2",
		)
		expect(playerSource).toContain('sm:flex sm:px-5 sm:py-3')
		expect(playerSource).toContain(
			"className='relative flex min-h-0 flex-1 flex-col overflow-hidden'",
		)
		expect(playerSource).not.toContain('pt-20 sm:pt-24')
		expect(playerSource).toContain("interactionMode === 'PREP' && (")
		expect(playerSource).toContain(
			"onClick={() => setInteractionMode('ACTIVE')}",
		)
		expect(
			playerSource.indexOf("data-testid='timer-monitoring-banner'"),
		).toBeLessThan(
			playerSource.indexOf(
				"'relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-6'",
			),
		)
	})
})
