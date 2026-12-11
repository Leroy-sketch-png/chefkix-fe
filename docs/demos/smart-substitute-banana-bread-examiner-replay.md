# Smart Substitute examiner browser replay

## What this demonstrates

This reproducible, mobile-browser replay exercises the shipped recipe page and compound-evidence card for the real public Banana Bread catalog record (`6afd5f083c6d3b37d144bd18`). It demonstrates the UI contract: an exact resolved pair can display its pinned, presence-only FooDB evidence; an unresolved pair does not display a compound comparison. It is **not** a live AI, backend, cooking, safety, or substitution-suitability demonstration.

The signed project proposal (`De-cuong-chi-tiet-KLTN-v4.docx`, “Chức năng” → “Chức năng dành cho Người dùng”) specifies:

> “Gợi ý thay thế nguyên liệu thông minh: Nhận diện nguyên liệu từ ảnh chụp hoặc văn bản, gợi ý nguyên liệu thay thế phù hợp với ngữ cảnh món ăn.”
>
> “Xem giải thích hóa thực phẩm: Xem bảng phân tích các hợp chất hương vị chung giữa nguyên liệu gốc và nguyên liệu thay thế.”

The relevant product acceptance boundary is pair-specific identity and provenance: the positive case resolves Butter FooDB 667 → Coconut oil FooDB 973 and shows the existing evidence card; the negative case leaves that candidate unresolved and must not show a comparison. This replay does not claim that shared listed compounds establish flavor similarity or recipe fit.

## Reproduce from a clean checkout

Prerequisites: Node.js 20 (the repository CI version), npm, and Chromium for Playwright. The normal end-to-end script builds the Next.js app, prepares its standalone test server, and launches Playwright's `mobile-iphone` project.

```powershell
git clone https://github.com/Leroy-sketch-png/chefkix-fe.git
cd chefkix-fe
npm ci --no-audit --no-fund
npx playwright install chromium
npm run test:e2e -- tests/e2e/smart-substitute-banana-bread-demo.spec.ts --project=mobile-iphone
```

The test creates two screenshots under `test-results/e2e/`:

- `smart-substitute-banana-bread-positive-mobile.png` — Butter → Coconut Oil resolves to the pinned IDs and the 17-link presence-only card.
- `smart-substitute-banana-bread-unresolved-mobile.png` — the candidate remains visible, but exact pair identity is unresolved and no composition request or evidence card appears.

The flow is: open the Banana Bread recipe → choose **Find substitute for Butter** → inspect the reconstructed Coconut Oil proposal → inspect the exact-pair card or the unresolved refusal. The replay intercepts API requests and verifies suggestion, identity, and composition request counts. It also checks that no feedback/save request is sent.

## Fixture boundaries and evidence

- **Real, read-only catalog fields:** recipe ID, ingredient list, and authored step are reproduced from the public catalog GET. Butter (115 g) appears in the list; step 2 says “Melted butter, sugar, eggs, mashed banana.” The test does not write to the catalog or a cooking session.
- **Recorded aggregate/pins:** the exact 667→973 identity, 17 shared-listed-compound count, source manifest/node/edge hashes, and interpretation boundary are taken from the tracked [M-01 verification receipt](https://github.com/Leroy-sketch-png/chefkix-monolith/blob/master/evidence/member-m01-m02-m03-verification-20261209.md). The receipt records this as source evidence, not a suitability or safety result.
- **Reconstructed API fixtures:** suggestion response, pair-identity response, provenance envelope, and placeholder compound rows are returned by Playwright interception. The placeholder rows are explicitly named `RECONSTRUCTED PLACEHOLDER`; no raw FooDB compound rows are copied into the test. A visible banner labels the browser page `RECONSTRUCTED REPLAY · API fixtures, no live model or backend`.
- **Not exercised:** live authentication, AI/provider generation, deployed API calls, cooking-session persistence, physical-device behavior, actual baking, or the signed proposal’s end-to-end image-to-suggestion latency target. A passing run is an executable examiner walkthrough of the frontend evidence-card contract only.

The positive replay is useful for inspecting the screen and exact request/response contract. For live product behavior, use the normal authorized staging path and treat its actual service responses separately from these intercepted fixtures.

## Reproduce with real monolith controller responses (local only)

This second, opt-in path exercises the real monolith graph reader and controller against the pinned FooDB bundle, then feeds those exact temporary HTTP envelopes into the same FE mobile-browser test. The suggestion itself remains a reconstructed test response; no model/provider call, staging request, save, or feedback event occurs. This is stronger than the reconstructed-envelope replay above for the identity/composition boundary, but it is still not a live signed-in Cook Now session or a suitability/safety test.

Tested default revisions: monolith `136d0413ff6e9b3736830a9ffab278b9c6b9443c` and FE `38373d98e0f040d4699d296d8551865002d080c9`; both default-branch CI runs succeeded (monolith run `48706949571`, FE run `48707534541`). Use clean checkouts of these revisions and a local copy of the monolith's tracked, hash-pinned FooDB bundle and source archive. The monolith test locates those tracked files from the repository root. The generated envelopes contain source rows and must stay in the OS temporary directory; do not commit, upload, or share them.

In PowerShell, first generate the envelopes from the monolith checkout:

```powershell
cd chefkix-monolith
$replayDir = Join-Path $env:TEMP 'chefkix-foodb-replay-20261211'
.\mvnw.cmd -pl culinary '-Dtest=FoodbProductGraphServiceTest#realPinnedArtifactResolvesButterCoconutPairAndServesBothCompositionsWithUnresolvedControl' '-Dchefkix.productGraph.realArtifactTest=true' "-Dchefkix.productGraph.replayEnvelopeDir=$replayDir" test
```

Then, in the clean FE checkout, run the focused mobile test using that same temp directory:

```powershell
cd chefkix-fe
npm ci --no-audit --no-fund
$env:FOOD_GRAPH_REPLAY_ENVELOPES = Join-Path $env:TEMP 'chefkix-foodb-replay-20261211'
npm run test:e2e -- tests/e2e/smart-substitute-banana-bread-demo.spec.ts --project=mobile-iphone --grep 'local real-controller replay'
```

Expected result: one passing mobile test; Coconut Oil resolves Butter FooDB 667 → Coconut Oil 973 and shows 17 shared listed-compound links. Vegetable Oil remains unresolved, has no compound-comparison card, and triggers no composition request. The browser run verifies one reconstructed suggestion request and zero feedback/save requests. Screenshots are written to `test-results/e2e/real-controller-coconut-mobile.png` and `test-results/e2e/real-controller-vegetable-mobile.png`.

The monolith test calls the actual product pair-identity and composition controller methods backed by the real pinned graph reader. The FE test uses the real Cook Now component and product-graph client, loading only those three captured envelopes from the temp directory; it does not stub the resolver/composition payloads. The UI's broader “Compare substitutions” summary can remain unavailable when not every candidate has comparable data; that does not negate the positive per-pair card and does not imply that the unresolved option is equivalent or inferior.
