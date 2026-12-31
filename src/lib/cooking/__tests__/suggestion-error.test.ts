import { cookingSuggestionErrorKey } from '../suggestion-error'

describe('Cook Now service failure classification', () => {
	it.each([
		[
			429,
			'Gemini is temporarily unavailable. Try again later.',
			'cookErrorRateLimited',
		],
		[
			503,
			'Gemini is temporarily unavailable. Try again later.',
			'cookErrorUnavailable',
		],
		[
			502,
			'Gemini returned an unexpected response.',
			'cookErrorInvalidResponse',
		],
		[504, 'Request timed out', 'cookErrorTimeout'],
		[
			503,
			'Local Gemini transport is not configured.',
			'cookErrorNotConfigured',
		],
		[undefined, 'Failed to suggest substitutions', 'cookErrorUnavailable'],
	] as const)(
		'classifies %s without turning a failure into an empty result',
		(status, message, expected) => {
			expect(cookingSuggestionErrorKey(status, message)).toBe(expected)
		},
	)
	it.each([400, 401, 403, 422])(
		'preserves input, authentication and policy messages for %s',
		status => {
			expect(
				cookingSuggestionErrorKey(
					status,
					'Gemini request blocked by saved allergen restrictions',
				),
			).toBeNull()
		},
	)
	it('does not classify a valid empty response as an outage', () => {
		expect(cookingSuggestionErrorKey(200, 'No candidates matched')).toBeNull()
	})
})
