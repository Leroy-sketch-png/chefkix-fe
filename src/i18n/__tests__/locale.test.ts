import { mergeMessages, parseLocale } from '../locale'
import englishMessages from '../../../messages/en.json'
import vietnameseMessages from '../../../messages/vi.json'

function assertMatchingPlaceholders(
	english: unknown,
	vietnamese: unknown,
	path: string[] = [],
) {
	if (typeof vietnamese === 'string') {
		if (typeof english !== 'string') {
			throw new Error(`Missing English source message at ${path.join('.')}`)
		}
		const placeholders = (value: string) =>
			[
				...new Set(
					[
						...value
							.replace(
								/(?:zero|one|two|few|many|other|=-?\d+)\s*\{[^{}]*\}/g,
								'',
							)
							.matchAll(/\{([\w]+)(?:,[^{}]*)?\}/g),
					].map(match => match[1]),
				),
			].sort()
		const englishPlaceholders = placeholders(english)
		const vietnamesePlaceholders = placeholders(vietnamese)
		if (
			JSON.stringify(vietnamesePlaceholders) !==
			JSON.stringify(englishPlaceholders)
		) {
			throw new Error(
				`Placeholder mismatch at ${path.join('.')}: ${vietnamesePlaceholders.join(',')} vs ${englishPlaceholders.join(',')}`,
			)
		}
		expect(vietnamese.trim()).not.toBe('')
		return
	}
	if (
		!vietnamese ||
		typeof vietnamese !== 'object' ||
		Array.isArray(vietnamese)
	)
		throw new Error(`Invalid Vietnamese message at ${path.join('.')}`)
	for (const [key, value] of Object.entries(vietnamese)) {
		assertMatchingPlaceholders(
			(english as Record<string, unknown>)[key],
			value,
			[...path, key],
		)
	}
}

describe('cookie-selected locale support', () => {
	it('provides Vietnamese Cook Now substitution controls without English fallback', () => {
		const keys = [
			'savedUses',
			'substitutionSuggestions',
			'substitutionConfidence',
			'useSubstitute',
			'usedSomethingElse',
			'customSubstitutePlaceholder',
			'saveCustomSubstitute',
			'cookedWithoutSubstitute',
			'yourOwnChoiceTitle',
			'saveMyStepChoice',
			'substitutionSuggestionsUnavailable',
			'substitutionChoiceGeneral',
			'substitutionOutcomeTitle',
			'substitutionOutcomeUp',
			'substitutionOutcomeNeutral',
			'substitutionOutcomeDown',
			'closeSubstitution',
			'substitutionLoading',
			'substitutionNoSuggestions',
			'substitutionChoiceTitle',
			'substitutionChoiceAppliesToStep',
			'substitutionContextCharacterCount',
		] as const
		for (const key of keys) {
			const translated = vietnameseMessages.cooking[key]
			expect(translated).not.toBe(englishMessages.cooking[key])
			assertMatchingPlaceholders(englishMessages.cooking[key], translated, [
				'cooking',
				key,
			])
		}
	})

	it('fails back to English for absent or unsupported locale values', () => {
		expect(parseLocale(undefined)).toBe('en')
		expect(parseLocale('fr')).toBe('en')
		expect(parseLocale('vi')).toBe('vi')
	})

	it('overrides translated path labels while preserving English fallback keys', () => {
		const merged = mergeMessages(
			{
				cooking: { step: 'Step {number}', timer: 'Timer' },
				nav: { explore: 'Explore' },
			},
			{ cooking: { step: 'Bước {number}' } },
		) as { cooking: { step: string; timer: string }; nav: { explore: string } }

		expect(merged.cooking.step).toBe('Bước {number}')
		expect(merged.cooking.timer).toBe('Timer')
		expect(merged.nav.explore).toBe('Explore')
	})

	it('covers the first-use journey in Vietnamese through search, sign-in, and cooking', () => {
		const messagePaths = [
			'nav.ariaMobileNavigation',
			'topbar.tbSwitchToEnglish',
			'explore.searchPlaceholder',
			'explore.failedLoadRecipesDescription',
			'explore.noSearchResults',
			'search.searchPlaceholder',
			'search.loadingSuggestions',
			'search.noRecipesDesc',
			'search.suggestionPasta',
			'recipeDetail.ingredients',
			'recipeDetail.startCooking',
			'recipeDetail.notFoundTitle',
			'auth.pageTitle',
			'auth.errorInvalidCredentials',
			'auth.exploreAsGuest',
			'cooking.stepNum',
			'cooking.cpTimerRunning',
			'cooking.cpNextStep',
			'cooking.pauseSession',
			'cooking.voiceVietnameseCommandsPartial',
			'cooking.voiceMicrophoneDenied',
			'cooking.voiceGuidanceResumed',
		]
		const readPath = (messages: Record<string, unknown>, path: string) =>
			path.split('.').reduce<unknown>((value, key) => {
				if (!value || typeof value !== 'object') return undefined
				return (value as Record<string, unknown>)[key]
			}, messages)

		for (const path of messagePaths) {
			const translated = readPath(vietnameseMessages, path)
			expect(typeof translated).toBe('string')
			expect(translated).not.toBe(readPath(englishMessages, path))
		}
	})

	it('keeps every Vietnamese override aligned with the English interpolation contract', () => {
		assertMatchingPlaceholders(englishMessages, vietnameseMessages)
	})
})
