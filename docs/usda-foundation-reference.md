# USDA Foundation reference consumer

The substitution cards in recipe detail and Cook Now use the same
`USDAFoundationInlineDifference` component. It reads the bundled Foundation
index; it does not call the live FDC API. FooDB compound evidence remains a
separate source and identity namespace.

The current release contains 424 foods and 2,043 rows for six nutrient IDs
(1003, 1004, 1005, 1008, 1089, 1093). Eight real foods have no selected nutrient
rows. A missing row is unknown, not zero. A matching source form alone does not
guarantee that two records have a comparable nutrient.

Comparisons use the same source-native 100 g basis and matching nutrient IDs and
units. They are reference values, not recipe/serving totals or a recommendation.
Generic names, duplicate descriptions, duplicate FDC identities and incompatible
units do not establish a comparison. Whole-label inversions are explicitly listed
in `src/lib/usda-foundation.ts`; preparation-context handling does not strip
qualifiers or infer a general synonym match.

Finite reported zero, missing amount, a positive quantification bound and a
negative source value are distinct. FDC documents censored values as amount zero
with a separate LOQ bound. This consumer hides exact differences for censored,
missing, invalid and negative source values. It preserves negative values visibly
with an explanation. The current snapshot has ten negative carbohydrate-by-
difference rows; these are not clamped to zero. Unknown/invalid LOQ values never
become an exact zero. Data from a previous ingredient pair or preparation context
must not persist on a new pair. A chunk-loading failure has an explicit retry.

Regenerate the index and labels from the authorized downloaded source files:

```sh
node scripts/generate-usda-foundation-index.mjs \
  /data/FoodData_Central_foundation_food_json_2026-10-29.json \
  /tmp/usdaFoundationIndex.json \
  /data/FoodData_Central_foundation_food_json_2026-10-29.zip \
  /tmp/usdaFoundationLabels.json
node --test scripts/generate-usda-foundation-index.contract.mjs
```

The generator computes JSON and ZIP digests from the supplied bytes. It preserves
empty selected profiles and original descriptions, rejects duplicate identities
or nutrient rows and never substitutes the JSON digest for the ZIP digest. The
CLI now takes the ZIP path, replacing the former optional digest arguments.
Before replacing the tracked files, independently check that the ZIP contains the
same JSON bytes and compare every selected row against that JSON. Generation
alone does not prove that two separately supplied files belong to the same release.

The source audit in monolith's local acceptance evidence performs those independent
checks. The frontend's tests cover all current record forms, every ordered pair
of unambiguous forms, and injected numeric/identity/load-state boundaries. That
does not constitute evaluation of nutritional suitability or clinical safety.

Source semantics: [USDA Foundation documentation](https://fdc.nal.usda.gov/Foundation_Foods_Documentation/).
