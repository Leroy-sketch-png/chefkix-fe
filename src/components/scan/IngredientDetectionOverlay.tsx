import { scanIngredientDisplay } from '@/lib/scan/ingredient-display'
import type { IngredientDetection } from '@/lib/types/ingredient-detection'
import { matchingYoloEvidence } from '@/lib/ingredient-detection-evidence'

interface IngredientDetectionOverlayProps {
	locale?: string
	detections: IngredientDetection[]
}

export function IngredientDetectionOverlay({
	locale = 'en',
	detections,
}: IngredientDetectionOverlayProps) {
	return (
		<div className='pointer-events-none absolute inset-0' aria-hidden='true'>
			<svg
				className='absolute inset-0 size-full overflow-visible'
				viewBox='0 0 100 100'
				preserveAspectRatio='none'
				role='presentation'
			>
				{detections.map(detection => {
					const { x, y, width, height } =
						matchingYoloEvidence(detection)?.boundingBox ??
						detection.boundingBox
					return (
						<rect
							key={detection.id}
							x={x * 100}
							y={y * 100}
							width={width * 100}
							height={height * 100}
							fill='rgba(255, 106, 76, 0.12)'
							stroke='var(--color-brand)'
							strokeWidth='0.65'
							vectorEffect='non-scaling-stroke'
						/>
					)
				})}
			</svg>
			{detections.map(detection => {
				const box =
					matchingYoloEvidence(detection)?.boundingBox ?? detection.boundingBox
				return (
					<span
						key={`${detection.id}-label`}
						className='absolute rounded-full bg-brand px-2 py-1 text-xs font-bold text-white shadow-warm'
						style={{
							left: `${box.x * 100}%`,
							top: `${box.y * 100}%`,
							transform: 'translateY(-100%)',
						}}
					>
						{scanIngredientDisplay(locale, detection.name)}
					</span>
				)
			})}
		</div>
	)
}
