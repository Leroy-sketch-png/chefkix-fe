import { api } from '@/lib/axios'
import { assessment } from './backend-allergen-contract'

// Exercise the real batch hook and its second, pre-apply policy read.
export function stubPolicyEndpoint(names: string[]) {
	const post = api.post.bind(api)
	const spy = jest.spyOn(api, 'post').mockImplementation(async (url, body, config) => {
		if (url !== '/api/v1/knowledge/ingredient-policy/evaluate') return post(url, body, config)
		const { original, candidates } = body as { original: string; candidates: string[] }
		const results = candidates.map(candidate => {
			const eligible = names.includes(candidate.toLowerCase())
			return { original, candidate, allergenAssessment: {
				...assessment(eligible ? 'allow_bounded' : 'unknown'),
				selectionPolicy: { mode: eligible ? 'eligible' : 'locked', reason: 'fixture' },
			} }
		})
		return { data: { success: true, data: { results } }, status: 200, statusText: 'OK', headers: {}, config: { headers: new (jest.requireActual('axios').AxiosHeaders)() } }
	})
	return () => spy.mockRestore()
}
