export interface CookSessionLike {
	status?: string | null
	recipeId?: string | null
}

export function hasActiveCookSession(
	session?: CookSessionLike | null,
): boolean {
	return (
		(session?.status === 'in_progress' || session?.status === 'paused') &&
		Boolean(session.recipeId)
	)
}
