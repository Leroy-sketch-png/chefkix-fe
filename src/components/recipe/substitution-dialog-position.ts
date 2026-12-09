export interface SubstitutionDialogPosition {
	top: number
	left: number
}

export function calculateSubstitutionDialogPosition(
	trigger: Pick<DOMRect, 'top' | 'bottom' | 'left'>,
	panel: Pick<DOMRect, 'width' | 'height'>,
	viewport: {
		width: number
		height: number
		topInset?: number
		bottomInset?: number
	},
): SubstitutionDialogPosition {
	const margin = 8
	const gap = 8
	const safeTop = margin + (viewport.topInset ?? 0)
	const usableBottom = Math.max(0, viewport.height - (viewport.bottomInset ?? 0))
	const maxHeight = Math.max(0, usableBottom - safeTop - margin)
	const panelHeight = Math.min(panel.height, maxHeight)
	const belowTop = trigger.bottom + gap
	const availableBelow = usableBottom - margin - belowTop
	const availableAbove = trigger.top - gap - safeTop

	let top: number
	if (panelHeight <= availableBelow) {
		top = belowTop
	} else if (panelHeight <= availableAbove) {
		top = trigger.top - gap - panelHeight
	} else {
		top = Math.max(
			safeTop,
			Math.min(belowTop, usableBottom - margin - panelHeight),
		)
	}

	const maxLeft = Math.max(margin, viewport.width - panel.width - margin)
	const left = Math.max(margin, Math.min(trigger.left, maxLeft))
	return { top, left }
}
