The current source review covers all 79 canonical ChefKix seed identities and 59 directed substitution pairs. A source reference is not a measurement of the user's ingredient. There is no universal one-to-one join between FooDB and USDA.

| Current capability | Count | Meaning |
| --- | ---: | --- |
| Canonical names accepted by the FooDB identity resolver | 30 | Food-level source concepts; not a prepared-form composition profile |
| Seed pairs with both automatic FooDB IDs | 10 | Independent of USDA reference selection |
| Ingredients with reviewed FooDB original-form choices | 52 | Exact source tuples, explicitly selected; species/form conditions still apply |
| Ingredients with a positive eligible FooDB form choice | 35 | Missing evidence is not evidence of chemical absence |
| Ingredients with reviewed USDA food/product choices | 70 | 16 automatic reference choices, 42 need form selection, 12 need product selection |
| Ingredients with some reported food/product source | 73 | Includes two manufacturer labels and Thai FCD Horapha |
| Ingredients with input recipes only | 5 | Calculated ingredient inputs, not measured finished food |
| Ingredients with a source process requiring measured yield | 1 | Reduced tomato sauce has no invented final gram weight |

The complete USDA detail asset retains 9,485 native nutrient rows and 289 portion rows for 136 reviewed FDC IDs. The slim indexes contain 424 Foundation, 84 SR Legacy and 24 additional reviewed records; only declared ingredient references enter the candidate lists. All source values, units, nutrient IDs, missing values and censored values are preserved. Mass and volume bases are not compared without a measured density. Energy method IDs remain separate.

Source choices require the matching ingredient, form, part, species and product. For example, `all-purpose flour` retains its qualifier and cannot offer a whole-grain flour record. `Unsalted tops` does not establish that the cracker dough is unsalted. FooDB's coarse preparation metadata cannot establish a form absent from the original food title. Raw garlic cannot be inferred from a negated or already-cooked clove instruction.

FooDB Food 53 describes Key lime, Citrus aurantiifolia. Generic `lime` no longer inherits that ID. The v1 ChefKix registry is preserved as a historical artifact; current product and recipe source resolution both consult the reviewed v2 source catalog. Recipe response mapping also re-resolves saved labels so a stale stored ID cannot bypass the current policy; the read does not mutate the entity. Explicit `key lime` can resolve to Food 53. A selected original form under Food 53 also displays its species condition. All-purpose flour does not inherit the broad FooDB Flour identity through an alias.

Branded products require explicit FDC ID and source-hash confirmation. Manufacturer ingredients are displayed. A malformed source GTIN is retained and marked invalid rather than repaired by guessing digits. A valid GTIN check digit is only a format check, not product authentication. In particular, one selected panko contains wheat; another is a gluten-free product containing eggs. Source matching does not replace allergy filtering or substitution ranking.

The authored files are `chefkix-monolith/tools/ingredients/source-rules.json`, `source-semantic-review.json` and `completion-profile-rules.json`. The semantic review records a distinct condition for every one of the 79 identities. Builders fail when scope, source IDs, archive hashes, units, duplicate rows or normalization checks disagree.

From the workspace root:

```powershell
python chefkix-monolith/tools/ingredients/build-source-catalogs.py --check
python chefkix-monolith/tools/ingredients/extract-source-details.py --check
python chefkix-monolith/tools/ingredients/build-completion-profiles.py --check
python chefkix-monolith/tools/ingredients/audit-source-integrity.py
```

The independent integrity audit reads the complete pinned Branded and FooDB Content archives. It imports no builder conversion helpers. It compares native JSON/CSV records with shipped nutrient values, units, row IDs, portions, product metadata and exact form/compound row selection. This verifies source transcription, not correctness of every assertion inside an external database.

The source-integrity review is `output/source-integrity-audit-20261231/README.md`. The reviewed catalogs and code are now deployed to the local app at `http://localhost:3300`; no mapping database backfill was performed. The live verification report is `output/mapping-live-rollout-20270101/README.md`, with a searchable per-ingredient matrix at `output/mapping-live-rollout-20270101/live-mapping-79.html`. It records 79 live identity checks, 79 browser ingredient cases, 110 explicit FDC selections, 113 FooDB form API checks and 13 supplemental profile selections. Older coverage folders remain historical snapshots.
