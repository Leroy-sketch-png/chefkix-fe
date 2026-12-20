import fs from 'node:fs'
import path from 'node:path'

const playerSource = fs.readFileSync(
	path.join(process.cwd(), 'src/components/cooking/CookingPlayer.tsx'),
	'utf8',
)

describe('cooking player responsive navigation footer', () => {
	const footerStart = playerSource.indexOf('{/* Navigation */}')
	const footerEnd = playerSource.indexOf('{/* Completion Modal', footerStart)
	const footerSource = playerSource.slice(footerStart, footerEnd)

	it('keeps navigation and kitchen controls together on the compact mobile row', () => {
		expect(footerSource).toContain(
			'flex shrink-0 items-center justify-between gap-1',
		)
		expect(footerSource).toContain(
			'flex min-w-0 items-center justify-center gap-0.5 sm:gap-2',
		)
		expect(footerSource).not.toContain('row-start-2')
	})

	it('retains voice, spoken-guidance, messy-hands, back, and next controls', () => {
		expect(footerSource).toContain("interactionMode !== 'PREP'")
		expect(footerSource).toContain('<VoiceModeButton')
		expect(footerSource).toContain('<KitchenAudioControl')
		expect(footerSource).toContain('titleMessyHands')
		expect(footerSource).toContain('onClick={handlePrevStep}')
		expect(footerSource).toContain('onClick={handleNextStep}')
		expect(footerSource).toContain(
			"kitchenMode ? 'size-11 sm:size-14' : 'size-11'",
		)
	})
})

describe('cooking player narrow-screen header and progress', () => {
	const headerStart = playerSource.indexOf(
		'{/* AI Assist Button + Mode Indicator */}',
	)
	const headerEnd = playerSource.indexOf('{/* Recipe Info */}', headerStart)
	const headerSource = playerSource.slice(headerStart, headerEnd)
	const progressStart = playerSource.indexOf('{/* Progress Section */}')
	const progressEnd = playerSource.indexOf(
		'{/* Animated Progress Bar */}',
		progressStart,
	)
	const progressSource = playerSource.slice(progressStart, progressEnd)

	it('keeps the AI action accessible without colliding with fixed header controls', () => {
		expect(headerSource).toContain("aria-label={t('aiAssist')}")
		expect(headerSource).toContain('grid size-11 place-items-center')
		expect(headerSource).toContain('hidden sm:inline')
		expect(headerSource).toContain('hidden min-[440px]:flex')
	})

	it('keeps progress text and the ingredient action from shrinking into wrapped labels', () => {
		expect(progressSource).toContain('shrink-0 whitespace-nowrap font-medium')
		expect(progressSource).toContain(
			'inline-flex size-11 shrink-0 items-center',
		)
		expect(progressSource).toContain('gap-1 whitespace-nowrap rounded-lg')
		expect(progressSource).toContain("aria-label={t('allIngredients')}")
		expect(progressSource).toContain('<StepDots')
		expect(progressSource).toContain('col-span-2 row-start-2 w-full justify-start')
		expect(progressSource).not.toContain('hidden w-full justify-end')
	})
})

describe('cooking player compact PREP overlay', () => {
	const progressStart = playerSource.indexOf('{/* Progress Section */}')
	const progressEnd = playerSource.indexOf(
		'{/* Step Content - Animated */}',
		progressStart,
	)
	const progressSource = playerSource.slice(progressStart, progressEnd)
	const prepOverlayStart = playerSource.indexOf('{/* PREP mode overlay:')
	const prepOverlayEnd = playerSource.indexOf(
		'{/* MONITORING mode keeps the timer in normal flow above the step. */}',
		prepOverlayStart,
	)
	const prepOverlaySource = playerSource.slice(prepOverlayStart, prepOverlayEnd)

	it('keeps the ingredient list and cook action reachable on compact screens', () => {
		expect(progressSource).toContain("interactionMode !== 'PREP'")
		expect(prepOverlaySource).toContain('overflow-y-auto bg-bg-card')
		expect(prepOverlaySource).toContain('min-h-24 max-h-[40vh]')
		expect(prepOverlaySource).not.toContain('mt-auto')
		expect(prepOverlaySource).not.toContain('mb-auto')
		expect(prepOverlaySource).not.toContain('max-h-12')
		expect(prepOverlaySource).toContain('min-h-11')
		expect(prepOverlaySource).toContain('shrink-0 rounded-full bg-brand')
		expect(prepOverlaySource).toContain("{t('letsCook')}")
	})
})

describe('cooking player PREP lifecycle', () => {
	const transitionStart = playerSource.indexOf(
		'// PREP stays available for review until the cook starts or completes a step.',
	)
	const transitionEnd = playerSource.indexOf(
		'// TRANSITION 2: ACTIVE ↔ MONITORING',
		transitionStart,
	)
	const transitionSource = playerSource.slice(transitionStart, transitionEnd)
	const prepOverlayStart = playerSource.indexOf('{/* PREP mode overlay:')
	const prepOverlayEnd = playerSource.indexOf(
		'{/* MONITORING mode keeps the timer in normal flow above the step. */}',
		prepOverlayStart,
	)
	const prepOverlaySource = playerSource.slice(prepOverlayStart, prepOverlayEnd)

	it('does not dismiss recipe preparation on an elapsed-time timeout', () => {
		expect(playerSource).not.toContain('prepTimeoutRef')
		expect(transitionSource).not.toMatch(/setTimeout\s*\(/)
	})

	it('keeps an explicit start action and the completed-step transition', () => {
		expect(prepOverlaySource).toContain(
			"onClick={() => setInteractionMode('ACTIVE')}",
		)
		expect(transitionSource).toContain(
			"count > prevCompletedCountRef.current && interactionMode === 'PREP'",
		)
	})
})

describe('cooking player header motion', () => {
	const headerStart = playerSource.indexOf('{/* Header */}')
	const headerEnd = playerSource.indexOf(
		'{/* AI Assist Button + Mode Indicator */}',
		headerStart,
	)
	const headerSource = playerSource.slice(headerStart, headerEnd)

	it('keeps prep identity while compacting active cooking without decorative shimmer', () => {
		expect(headerSource).toContain(
			"'relative overflow-hidden bg-brand text-white'",
		)
		expect(headerSource).toContain('isPrepMode')
		expect(headerSource).toContain("? 'px-3 py-3 sm:p-6'")
		expect(headerSource).toContain(
			"'grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto]",
		)
		expect(headerSource).not.toContain('via-white/10')
		expect(headerSource).not.toContain('repeat: Infinity')
	})
})
