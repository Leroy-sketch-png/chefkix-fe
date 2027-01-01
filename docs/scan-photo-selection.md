# Comparing Scan photos and Cook Now

Run on the local demo stack with Edge and the dedicated chef_minh fixture. The fixture needs an empty profile and no active cooking session. Set CHEFKIX_DEMO_PASSWORD through the environment. Set CHEFKIX_PHOTO_DIR to the directory containing garlic-01.jpg and garlic-02.jpg from the m02-supplement-20261215 image set. Set a different CHEFKIX_AUDIT_RUN directory for each run to keep the receipts separate.

1. Run `node scripts/verify-evidence-rules-photo.cjs` with the empty profile and no active recipe. Confirm that the upload produces real YOLO evidence, that no graph call happens before confirmation, and that the sourced garlic powder option can be selected.
2. Run `node scripts/verify-photo-selection-parity.cjs` for the same account. It starts Garlic Fried Rice at step 1 with egg, milk, sesame and soy restrictions. It replays the same declarations in both views and compares their backend decisions, selection permissions, matched groups and graph version. It restores the profile and abandons only the matching test session.
3. Inspect `parity.json` and the screenshots in the selected local output directory. The declarations are synthetic label text supplied after detecting garlic. The detector does not infer whey or cross-contact from the image.

## Observations on the local graph

Both photos had garlic as the highest-confidence detection. The second also yielded lower-scoring cabbage boxes. The single-ingredient UI only asked to confirm garlic.

| Case | Scan | Cook Now |
| --- | --- | --- |
| Garlic powder for the crispy slices | Locked for this step | Locked for this step |
| Garlic paste before entering a label | Manual confirmation | Manual confirmation |
| Garlic paste with whey 10% on the test label | Milk conflict, locked | Milk conflict, locked |
| Garlic paste with possible milk contact | Unknown, locked | Unknown, locked |
| Shallot | Hidden by the photo evidence filter | Eligible |

When a recommendation comes from a confirmed photo, the interface also requires a resolved target and a valid substitution guide or recipe example for the pair. The current shallot edge has no context sources. This accounts for the different visible lists. A manual choice retains the unverified allergy status. These tests cover the specified inputs only.
