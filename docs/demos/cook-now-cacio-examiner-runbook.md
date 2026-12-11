# Cook Now examiner runbook: Cacio e Pepe

**Purpose (about 3 minutes; not timed with an examiner):** show one recipe-authored ingredient alternative in Cook Now before any AI substitution request. This is a small product walkthrough, not proof of the proposal's full smart-substitution outcome.

## Live staging path

Recipe: [Cacio e Pepe](https://desktop-buiavs5.tail3c6ec8.ts.net/recipes/6afd5f083c6d3b37d144bb78). The anonymous recipe-page GET returned HTTP 200 (`Cacio e Pepe | Chefkix`); the read-only catalog API GET also returned 200. The returned recipe contains three lines—200 g Tonnarelli or spaghetti, 150 g Pecorino Romano, and 2 tbsp Black pepper—and three steps: toast pepper, cook pasta, emulsify. Do not edit or save the recipe.

Use an existing authorized staging account for the interactive cook flow; credentials are deliberately not in this guide. If the account is not already signed in, sign in through the normal staging sign-in screen. The read-only page/API checks did not verify a signed-in live cooking session.

1. Open the recipe URL above.
2. Choose **Manage → Preview cooking → Let's Cook!** (Vietnamese: **Quản lý → Xem thử cách nấu → Bắt đầu nấu**).
3. Select step **2, Cook pasta**, then **All ingredients** (**Tất cả nguyên liệu**).
4. On **Tonnarelli or spaghetti**, choose **Find a substitute for Tonnarelli or spaghetti** (Vietnamese: **Tìm nguyên liệu thay thế cho Tonnarelli or spaghetti**).
5. Show the **Recipe-listed option** card: **200 g Tonnarelli or spaghetti** and the note that this amount is for the full recipe, not the amount remaining. This is the author-listed “Tonnarelli or spaghetti” line; it is not an AI-generated substitute, a ratio, or a recommendation to change the formula.
6. Close the dialog and open the same action for **Pecorino Romano**. There is no simple authored alternative on that line, so no recipe-listed-option card should appear.

No substitution is accepted, saved, or applied during this walkthrough. In the existing browser test, the suggestion endpoint is intercepted and the request count stays **zero** for both the authored-option case and the Pecorino negative control. That is a frontend test boundary; it is not a trace of live staging traffic.

## If staging sign-in is unavailable

Use the existing Cacio e Pepe browser test as the primary like-for-like fallback; it covers English and Vietnamese at a 390 px mobile viewport, the authored option, the Pecorino negative control, and zero suggestion requests. From a clean FE checkout with Node.js 20:

```powershell
npm ci --no-audit --no-fund
npx playwright install chromium
npm run test:e2e -- tests/e2e/authored-recipe-option.spec.ts --project=mobile-iphone
```

The test intercepts the sign-in and API routes and uses a reconstructed recipe fixture. Its ingredient lines and steps match the read-only public recipe GET; account, author, session and service responses are synthetic. It proves the UI path under those fixtures—not live authentication or backend behavior. Screenshot files are emitted in the test's nested output directory under `test-results/e2e/` as `cacio-e-pepe-authored-option-en-390px.png` and `cacio-e-pepe-authored-option-vi-390px.png`.

The [Banana Bread examiner replay](smart-substitute-banana-bread-examiner-replay.md) has both a reconstructed UI replay and an optional local replay using real pinned monolith controller responses. Neither is a substitute for this Cacio e Pepe authored-alternative path.

## Claim boundary and sources

| Evidence                                             | Supports                                                                                                                                                   | Does not support                                                                                                                                                              |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read-only staging GETs, 2026-12-10                   | The current page is reachable and the catalog record has the listed ingredients and steps.                                                                 | Signed-in Cook Now behavior or an exact running image digest.                                                                                                                 |
| Existing Cacio Playwright test, rerun from FE `main` | Mobile EN/VI rendering with intercepted fixtures; authored alternative appears; Pecorino lacks that card; suggestion request count is zero in the fixture. | Live provider behavior, model quality, suitability, safety, or human comprehension.                                                                                           |
| Staging operations snapshot                          | FE `main` was `8eacc12` with CI success; 13 GPD containers were running with zero reported issues.                                                         | The compact status reported `http=301` for its auto-deploy probe and did not expose a running FE digest; separate page/API GETs were 200. No signed-in runtime claim is made. |

The signed proposal, _De-cuong-chi-tiet-KLTN-v4.docx_, “Chức năng” → “Chức năng dành cho Người dùng,” calls for “Gợi ý thay thế nguyên liệu thông minh” that recognizes image or text input and suggests a substitute fitting the dish context. This authored-option walkthrough only shows a recipe's own alternative before AI; it does not meet or validate that broader criterion. The [workspace SSoT §12](https://github.com/Leroy-sketch-png/chefkix-workspace/blob/master/academic_vision_and_strategy.md#12-product-proof-graph-explorer-endpoint-and-demonstration) separately requires clean-checkout/offline demo reproducibility and says runtime, accessibility and comprehension evidence remain necessary for product-value claims.
