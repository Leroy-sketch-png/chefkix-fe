/** Translate transport failures without treating them as a valid empty result. */
export function cookingSuggestionErrorKey(status?: number, message = '') {
	if (message.startsWith('Could not verify your saved cooking restrictions'))
		return null
	if (status != null && [400, 401, 403, 422].includes(status)) return null
	if (status === 429) return 'cookErrorRateLimited'
	if (status === 408 || status === 504) return 'cookErrorTimeout'
	if (/gemini.*not configured/iu.test(message)) return 'cookErrorNotConfigured'
	if (
		status === 502 ||
		/gemini returned (?:no usable|an unexpected) response/iu.test(message)
	)
		return 'cookErrorInvalidResponse'
	if (
		(status != null && status >= 500) ||
		/gemini|failed to suggest substitutions/iu.test(message)
	)
		return 'cookErrorUnavailable'
	return null
}
