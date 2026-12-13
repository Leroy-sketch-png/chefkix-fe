# Cook Now → dish post → cooking-link response

Baseline: FE `49c21e0b22053f5a7b804bf51ff145036b6a4f47`, monolith `2fc4076ec1fec82b07c426580961477088d07521`.
Cook Now completion's “Post now” sends the session ID to the ordinary post composer. The composer creates a social dish post (`RECENT_COOK`, or `RECIPE_REVIEW` with a rating), then calls the separate session link. This does not publish a recipe.

The link service updates the post reward metadata and sends a Kafka event before recording the POSTED session. Its success envelope names the post and session and supplies the reward amount; it has **no applied-XP acknowledgement**. In the baseline replay, two rapid submits caused two creates/link calls and two 70-XP celebrations against the fixture. That does not establish two backend credits. The composer now locks synchronously, links once, reports that XP is unconfirmed, and uses one read-only reconciliation on a lost/rejected response. Only matching posted session + post IDs are conclusive for the **link**, not for XP delivery. Account/session changes or leaving the composer invalidate late UI effects. A successful social post remains successful even if the link can't be verified. The old pending/dashboard retry promise and unconsumed storage writes are removed.

From the monolith checkout with the cook-share exporter commit applied and Maven dependencies already cached:

```powershell
$receipt = Join-Path $env:TEMP 'chefkix-cook-share-xp-2fc4076e.json'
mvn -o -pl culinary -am '-Dtest=CookingSessionServiceTest#linkSessionPublishesLinkPostXpWithRecipeContext+linkSessionFailsBeforeAwardingXpWhenPostXpPersistenceFails+linkSessionRejectsWhenSessionAlreadyLinkedViaPostDeleted,RecipeHelperTest#sendXpEventWithBadgesPublishesRecipeContextForLinkingPost' '-Dsurefire.failIfNoSpecifiedTests=false' "-DcookShareReceiptPath=$receipt" test
```

From the matching FE checkout, with test dependencies installed:

```powershell
$env:COOK_SHARE_WIRE_TEST = '1'
$env:COOK_SHARE_WIRE_RECEIPT = Join-Path $env:TEMP 'chefkix-cook-share-xp-2fc4076e.json'
npm test -- --runInBand --runTestsByPath 'src/app/(main)/post/new/__tests__/create-post-guest-guard.test.tsx'
```

The optional export serializes the actual link service result in `ApiResponse`, completed/readback GET DTOs from the isolated fixture, and the real exception-handler envelopes for 409/500. Java mocks data stores, dependent services and Kafka; the FE page and cooking-session Axios client run normally behind an intercepted HTTP transport, with auth, moderation and social create mocked. Controls cover creation/link once despite duplicate taps; accepted link with XP unconfirmed; timeout with exact same post; different post; failed link with a still-completed session; session unavailable before link; and account change during the request. No post, recipe, XP credit, external traffic or real session was created.

The zero/no-reward controls alter only the reward fields of the synthetic receipts: explicit zero/no badge uses ordinary post success; a zero-field timeout readback only confirms the link and makes no promise about XP. The composer remains locked while dashboard navigation is pending.

The producer event key is deterministic per user/source/session, and the identity listener deduplicates that key. These checks don't certify concurrent server transactions, Kafka delivery, or exactly-once social creation after a lost create response. The pinned UI has no supported manual retry on an already-created post. When a link remains unverified, it directs the cook to the existing post instead of pretending the dashboard will retry or inviting a duplicate share. Durable recovery and definitive applied-XP status would require a separate server contract.

The authenticated header revalidates from the account profile after a successful cook and on dashboard entry. A matching post link (or matching session/post readback) starts up to three profile reads, immediately, then after waits of 1.5 s and 3.5 s, plus request latency. These are read-only; they neither retry the link nor attribute balance changes to it. A pending or recently successful read coalesces dashboard entry. The offline `cookCompletionBalance.test.ts` includes an earlier completion increase followed by a separate delayed balance increase, an account switch and a stop after the last scheduled read.
