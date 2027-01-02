import { graphCkiForLookup } from '@/lib/ingredient-identity'
import type { IngredientIdentity } from '@/lib/types/recipe'

const identity = (values: Partial<IngredientIdentity>): IngredientIdentity => ({
	catalogId: 'chefkix-seed-ingredient-identities', catalogVersion: '1.0.0',
	resolution: 'graph_alias_only', chefkixIdentityId: 'CKI-0058', ...values,
})

it('uses the exact graph form before the older broad alias identity', () => {
	expect(graphCkiForLookup(identity({ graphCkiId: 'CKI-0096' }))).toBe('CKI-0096')
})

it('does not promote an old parent identity for a form variant', () => {
	expect(graphCkiForLookup(identity({ resolution: 'form_variant' }))).toBeUndefined()
	expect(graphCkiForLookup(identity({ resolution: 'canonical', chefkixIdentityId: 'CKI-0014' }))).toBe('CKI-0014')
})
