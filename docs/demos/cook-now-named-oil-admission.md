# Proposed named-oil scope for saved-diet Cook Now

**Local implementation and offline replay only.** The existing saved-diet stop remains the default for cases outside this exception.

The product FooDB identity catalog binds canonical ingredient names and compound-record provenance, not diet compatibility or packaged-item ingredients. The current curated pantry catalog has one Oil → Lard edge tagged `pork_allowed`; it supplies no positive vegetarian/no-pork oil rule. The AI non-major-allergen table is not a taxonomy of plant origins.

[Codex CXS 210-1999](https://workspace.fao.org/sites/codex/Standards/CXS%20210-1999/CXS_210e.pdf#page=3), §§2.1, 2.2 and 4, provides an independent, narrow fallback. It names coconut oil from coconut kernels and sunflower oil from sunflower seeds, defines virgin and cold-pressed forms, and excludes additives in those forms. The standard has separate allowances for other oils; a bare oil name or cooking product does not prove conformity.

Admission candidate: exact **virgin coconut oil** or **virgin sunflower oil** identities, for saved `vegetarian` and/or `no_pork` only, with a verified empty allergy list. This is about the standard's ingredient identity, not verification of the cook's bottle, additives, handling, recipe fit, or processing. Do not accept aliases, generic oils, flavored products, blends, brand names, maple syrup, or user-asserted diet claims. If the verified list includes any unsupported diet or allergy, keep pre-provider abstention. If none of the confirmed pantry names matches exactly, keep abstention.

The proxy sends only admitted pantry names and intersects returned candidates with that same set. It does not relay quantities, directions, safety claims or save receipts. The drawer independently refuses a contradictory response, checks its existing blocked-state rules, and shows the surviving names read-only with the source and product-label limitation.

Use the [examiner runbook](cook-now-cacio-examiner-runbook.md#replay-fresh-saved-maple-allergy-from-disposable-mongo) to set the saved Mongo fixture and AI checkout, then run the same route spec with `-t 'confirmed pantry diet'`. The fixed garlic-frying/virgin coconut and cornbread/virgin sunflower fixtures use known saved diets and identical mixed inventories with lard, unknown cooking fat, and a blend. Neither scope proves culinary fit. Generic maple stays stopped on this AI route; the independent author quote is unchanged.

Measured offline: blanket guard `176e9da6` returned zero for each of the two mixed fixtures without reaching ASGI. The selective version forwarded one admitted name per fixture; the fixed three-candidate provider slate was reduced to one by the existing current-step/pantry checks, and the proxy returned that exact name only as an origin-scoped reference. Explicit empty saved restrictions still retained Lard in its separate fixture. Mocked upstream adversarial controls confirmed the proxy also drops a returned name outside the admitted set, even when that name is on the origin list. This is a policy conformance replay, not a prevalence or culinary acceptance estimate.

## Technique regression and version ordering

See [the frozen four-case plan](../../scripts/fixtures/named-oil-peaks-v1.json), LF SHA-256 `95cc930b53a485ebe4da2f3eb2528177aa040f1b4e47669b57590530d401e386`. [King Arthur's meringue guidance](https://www.kingarthurbaking.com/blog/2018/05/17/meringue-rules#meringue-rule-1-don-t-let-any-egg-yolk-wind-up-in-your-bowl) supports the existing fat-versus-egg-white-foam rule. The two exact virgin oil forms now use that same predicate for clear affirmative whipping-to-peaks requests, without expanding the predicate to other recipes or ambiguous steps. The non-whipping griddle control checks reference reach only, not proof of substitution quality. The neutral fold control uses a fixed provider abstention.

Set `COOK_NOW_PROXY_PERSISTED_SETTINGS` as in the examiner runbook. Then use:

```powershell
$env:COOK_NOW_TECHNIQUE_AI_CHECKOUT = '<clean AI checkout>'
$env:COOK_NOW_TECHNIQUE_AI_SHA = '7df25f1676f9b138b8c52feab98d443e3aa06e26'
npm test -- --runInBand --runTestsByPath 'src/app/api/v1/[...aiPath]/__tests__/route.test.ts' -t 'frozen named-oil peak'
```

For any later authorized release, roll out and verify the AI producer first, then FE. In a mixed-version environment, FE does not show a named-oil reference until the grounded AI response carries `currentStepTechniquePolicy: egg-white-peaks-exact-fats-v1`. Older producers may return a candidate, but FE refuses that response. The marker identifies the predicate version only; it is not evidence of suitability.
