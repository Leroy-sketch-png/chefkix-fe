# Smart Substitute examiner walkthrough

**Purpose (about 3 minutes; not timed with an examiner):** one entrypoint to three separate, reproducible proofs: preserve a recipe-authored option before an AI request; withhold a source-defined technique conflict at the actual AI route; and render a pinned real FooDB pair through the real monolith graph reader/controller and the FE evidence card. These are independent boundaries—not one live, signed-in end-to-end result, and not proof of general substitution quality or safety.

## Three proof lanes and their limits

| Lane                                   | Pinned default revision                                                                            | What the checked test exercises                                                                                                                                                                                                                                                                                                                                                                                                                                     | What it does not establish                                                                                                                                                                                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authored alternative, Cacio e Pepe     | FE `87f80c5233656444a9d55d59d8f886f0f54c4a8c`                                                      | 390 px EN/VI Cook Now fixture shows the recipe's own `200 g Tonnarelli or spaghetti` full-recipe line; Pecorino is the negative control; suggestion-request count stays zero. The underlying catalog fields were separately observed in a read-only staging GET, recorded in [the source-alignment receipt](https://github.com/Leroy-sketch-png/chefkix-monolith/blob/2fd299d24979e4888c1016f55fb90fb4b3ae6498/evidence/lead-cooknow-source-alignment-20261210.md). | The Playwright API/auth responses are fixtures. It is not a live signed-in Cook Now session, and the recipe/source wording visible in the fixture is English even in the VI locale run. This is author-listed choice preservation, not an AI-generated replacement. |
| Technique conflict, egg-white whipping | AI `2ade0bf848a6a984d096bcca96d0fa203698779b`                                                      | The actual FastAPI route, parsing, normalization, policy, and response mapping run with an HTTPX `MockTransport` at the provider boundary. Full-step and partial-span olive-oil candidates are withheld; aquafaba is retained; unrelated, negated, and mixed-step controls remain.                                                                                                                                                                                  | No live inference/provider request. Retention is filter behavior, not a culinary or safety determination for aquafaba. The focused route test is source-defined conformance only.                                                                                   |
| Exact pair evidence, Banana Bread      | Monolith `e82e635125ec24bdbaff0e54ae11a52dfd3ffdd1`; FE `87f80c5233656444a9d55d59d8f886f0f54c4a8c` | The actual graph controller and reader load the tracked pinned FooDB bundle: Butter `667` → Coconut oil `973`, 17 shared listed compound IDs; Vegetable oil stays unresolved and receives no composition query. The mobile FE replay consumes those exact controller envelopes and renders the per-pair card/refusal.                                                                                                                                               | The suggestion and auth are reconstructed fixtures. This does not run live AI, auth enforcement, staging FE→backend traffic, cooking saves, or test recipe suitability, flavor, nutrition, allergen status, or safety.                                              |

The proposal's broader Smart Substitute acceptance sentence asks for a substitute suitable to dish context. These lanes show bounded behavior and source/evidence plumbing only; they do not satisfy that broader quality claim.

## Offline dietary and lifecycle check (review branch)

Verified replay pins: FE `02c9300a10ab20a5fc316cf828bfaf688c908a23` and monolith `2658f4e35f5bc1cf570d368e5a1ae6d624830c4d` (isolated local review branches, not default or staging). The FE suite passed 83/83 from a clean detached checkout with the unmodified settings envelopes from the Mongo run. The prior Cacio, technique and FooDB lanes below retain their independent pins.

From a clean checkout of this review branch, use Node 22 and the committed npm lockfile. Installation may need registry access; the test itself needs no browser, credentials, model, staging or private data:

```sh
npm ci --no-audit --no-fund
npm test -- --runInBand src/components/cooking/__tests__/cooking-substitution-feedback.test.tsx
```

This renders the actual Cook Now component and ingredient drawer. Read the named tests for: the Overnight Oats source quote with exact Maple syrup vs Plain yogurt vs empty pantry (EN/VI); the synthetic Oil/Lard quote under vegetarian, no-pork, unknown settings and a late reply from another account; and same-account return from another window, when a previous shortcut clears and a pending curated pantry check is discarded. The Overnight Oats quote remains readable after a vegetarian or no-pork setting arrives; the UI does not identify maple syrup as a conflict. Finished or fully added steps remove the actionable cue. No swap is saved in these cases.

The settings and pantry service responses are controlled fixtures. The attributed quote is still readable as recipe text when saved settings do not support an action. An empty settings result permits only the source/pantry cue, not dietary clearance. Focus/visibility revalidation does not guarantee instantaneous updates while the drawer stays continuously focused. This lane does not show live authorization, clinical effectiveness, calibrated coverage, or the proposal's comparative HGAT benefit.

For the paired server check, use JDK 21 and the monolith `codex/cook-now-diet-authority` review branch. With Maven dependencies already installed:

```powershell
mvn -o -pl identity,culinary -am '-Dtest=ProfileProviderPantryRestrictionsTest,SettingsServiceTest,PantrySubstitutionControllerTest' '-Dsurefire.failIfNoSpecifiedTests=false' test
mvn -o -pl application -am '-Dtest=PantryAccountAuthorityContractTest' '-Dsurefire.failIfNoSpecifiedTests=false' test
```

The application contract sends identical Oil/Lard requests through the real Spring security filters, controller, identity provider and curated policy. Expect guest 401; no saved settings → sourced match; vegetarian/no-pork → withheld; no profile or malformed list → unavailable. The same account is rechecked after its fixture settings change. The JWT decoder and repositories are fixtures, not live login or database traffic. In the separate FE replay, the actual pantry service and drawer consume corresponding response shapes at a mocked HTTP boundary: match shows the source and vegetarian warning, withheld and unavailable show no candidate/source, and none records a swap. These are complementary offline checks, not one running FE-to-server browser session.

### Portable C3 replay: confirmed-pantry profile, no Mongo

From the FE checkout, with Node/Jest and the AI Python dependencies already installed:

```powershell
node scripts/run-c3-examiner.cjs '<clean AI checkout at 3496ef60c39c93d42e563ec1a23e335900bfb9e9>'
```

Success prints `PASS: actual FE proxy → ASGI; 3 fixed responses, 1 unknown profile stopped before AI.`
Pass the AI checkout root, not a subdirectory. Missing input, wrong AI revision, dirty FE tracked files,
environment files, missing runtime dependencies, and a skipped test are failures.
Dependencies may require a prior installation; the replay does not download or install anything.

This is the short examiner proof: tracked **synthetic** account/profile HTTP responses, actual signed FE
proxy and real in-process ASGI, fixed provider responses via MockTransport. The harness rejects unexpected
FE destinations and disables Python network operations (except the internal asyncio wakeup pair).
With a synthetic saved maple flag, the same five fixed proposals yield rice milk, soy milk and vanilla extract
under `unavailable`; the unresolved blend and maple syrup are absent. Strict `allergy` retains only rice milk
and soy milk, explicit empty settings retain all five, and an unknown profile returns 503 without an AI
request. No output is evidence of a useful cooking replacement or allergy clearance.

No Mongo, machine-local export, credentials, live request, model inference or rendered UI is needed.
This does **not** validate persistence. The optional actual disposable Mongo proof below is separate.

### Portable liquid-role replay: separate bilingual engineering proof

Use the FE `codex/liquid-role-fe-review` local review checkout and the clean
AI `codex/lead-liquid-role` checkout at `f5d9b8521271fd35e5e205d6fb56c53058a23d8a`.
These are local review revisions, not published defaults. With Git, Node.js 20,
FE dependencies (`npm ci`), and the AI checkout's supported Python and
`requirements.txt` dependencies available beforehand, run from the FE checkout:

```powershell
node scripts/run-liquid-role-examiner.cjs '<clean AI checkout root>'
```

Expected: `PASS: 6 fresh FE proxy/ASGI cases; 12 drawer renders (6 each in EN and VI).`
No environment variables, credentials, local data exports, database, staging, or
browser are needed. The command checks the exact AI commit and both clean checkout
roots; missing inputs, wrong pins, missing dependencies, or skipped tests fail.
It creates and cleans its own synthetic response handoff. Installation can require
network access; the replay does not install or download anything.

The actual FE proxy consumes synthetic auth/settings HTTP responses; the actual
in-process ASGI route sees fixed provider payloads via MockTransport, with outbound
network blocked in the Python harness. Jest renders the actual Cook Now drawer
from those exact generated envelopes. This is not a live or browser test:

- English decimal-amount and Vietnamese ml milk-to-batter instructions with adjacent instructions:
  soy and rice milk stay selectable, and pure vanilla extract is absent.
- Same step, extract-only pantry: zero suggested swaps, generic localized withholding,
  no allergy/whipping warning, and the existing “cooked without substitute” action.
- Separate vanilla flavoring step: the same extract remains selectable.

No swap is saved. These fixtures establish behavior for a bounded text rule, not that
the retained candidates work in every recipe or that all negation, quantities, or
instructions are recognized. The historical C3 replay above stays pinned to
`3496ef60` and retains its historical waffle expectation; do not run it against the
new role revision and interpret the changed expectation as a failed replication.

### Replay fresh saved maple allergy from disposable Mongo

Run a disposable MongoDB bound to `127.0.0.1` on a nondefault port. Do not point this test at a shared server. With the local Maven dependencies installed, pass that port explicitly (example uses `27139`):

```powershell
mvn -o -pl application -am '-Dtest=CookNowSavedSettingsMongoTest' '-Dsurefire.failIfNoSpecifiedTests=false' '-DcookNowTestMongoPort=27139' test
```

The test writes synthetic preferences through the actual authenticated settings PUT, reads them through GET and verifies the real stored records, including a profile-only maple allergy before a settings document exists. A serving-count-only edit preserves the saved allergy; explicit removal clears it in both stores without reverting servings; an unavailable profile yields no effective allergy list, rather than a confirmed empty list. The JWT decoder is a fixture; the test's randomly named database is dropped afterward. Copy the temporary path printed as `COOK_NOW_PERSISTED_PREFERENCES`, then run the real drawer tests from the FE checkout:

```powershell
$env:COOK_NOW_PERSISTED_PREFERENCES = '<temporary path printed by Maven>'
npm test -- --runInBand src/components/cooking/__tests__/cooking-substitution-feedback.test.tsx
Remove-Item Env:COOK_NOW_PERSISTED_PREFERENCES
```

The drawer tests consume the original settings GET envelopes at the service boundary. Stale empty auth flags cannot hide either saved maple allergy or the profile-only flag, and a stale nonempty auth snapshot cannot undo a verified removal. Vegetarian and no-pork still show the Overnight Oats source quote, not personal clearance or an automatic action. Loading or failed settings do not flash the quote; exact known saved allergy also suppresses ingredient-line and prior-step cards. The dairy-family test is a separate synthetic control. This does not simulate a crash between the two writes. No participant, real account, staging or model traffic.

The Mongo export from monolith `d0ad176c76824c66fd4bd1da3e2a829428e48b19` can also verify the actual Next.js confirmed-pantry proxy before the AI service boundary:

```powershell
$env:COOK_NOW_PROXY_PERSISTED_SETTINGS = '<temporary path printed by Maven>'
npm test -- --runInBand --runTestsByPath 'src/app/api/v1/[...aiPath]/__tests__/route.test.ts' -t 'same-account persisted settings'
Remove-Item Env:COOK_NOW_PROXY_PERSISTED_SETTINGS
```

The fixture deliberately diverges the two persisted stores in both directions. The test reuses the exact cooking-settings response and persisted profile flags at the mocked backend transport, confirms identical bearer binding and captures the actual outgoing request without contacting AI. Known restrictions from either read survive, a verified removal sends an empty list, and unknown settings stop before the AI request. The two reads are not atomic: a flag observed just before removal stays in that request. This verifies transmission of allergen flags, not saved-diet enforcement or candidate screening effectiveness.

To continue that same replay through the real ASGI parser and filter, keep the Mongo output variable set and use a **clean** local checkout of AI commit `7df25f1676f9b138b8c52feab98d443e3aa06e26` (based on default `edf98d2ca21179bf545781b56c94394d2e0b1801`). With the AI dependencies already installed for the Python executable on PATH:

```powershell
$env:COOK_NOW_L02_AI_CHECKOUT = '<clean AI checkout>'
$env:COOK_NOW_L02_AI_SHA = '7df25f1676f9b138b8c52feab98d443e3aa06e26'
npm test -- --runInBand --runTestsByPath 'src/app/api/v1/[...aiPath]/__tests__/route.test.ts' -t 'same-account persisted settings'
Remove-Item Env:COOK_NOW_PROXY_PERSISTED_SETTINGS, Env:COOK_NOW_L02_AI_CHECKOUT, Env:COOK_NOW_L02_AI_SHA
```

The only candidate is Maple syrup from a fixed provider HTTP fixture. The settings-only and profile-only flags each take the same candidate from one before filtering to zero after, with a withheld disposition; explicit clear retains it; unknown never reaches ASGI. Separately, the AI route tests show malformed flags (including a bare custom prefix mixed with a valid flag) return a generic 400 before provider work. This is an exact policy fixture, not a clinical outcome, a model-quality comparison or a claim about every legacy input path.

The same command also runs the saved-diet lane. It reuses the persisted vegetarian and no-pork settings with an explicitly empty client diet and a fixed Lard candidate. Known nonempty saved diets stop before ASGI because this AI route cannot verify dietary compliance; malformed or missing settings return 503. The verified empty saved-diet control still reaches ASGI and retains Lard in the fixture. The vegetarian Maple syrup control also stops at the proxy, documenting the loss of this ordinary AI option while the neutral recipe-author quote remains visible. These are pre-provider abstentions, not candidate-specific dietary judgments. The localized drawer validates the empty abstention envelope and offers no retry without context.

### What the examiner can claim

The signed proposal, _De-cuong-chi-tiet-KLTN-v4.docx_ (SHA-256 `961159f1314740e6557625d3f35cbc2bdfe6641fa33bf2cd5e173a13e042b26e`), calls for a recipe-context substitute and exclusion of options that violate the user's allergen profile. This replay covers an exact, source-backed pantry decision and refusal boundary for selected catalog and fixture cases. It implements part of the reproducibility and refusal work in operative SSoT §3 C5, not §8 calibrated-set validation. The current [LEAD backlog](https://github.com/Leroy-sketch-png/chefkix-monolith/blob/530a6aa8bd053680fe3a83cddbd3757c1b434f70/BACKLOG_LEAD.md) still separates the following decisions:

- L‑01: the locked comparison is descriptive; it does not establish the signed benefit of HGAT gating over concatenation. ARCHITECT owns the scope/power decision; do not rerun the locked cohort.
- C2/C3: retain the comparator, independent-label and calibration gates. The [existing-output pin receipt](https://github.com/Leroy-sketch-png/chefkix-monolith/blob/530a6aa8bd053680fe3a83cddbd3757c1b434f70/evidence/lead-c2-c3-existing-output-pins-20261211.md) is not unconditional matched-arm acceptance. This pantry demonstration establishes neither clinical safety nor calibrated coverage.
- C1-G5/L40 and C4/L‑03: the authored case, authorized independent human evidence, and supervisor/source decisions are separate gates. No cohort or participant evidence was accessed here.
- The signed **under 3 seconds** photo-to-suggestion requirement is separate, with MEMBER's M‑02 as the intake; a text-only drawer, detector-only timer or mocked response cannot prove it.

The bounded offline C5 recipe/pantry handoff is ready for review. A signed-in deployed artifact and a measured integrated photo journey are distinct acceptance evidence, not inferred from this run.

## Reproduce the three lanes from pinned clean checkouts

Dependency setup may access GitHub, Maven repositories, npm, or Playwright's browser download. Once installed, these focused checks make no provider/model or staging API calls. Use the exact commits below; do not silently substitute a newer default.

### 1. Real FooDB graph reader/controller; write temporary envelopes

Requires JDK 21. The monolith test reads the checked-in graph bundle and source archive, and writes the exact three response envelopes only to the OS temp directory so the FE replay can consume them. Treat these files as local test artifacts; do not commit or share them.

```powershell
git clone https://github.com/Leroy-sketch-png/chefkix-monolith.git
cd chefkix-monolith
git checkout e82e635125ec24bdbaff0e54ae11a52dfd3ffdd1
$replayDir = Join-Path $env:TEMP 'chefkix-foodb-examiner-20261211'
if (Test-Path $replayDir) { throw 'Choose a new empty temp directory; do not overwrite existing envelopes.' }
.\mvnw.cmd -pl culinary '-Dtest=FoodbProductGraphServiceTest#realPinnedArtifactResolvesButterCoconutPairAndServesBothCompositionsWithUnresolvedControl' '-Dchefkix.productGraph.realArtifactTest=true' "-Dchefkix.productGraph.replayEnvelopeDir=$replayDir" test
```

Expected: one test passes. The resolved pair is exact `667` → `973`; the unresolved Vegetable oil identity has no FooDB ID and no composition request. The graph reader checks its pinned manifest and source artifacts. No compound rows are printed by the test.

### 2. Mobile FE replay: Cacio, Banana Bread fixtures, and real-controller envelopes

Requires Node.js 20, npm, and Chromium. The Cacio VI branch localizes the option card and controls, but recipe title/step fixture text remains English. The Banana Bread suite includes both reconstructed-envelope controls and an opt-in case that consumes the real controller envelopes created above.

```powershell
git clone https://github.com/Leroy-sketch-png/chefkix-fe.git
cd chefkix-fe
git checkout 87f80c5233656444a9d55d59d8f886f0f54c4a8c
npm ci --no-audit --no-fund
npx playwright install chromium
$env:FOOD_GRAPH_REPLAY_ENVELOPES = Join-Path $env:TEMP 'chefkix-foodb-examiner-20261211'
npm run test:e2e -- tests/e2e/authored-recipe-option.spec.ts tests/e2e/smart-substitute-banana-bread-demo.spec.ts --project=mobile-iphone
```

On 2026-12-11, the four mobile tests passed (one Cacio EN/VI test and three Banana Bread boundary tests). The actual Cacio EN screenshot shows the authored 200 g option and the full-recipe quantity notice; the VI run localizes controls/card wording, while source recipe text remains English. The real-controller screenshots are `test-results/e2e/real-controller-coconut-mobile.png` and `test-results/e2e/real-controller-vegetable-mobile.png`; the separate reconstructed fixture controls also emit positive/unresolved screenshots. Cacio writes `cacio-e-pepe-authored-option-en-390px.png` and `cacio-e-pepe-authored-option-vi-390px.png` under its Playwright output directory. No suggestion/save/feedback request reached a live service.

The normal `npm run test:e2e` command was attempted twice on this Windows host. Next compiled and generated the static pages, but its standalone trace/copy step failed both times with `EBUSY` copying `asset_noto-sans-v27-latin-regular...ttf` into `.next/standalone`; therefore the normal standalone runner did **not** pass here. The repository config supports an external `PLAYWRIGHT_BASE_URL`, so the passing browser run used the same compiled app via a loopback `next start` process and direct Playwright invocation. `GET /welcome` returned 200 and all four tests above passed. Next printed its warning that `next start` is not the preferred server for `output: standalone`; treat the result as mobile browser proof against the compiled FE routes/specs, not a successful standalone packaging check. The relevant captured files remain in the local FE `test-results/e2e/` output directory and are not committed.

For this Windows trace-copy failure only, after the failed build has produced `.next/BUILD_ID`, use two PowerShell windows. Window 1:

```powershell
$env:PLAYWRIGHT_BASE_URL = 'http://127.0.0.1:3200'
npm run start -- --hostname 127.0.0.1 -p 3200
```

Window 2, from the same FE checkout, with the private graph envelopes generated in step 1:

```powershell
$env:PLAYWRIGHT_BASE_URL = 'http://127.0.0.1:3200'
$env:FOOD_GRAPH_REPLAY_ENVELOPES = Join-Path $env:TEMP 'chefkix-foodb-examiner-20261211'
npx playwright test --config=playwright.e2e.config.ts tests/e2e/authored-recipe-option.spec.ts tests/e2e/smart-substitute-banana-bread-demo.spec.ts --project=mobile-iphone
```

Stop the loopback server after the tests. The Banana Bread screenshot visibly contains a general “Comparison data is unavailable for these options” summary because Vegetable oil is unresolved; the Coconut oil per-pair card below it still shows 17 matched listed compound IDs. The summary is not a pair-level contradiction or a suitability ranking.

### 3. Actual AI route, offline provider transport

Requires Python and the AI repository's pinned test dependencies. This focused test parameterizes the actual free-only route over the full/partial conflict, retained controls, and unrelated cases; its autouse fixture rejects a provider HTTP client unless it uses `httpx.MockTransport`.

```powershell
git clone https://github.com/Leroy-sketch-png/chefkix-ai-service.git
cd chefkix-ai-service
git checkout 2ade0bf848a6a984d096bcca96d0fa203698779b
python -m pip install -r requirements.txt
python -m pytest tests/test_substitution_free_route.py::test_source_defined_egg_white_whipping_conflict_at_actual_free_api -q
```

Expected: nine parameterized cases pass. Olive oil is withheld for full and partial quoted spans when the actual step is beating egg whites to stiff peaks. Aquafaba is retained in the route fixture; that is not an independent safety or suitability finding. Negated, unrelated, and mixed-step controls are not overblocked.

## Recorded verification

- Monolith `e82e635125ec24bdbaff0e54ae11a52dfd3ffdd1`: the pinned real-artifact controller test passed **1/1**, including temporary envelope generation from the real graph reader.
- AI `2ade0bf848a6a984d096bcca96d0fa203698779b`: the actual free-route test passed **9/9** with only the provider HTTP transport mocked.
- FE `87f80c5233656444a9d55d59d8f886f0f54c4a8c`: **4/4** mobile browser tests passed through the repository's external-base-URL configuration after the standalone trace-copy failure described above.
- No live model/provider call, staging API request, user/session save, feedback event, or participant data was used. This is reproducible boundary evidence, not a product-quality or clinical/safety result.

## Optional live staging Cacio path

Recipe: [Cacio e Pepe](https://desktop-buiavs5.tail3c6ec8.ts.net/recipes/6afd5f083c6d3b37d144bb78). The anonymous recipe-page and read-only catalog GET returned HTTP 200 in the dated source receipt; the recipe has three ingredient lines and three steps. Use only an already-authorized staging account for a manual cooking flow; do not edit or save the recipe. This path is optional; the pinned browser tests above are the reproducible fallback and do not establish live signed-in behavior.

Use an existing authorized staging account for the interactive cook flow; credentials are deliberately not in this guide. If the account is not already signed in, sign in through the normal staging sign-in screen. The read-only page/API checks did not verify a signed-in live cooking session.

1. Open the recipe URL above.
2. Choose **Manage → Preview cooking → Let's Cook!** (Vietnamese: **Quản lý → Xem thử cách nấu → Bắt đầu nấu**).
3. Select step **2, Cook pasta**, then **All ingredients** (**Tất cả nguyên liệu**).
4. On **Tonnarelli or spaghetti**, choose **Find a substitute for Tonnarelli or spaghetti** (Vietnamese: **Tìm nguyên liệu thay thế cho Tonnarelli or spaghetti**).
5. Show the **Recipe-listed option** card: **200 g Tonnarelli or spaghetti** and the note that this amount is for the full recipe, not the amount remaining. This is the author-listed “Tonnarelli or spaghetti” line; it is not an AI-generated substitute, a ratio, or a recommendation to change the formula.
6. Close the dialog and open the same action for **Pecorino Romano**. There is no simple authored alternative on that line, so no recipe-listed-option card should appear.

No substitution is accepted, saved, or applied during this walkthrough. In the existing browser test, the suggestion endpoint is intercepted and the request count stays **zero** for both the authored-option case and the Pecorino negative control. That is a frontend test boundary; it is not a trace of live staging traffic.

## Claim boundary and sources

| Evidence                                             | Supports                                                                                                                                                   | Does not support                                                                                                                                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read-only staging GETs, 2026-12-10                   | The current page is reachable and the catalog record has the listed ingredients and steps.                                                                 | Signed-in Cook Now behavior or an exact running image digest.                                                                                                                                      |
| Existing Cacio Playwright test, rerun from FE `main` | Mobile EN/VI rendering with intercepted fixtures; authored alternative appears; Pecorino lacks that card; suggestion request count is zero in the fixture. | Live provider behavior, model quality, suitability, safety, or human comprehension.                                                                                                                |
| This combined walkthrough                            | Three independently pinned boundaries are reproducible with the commands above.                                                                            | It is not a single live integrated run, does not prove the deployed revision, and does not establish product-value, photo-to-suggestion latency, culinary quality, safety, or human comprehension. |

The signed proposal, _De-cuong-chi-tiet-KLTN-v4.docx_, “Chức năng” → “Chức năng dành cho Người dùng,” calls for “Gợi ý thay thế nguyên liệu thông minh” that recognizes image or text input and suggests a substitute fitting the dish context. The authored-option lane preserves a recipe-provided option before AI; the route lane demonstrates a narrow source-defined guard; and the graph lane demonstrates pair-specific identity and composition display. Together they still do not validate broad dish-context suitability, photo-to-suggestion latency, deployed signed-in integration, or product value. The [workspace SSoT §12](https://github.com/Leroy-sketch-png/chefkix-workspace/blob/master/academic_vision_and_strategy.md#12-product-proof-graph-explorer-endpoint-and-demonstration) separately requires clean-checkout/offline demo reproducibility and says runtime, accessibility and comprehension evidence remain necessary for product-value claims.
