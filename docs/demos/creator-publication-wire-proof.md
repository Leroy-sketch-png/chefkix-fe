# Manual recipe publication → Cook Now contract replay

Run this in local monolith and frontend checkouts containing the creator-publication changes. Prerequisites: the repos' Java/Maven and Node/npm dependencies installed. The replay itself uses no running services, account credentials, or model calls.

In PowerShell, from the monolith root:

```powershell
$receipt = Join-Path $env:TEMP 'chefkix-creator-publication-wire.json'
mvn -o -q -pl culinary -am '-Dtest=CreatorPublicationWireTest' '-Dsurefire.failIfNoSpecifiedTests=false' "-DcreatorPublicationReceiptPath=$receipt" test
```

Then, from the frontend root:

```powershell
$env:CREATOR_RECIPE_WIRE_TEST = '1'
$env:CREATOR_RECIPE_WIRE_RECEIPT = Join-Path $env:TEMP 'chefkix-creator-publication-wire.json'
npm test -- --runInBand --runTestsByPath src/components/recipe/__tests__/RecipeCreateAiFlow.test.tsx -t 'backend recipe publication receipt'
```

Expected: the public recipe keeps its draft ID through publication, detail and session start. A different cook cannot read or start private, draft, or missing recipes; owner access remains. The UI neither announces publication nor navigates without confirmation; after a publish refusal it retries the same draft. A blank create acknowledgement causes no save or publish request.

The monolith exercises real publication, detail and session services and serializes their response envelopes. Repositories and moderation are test fixtures. The frontend runs the creator component and real detail/session clients against those envelopes at the HTTP-client seam. The unconfirmed publication and blank ID envelopes are deliberate fault inputs. This is not a live browser or database proof, and it is separate from the cook-to-post XP replay.
