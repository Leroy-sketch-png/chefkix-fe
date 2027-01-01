import { act, render, screen, waitFor } from '@testing-library/react'
import { CompoundExplanation, CompoundComparison } from '../CompoundExplanation'
import { getProductFoodPairEvidence } from '@/features/graph-explorer/services/productGraphService'

jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	getProductFoodPairEvidence: jest.fn(),
}))

let mockLocale = 'en'
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations:
		(namespace: string) => (key: string, values?: Record<string, unknown>) => {
			const messages =
				mockLocale === 'vi'
					? jest.requireActual('../../../../messages/vi.json')
					: jest.requireActual('../../../../messages/en.json')
			const section = messages[namespace as keyof typeof messages] as
				| Record<string, unknown>
				| undefined
			const template = section?.[key]
			if (typeof template === 'string') {
				return template.replace(/\{(\w+)\}/g, (_, name: string) =>
					String(values?.[name] ?? `{${name}}`),
				)
			}
			if (
				namespace === 'graphPresence' &&
				['suggestionSourceScore', 'suggestionScoreBoundary'].includes(key)
			) {
				return (messages.graphPresence as Record<string, string>)[key]
			}
			return key === 'pairSharedCount'
				? `${values?.count ?? ''} shared listed compounds matched by exact source compound ID.`
				: ({
						allergenStatusSafe: 'Safe',
						allergenStatusCheck: 'Check',
						allergenStatusBlocked: 'Blocked',
					}[key] ?? key)
		},
}))

const candidate = {
	name: 'olive oil',
	ratio: '1:1',
	notes: '',
	confidenceScore: 0.7,
	compoundExplanation: { explanation: 'Presence only', isGrounded: false },
}

const mockedPairEvidence = jest.mocked(getProductFoodPairEvidence)
type PairEvidence = Awaited<ReturnType<typeof getProductFoodPairEvidence>>

beforeEach(() => {
	mockLocale = 'en'
	mockedPairEvidence.mockReset()
	// Most tests only inspect the surrounding explanation UI. Keep the async
	// evidence request pending unless a test explicitly exercises its result.
	mockedPairEvidence.mockReturnValue(new Promise<PairEvidence>(() => {}))
})

function coconutEvidence(): PairEvidence {
	return {
		status: 'available',
		originalFoodId: '667',
		candidateFoodId: '973',
		originalName: 'Butter',
		candidateName: 'Coconut oil',
		originalCompoundCount: 69,
		candidateCompoundCount: 17,
		provenance: {
			manifestSha256:
				'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
			nodesSha256:
				'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
			edgesSha256:
				'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
			source: 'FooDB 1.0',
			releaseDate: '2020-04-07',
			license: 'CC BY-NC 4.0',
			scope: 'Top-255 profile scope; export-eligible edges only',
			interpretation:
				'Missing relations are unknown; presence is not quantity or substitution evidence.',
		},
		sharedCompounds: [
			{
				id: 'foodb:1.0:compound-id:565',
				name: 'alpha-Tocopherol',
			},
		],
	}
}

it.each(['en', 'vi'])(
	'scopes mixed FooDB checks to cards and resets on a new slate in %s',
	async locale => {
		mockLocale = locale
		const vi = locale === 'vi'
		const coconut = {
			...candidate,
			name: 'Coconut oil',
			productGraphIdentity: {
				status: 'resolved' as const,
				originalFoodId: '667',
				candidateFoodId: '973',
			},
		}
		const unresolved = ['Vegetable oil', 'Applesauce'].map(name => ({
			...candidate,
			name,
			productGraphIdentity: {
				status: 'unresolved' as const,
				originalFoodId: null,
				candidateFoodId: null,
			},
		}))
		const missing = {
			status: 'unresolved' as const,
			originalFoodId: null,
			candidateFoodId: null,
			sharedCompounds: [] as [],
		}
		const evidence = coconutEvidence()
		if (evidence.status !== 'available') throw new Error('Expected exact pair')
		mockedPairEvidence.mockResolvedValue(missing).mockResolvedValueOnce({
			...evidence,
			sharedCompounds: Array.from({ length: 17 }, (_, i) => ({
				id: String(i),
				name: 'Fixture ' + i,
			})),
		})
		const drawer = (options: (typeof candidate)[]) => (
			<>
				<CompoundComparison
					originalIngredient='Butter'
					substitutions={options}
				/>
				{options.map(option => (
					<CompoundExplanation
						key={option.name}
						originalIngredient='Butter'
						substitution={option}
					/>
				))}
			</>
		)
		const { rerender } = render(drawer([coconut, ...unresolved]))
		const summary = screen.getByTestId('compound-comparison')
		expect(summary).toHaveTextContent(
			vi ? 'Kiểm tra FooDB riêng' : 'FooDB checks are separate',
		)
		expect(
			await screen.findByText(
				vi
					? /17 hợp chất được ghi nhận ở cả hai/
					: /17 shared listed compounds/,
			),
		).toBeInTheDocument()
		const unresolvedText = vi
			? 'Chưa xác định được ID FooDB đáng tin cậy cho đúng cặp này, nên chưa so sánh hợp chất.'
			: 'No trusted FooDB IDs are resolved for this exact pair, so no compound comparison was made.'
		expect(screen.getAllByText(unresolvedText)).toHaveLength(2)
		expect(summary).toHaveTextContent(vi ? 'không xếp hạng' : 'do not rank')
		expect(summary).not.toHaveTextContent(
			/17|Chưa có dữ liệu để so sánh|Comparison data is unavailable/,
		)
		rerender(drawer(unresolved))
		expect(summary).toHaveTextContent(
			vi ? 'Kiểm tra FooDB riêng' : 'FooDB checks are separate',
		)
		expect(screen.queryByText(/17 shared listed compounds/)).toBeNull()
	},
)

it('renders exact-ID FooDB evidence in the substitution explanation consumer', async () => {
	mockedPairEvidence.mockResolvedValueOnce(coconutEvidence())

	await act(async () => {
		render(
			<CompoundExplanation
				originalIngredient='Butter'
				substitution={{
					...candidate,
					name: 'Coconut oil',
					productGraphIdentity: {
						status: 'resolved',
						originalFoodId: '667',
						candidateFoodId: '973',
					},
				}}
			/>,
		)
		await Promise.resolve()
	})

	const pairEvidence = screen.getByTestId('product-graph-pair-evidence')
	expect(pairEvidence).toHaveTextContent('foodb:1.0:food-id:667')
	expect(pairEvidence).toHaveTextContent('foodb:1.0:food-id:973')
	expect(pairEvidence).toHaveTextContent('alpha-Tocopherol')
	expect(pairEvidence).toHaveTextContent('foodb:1.0:compound-id:565')
	expect(pairEvidence).toHaveTextContent(
		'Listed presence does not establish amount, recipe fit, nutrition, flavor, allergen status, or safety.',
	)
	expect(mockedPairEvidence).toHaveBeenCalledWith(
		{ status: 'resolved', originalFoodId: '667', candidateFoodId: '973' },
		'Butter',
		'Coconut oil',
		expect.anything(),
	)
})

it('refreshes pair evidence when exact source names change without changing IDs', async () => {
	mockedPairEvidence.mockClear()
	const firstEvidence: PairEvidence = {
		status: 'available',
		originalFoodId: '667',
		candidateFoodId: '973',
		originalName: 'Butter',
		candidateName: 'Coconut oil',
		originalCompoundCount: 1,
		candidateCompoundCount: 1,
		provenance: {
			manifestSha256:
				'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
			nodesSha256:
				'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
			edgesSha256:
				'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
			source: 'FooDB 1.0',
			releaseDate: '2020-04-07',
			license: 'CC BY-NC 4.0',
			scope: 'Top-255 profile scope; export-eligible edges only',
			interpretation:
				'Missing relations are unknown; presence is not quantity or substitution evidence.',
		},
		sharedCompounds: [
			{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
		],
	}
	mockedPairEvidence.mockResolvedValueOnce(firstEvidence)
	const identity = {
		status: 'resolved' as const,
		originalFoodId: '667',
		candidateFoodId: '973',
		originalFoodName: 'Butter',
		candidateFoodName: 'Coconut oil',
	}
	const view = render(
		<CompoundExplanation
			originalIngredient='Butter'
			substitution={{
				...candidate,
				name: 'Coconut oil',
				productGraphIdentity: identity,
			}}
		/>,
	)
	await screen.findByText(
		'Listed presence does not establish amount, recipe fit, nutrition, flavor, allergen status, or safety.',
	)
	expect(screen.getByTestId('product-graph-pair-evidence')).toHaveTextContent(
		'alpha-Tocopherol',
	)

	await act(async () => {
		view.rerender(
			<CompoundExplanation
				originalIngredient='Butter'
				substitution={{
					...candidate,
					name: 'Coconut oil',
					productGraphIdentity: {
						...identity,
						candidateFoodName: 'Coconut oil variant',
					},
				}}
			/>,
		)
	})

	expect(mockedPairEvidence).toHaveBeenCalledTimes(2)
	expect(mockedPairEvidence).toHaveBeenLastCalledWith(
		{ ...identity, candidateFoodName: 'Coconut oil variant' },
		'Butter',
		'Coconut oil',
		expect.anything(),
	)
	expect(
		screen.getByTestId('product-graph-pair-evidence'),
	).not.toHaveTextContent('alpha-Tocopherol')
	expect(screen.getByText('Checking the exact source IDs…')).toBeInTheDocument()
})

it('uses exact FooDB evidence instead of conflicting degraded AI compound text', async () => {
	mockedPairEvidence.mockResolvedValueOnce({
		status: 'available',
		originalFoodId: '667',
		candidateFoodId: '973',
		originalName: 'Butter',
		candidateName: 'Coconut oil',
		originalCompoundCount: 69,
		candidateCompoundCount: 17,
		provenance: {
			manifestSha256:
				'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
			nodesSha256:
				'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
			edgesSha256:
				'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
			source: 'FooDB 1.0',
			releaseDate: '2020-04-07',
			license: 'CC BY-NC 4.0',
			scope: 'Top-255 profile scope; export-eligible edges only',
			interpretation:
				'Missing relations are unknown; presence is not quantity or substitution evidence.',
		},
		sharedCompounds: [
			{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			...Array.from({ length: 16 }, (_, index) => ({
				id: `foodb:1.0:compound-id:${566 + index}`,
				name: `Mock compound ${index + 1}`,
			})),
		],
	})

	await act(async () => {
		render(
			<CompoundExplanation
				originalIngredient='Butter'
				substitution={{
					...candidate,
					name: 'Coconut oil',
					compoundExplanation: {
						success: false,
						degraded: true,
						explanation: 'Compound evidence is temporarily unavailable.',
					},
					evidenceAssessment: {
						originalIngredient: 'Butter',
						candidateIngredient: 'Coconut oil',
						recommendationStatus: 'unverified',
						evidenceStatus: 'unavailable',
						recipeFit: 'not_evaluated',
						contextProvided: true,
						sourceAuthority: null,
						sourceSha256: null,
					},
					productGraphIdentity: {
						status: 'resolved',
						originalFoodId: '667',
						candidateFoodId: '973',
					},
				}}
			/>,
		)
		await Promise.resolve()
	})

	const explanation = screen.getByTestId('compound-explanation')
	expect(explanation).toHaveTextContent('alpha-Tocopherol')
	expect(explanation).toHaveTextContent('17 shared listed compounds')
	expect(explanation).toHaveTextContent(
		'Recommendation: not independently verified.',
	)
	expect(explanation).toHaveTextContent(
		'Recipe or step fit: not evaluated, even though context was provided.',
	)
	expect(explanation).not.toHaveTextContent(
		'Compound evidence is temporarily unavailable.',
	)
	expect(explanation).not.toHaveTextContent('Compound overlap unavailable')
	expect(explanation).not.toHaveTextContent('unavailable for this exact pair')
	expect(mockedPairEvidence.mock.calls[0][3]).toBeInstanceOf(AbortSignal)
})

it('aborts the old pair request and hides its pending result after context changes', async () => {
	let resolveOldRequest: ((value: PairEvidence) => void) | undefined
	mockedPairEvidence.mockReturnValueOnce(
		new Promise<PairEvidence>(resolve => {
			resolveOldRequest = resolve
		}),
	)
	const { rerender } = render(
		<CompoundExplanation
			originalIngredient='Butter'
			substitution={{
				...candidate,
				name: 'Coconut oil',
				productGraphIdentity: {
					status: 'resolved',
					originalFoodId: '667',
					candidateFoodId: '973',
				},
			}}
		/>,
	)
	const oldSignal =
		mockedPairEvidence.mock.calls[mockedPairEvidence.mock.calls.length - 1]?.[3]
	expect(oldSignal?.aborted).toBe(false)

	rerender(
		<CompoundExplanation
			originalIngredient='Lemon'
			substitution={{
				...candidate,
				name: 'Lime',
				productGraphIdentity: {
					status: 'resolved',
					originalFoodId: '54',
					candidateFoodId: '53',
				},
			}}
		/>,
	)

	expect(oldSignal?.aborted).toBe(true)
	await act(async () => {
		resolveOldRequest?.({
			status: 'unresolved',
			originalFoodId: '667',
			candidateFoodId: '973',
			sharedCompounds: [],
		})
		await Promise.resolve()
	})
	expect(screen.queryByText(/foodb:1\.0:food-id:667/)).toBeNull()
})

it('states that an unresolved AI suggestion was not compared by guessed name', async () => {
	mockedPairEvidence.mockResolvedValueOnce({
		status: 'unresolved',
		originalFoodId: null,
		candidateFoodId: null,
		sharedCompounds: [],
	})
	await act(async () => {
		render(
			<CompoundExplanation
				originalIngredient='Butter'
				substitution={{ ...candidate, name: 'Coconut oil' }}
			/>,
		)
		await Promise.resolve()
	})

	expect(
		screen.getByText(
			'No trusted FooDB IDs are resolved for this exact pair, so no compound comparison was made.',
		),
	).toBeInTheDocument()
	expect(mockedPairEvidence).toHaveBeenCalledWith(
		undefined,
		'Butter',
		'Coconut oil',
		expect.anything(),
	)
})

it('shows unavailable metrics and no independent safety or grounded claim', () => {
	render(
		<>
			<CompoundExplanation
				originalIngredient='butter'
				substitution={candidate}
			/>
			<CompoundComparison
				originalIngredient='butter'
				substitutions={[candidate, { ...candidate, name: 'canola oil' }]}
			/>
		</>,
	)
	expect(screen.getByText('Compound overlap unavailable')).toBeInTheDocument()
	expect(screen.getAllByText(/Unavailable/).length).toBeGreaterThan(2)
	expect(screen.getByTestId('compound-comparison-empty')).toHaveTextContent(
		'No overlap',
	)
	expect(
		screen.getByTestId('compound-comparison').querySelector('.grid-cols-1'),
	).toBeNull()
	expect(
		screen.queryByText(
			/0% shared|Chemistry-grounded|Allergen profile compatible/,
		),
	).toBeNull()
})

it('opens the pinned FooDB compare with both exact suggestion names prefilled', () => {
	render(
		<CompoundExplanation
			originalIngredient='butter / ghee'
			substitution={{
				...candidate,
				name: 'olive oil, extra-virgin',
			}}
		/>,
	)

	expect(
		screen.getByRole('link', { name: 'Find these names in FooDB' }),
	).toHaveAttribute(
		'href',
		'/explore/graph?original=butter%20%2F%20ghee&candidate=olive%20oil%2C%20extra-virgin',
	)
})

it('shows evidence status for the exact pair without implying suitability', () => {
	render(
		<CompoundExplanation
			originalIngredient='Greek yogurt'
			substitution={{
				...candidate,
				name: 'Coconut milk yogurt',
				evidenceAssessment: {
					originalIngredient: 'Greek yogurt',
					candidateIngredient: 'Coconut milk yogurt',
					recommendationStatus: 'unverified',
					evidenceStatus: 'unavailable',
					recipeFit: 'not_evaluated',
					contextProvided: true,
					sourceAuthority: null,
					sourceSha256: null,
				},
			}}
		/>,
	)

	const assessment = screen.getByTestId('recommendation-evidence-assessment')
	expect(assessment).toHaveTextContent(
		'Pair: Greek yogurt → Coconut milk yogurt',
	)
	expect(assessment).toHaveTextContent(
		'Recommendation: not independently verified.',
	)
	expect(assessment).toHaveTextContent('unavailable for this exact pair')
	expect(assessment).toHaveTextContent(
		'not evaluated, even though context was provided',
	)
})

it('does not display evidence attached to a different ingredient pair', () => {
	render(
		<CompoundExplanation
			originalIngredient='Heavy cream'
			substitution={{
				...candidate,
				evidenceAssessment: {
					originalIngredient: 'Greek yogurt',
					candidateIngredient: 'olive oil',
					recommendationStatus: 'unverified',
					evidenceStatus: 'compound_presence_only',
					recipeFit: 'not_evaluated',
					contextProvided: false,
					sourceAuthority: 'Pinned FooDB subset',
					sourceSha256: 'a'.repeat(64),
				},
			}}
		/>,
	)

	expect(
		screen.queryByTestId('recommendation-evidence-assessment'),
	).not.toBeInTheDocument()
})

it('keeps partially populated metrics readable in a responsive layout', () => {
	const partialCandidate = {
		...candidate,
		compoundExplanation: {
			isGrounded: true,
			overlapPercent: 24,
			explanation: 'Recorded presence overlap only.',
			substituteNutrition: { calories: 120, fat: null, protein: 2.5 },
		},
	}
	render(
		<CompoundComparison
			originalIngredient='butter'
			substitutions={[partialCandidate, { ...candidate, name: 'canola oil' }]}
		/>,
	)

	expect(screen.queryByTestId('compound-comparison-empty')).toBeNull()
	expect(screen.getByText('24%')).toBeInTheDocument()
	expect(screen.getByText('120')).toBeInTheDocument()
	expect(
		screen.getByTestId('compound-comparison').querySelector('.grid-cols-1'),
	).toBeInTheDocument()
	expect(screen.getByTestId('compound-comparison').textContent).toContain(
		'Unavailable',
	)
})

it('does not display absent confidence as a numeric score', () => {
	const unscored = { ...candidate, ratio: null, confidenceScore: null }
	render(
		<CompoundExplanation originalIngredient='butter' substitution={unscored} />,
	)

	expect(screen.queryByText(/\d+%/)).toBeNull()
	expect(screen.queryByText('1:1')).toBeNull()
})

it.each(['resolved', 'unresolved', 'unavailable'] as const)(
	'hides legacy proposal figures when the exact-pair identity is %s',
	async status => {
		const proposal = {
			...candidate,
			name: 'Coconut oil',
			compoundExplanation: {
				isGrounded: true,
				overlapPercent: 87,
				sharedCompounds: [{ name: 'Invented compound' }],
				explanation: 'Unverified legacy explanation',
				substituteNutrition: { calories: 888 },
			},
			productGraphIdentity:
				status === 'resolved'
					? { status, originalFoodId: '667', candidateFoodId: '973' }
					: { status, originalFoodId: null, candidateFoodId: null },
		}
		if (status === 'resolved')
			mockedPairEvidence.mockResolvedValue(coconutEvidence())
		render(
			<>
				<CompoundExplanation
					originalIngredient='Butter'
					substitution={proposal}
				/>
				<CompoundComparison
					originalIngredient='Butter'
					substitutions={[proposal, { ...proposal, name: 'Other oil' }]}
				/>
			</>,
		)
		if (status === 'resolved') {
			await waitFor(() =>
				expect(
					screen.getByTestId('product-graph-pair-evidence'),
				).toHaveTextContent('alpha-Tocopherol'),
			)
		}
		expect(screen.getByTestId('compound-comparison-empty')).toHaveTextContent(
			'FooDB checks are separate',
		)
		expect(screen.queryByText('87%')).toBeNull()
		expect(screen.queryByText('888')).toBeNull()
		expect(screen.queryByText('Invented compound')).toBeNull()
		expect(screen.queryByText('Unverified legacy explanation')).toBeNull()
	},
)

it('hides legacy figures when only an evidence assessment is present', () => {
	render(
		<CompoundExplanation
			originalIngredient='Butter'
			substitution={{
				...candidate,
				compoundExplanation: { isGrounded: true, overlapPercent: 87 },
				evidenceAssessment: {
					originalIngredient: 'Butter',
					candidateIngredient: 'olive oil',
					recommendationStatus: 'unverified',
					evidenceStatus: 'unavailable',
					recipeFit: 'not_evaluated',
					contextProvided: false,
					sourceAuthority: null,
					sourceSha256: null,
				},
			}}
		/>,
	)
	expect(
		screen.getByText(/Unverified proposal figures are hidden/),
	).toBeInTheDocument()
	expect(screen.queryByText('87%')).toBeNull()
})

it.each(['en', 'vi'])(
	'labels the source score and its limits in %s',
	locale => {
		mockLocale = locale
		render(
			<CompoundExplanation
				originalIngredient='butter'
				substitution={{ ...candidate, confidenceScore: 0.88 }}
			/>,
		)
		const score = screen.getByTestId('suggestion-source-score')
		expect(score).toHaveTextContent(
			locale === 'vi'
				? 'Điểm đề xuất từ nguồn: 0.88'
				: 'Source suggestion score: 0.88',
		)
		expect(score).toHaveTextContent(
			locale === 'vi'
				? 'chưa xác minh độ phù hợp'
				: 'does not verify recipe fit or allergen safety',
		)
		expect(screen.queryByRole('progressbar')).toBeNull()
		expect(screen.queryByText(/strong match|workable match/)).toBeNull()
	},
)

it.each([null, NaN, Infinity, -0.1, 1.1])(
	'omits invalid or absent source score %s',
	score => {
		render(
			<CompoundExplanation
				originalIngredient='butter'
				substitution={{ ...candidate, confidenceScore: score }}
			/>,
		)
		expect(screen.queryByTestId('suggestion-source-score')).toBeNull()
	},
)

it('uses the same source-score boundary in legacy comparison cards', () => {
	render(
		<CompoundComparison
			originalIngredient='butter'
			substitutions={[
				{
					...candidate,
					confidenceScore: 1,
					compoundExplanation: {
						isGrounded: true,
						overlapPercent: 24,
						substituteNutrition: { calories: 100, protein: null },
					},
				},
				{
					...candidate,
					name: 'canola oil',
					confidenceScore: 0,
					compoundExplanation: {
						isGrounded: true,
						overlapPercent: 24,
						substituteNutrition: { calories: 100, protein: null },
					},
				},
			]}
		/>,
	)

	const comparison = screen.getByTestId('compound-comparison')
	expect(comparison).toHaveTextContent('Source suggestion score: 1')
	expect(comparison).toHaveTextContent('Source suggestion score: 0')
	expect(comparison).not.toHaveTextContent(/strong match|workable match/)
	expect(comparison).not.toHaveTextContent(/confidence|suitability/)
})
it.each(['en', 'vi'])(
	'shows the source incompleteness warning on the recipe card in %s',
	async locale => {
		mockLocale = locale
		mockedPairEvidence.mockResolvedValue({
			...coconutEvidence(),
			overlapMayBeIncomplete: true,
		} as PairEvidence)
		render(
			<CompoundExplanation
				originalIngredient='Butter'
				substitution={{
					...candidate,
					name: 'Coconut oil',
					productGraphIdentity: {
						status: 'resolved',
						originalFoodId: '667',
						candidateFoodId: '973',
					},
				}}
			/>,
		)
		expect(
			await screen.findByText(
				locale === 'en'
					? 'The source export withheld additional known links for one or both foods. This overlap may be incomplete.'
					: 'Bản xuất nguồn đã giữ lại một số liên kết đã biết của một hoặc cả hai thực phẩm. Phần giao có thể chưa đầy đủ.',
			),
		).toBeVisible()
	},
)
