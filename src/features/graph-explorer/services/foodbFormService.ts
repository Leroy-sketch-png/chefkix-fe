import { api } from '@/lib/axios'
import { API_PREFIX } from '@/constants'
import { validateFoodbFormEvidence } from '@/lib/foodb-form-reference'

export async function getFoodbFormEvidence(formId: string) {
	if (!/^FDF-[a-f0-9]{16}$/.test(formId))
		throw new Error('Invalid food form ID')
	const response = await api.get(
		`${API_PREFIX}/knowledge/product/food-forms/${formId}/compounds`,
	)
	const payload = response.data
	return validateFoodbFormEvidence(payload?.data ?? payload, formId)
}
