export const COOKING_TIMER_COMPLETED_EVENT = 'chefkix:cooking-timer-completed'

export type CookingTimerCompleted = {
	ownerId: string
	sessionId: string
	roomCode: string
	stepNumber: number
}
