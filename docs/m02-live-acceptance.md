# M-02 deployed acceptance

The opt-in runner exercises the real scan page, detector and graph without network mocks. Use an authorized test account and a deployment you are permitted to test. It reads the account profile and never changes it. For an allergy case, prepare a dedicated test account with the required flag beforehand.

Install the repository's development dependencies and Playwright Chromium. Provide `M02_LIVE_URL`, `M02_TEST_USER` and `M02_TEST_PASSWORD` through the environment. Optionally set `M02_BROWSER_EXECUTABLE` to an installed Chromium executable. Do not commit credentials, photos or private manifests.

```sh
node --test tests/scripts/m02-live-evidence-check.mjs
node scripts/m02-live-acceptance.mjs /private/manifest.json /private/result.json
```

The manifest lists operator-provided images with SHA-256 digests. Paths may be relative to the manifest.

```json
{
  "cases": [
    {
      "id": "operator-case-01",
      "file": "photo.jpg",
      "sha256": "replace-with-64-hex-characters",
      "label": "chicken",
      "expect": "suggestion",
      "requireYolo": true,
      "maxMachineMs": 3000
    }
  ]
}
```

`expect` accepts `suggestion`, `withheld` and `not-detected`. A withheld case confirms a returned label and checks that no suggestion card is shown. `requiredAllergen` additionally checks the signed-in profile and the graph response. A `not-detected` case checks only that the specified label is absent and no graph call has been made by the time the detector responds. The latter is not a complete false-positive assessment.

For suggestions, the runner checks the matching YOLO box in the same detector response, the graph request after confirmation, the first visible card and its resolved candidate and source link in the same graph response. The card title must be fully in the viewport and unobscured for a paint. `sourceInViewport` is recorded separately. Set `requireSourceInViewport` to require the link itself to be in view. Unconfirming must remove the graph panel.

`machineTotal` adds upload-to-confirmation-ready and confirmation-to-visible durations using the browser's monotonic clock. `confirmationWait` is reported separately and excluded. The runner's readiness measurement includes automation overhead. `maxMachineMs` is an optional strict upper bound for each case. A nonzero exit means at least one requested check failed. The report does not attest the deployed Git revision, validate source content independently, establish food safety or certify that supplied photos meet the fresh-cohort protocol.
