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
