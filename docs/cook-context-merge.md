# Cook Now context dialog integration

The established Cook Now pantry, scan handoff, authored references and role-specific step workflow remain the default. The compact dialog is opt-in with build-time `NEXT_PUBLIC_COOK_CONTEXT_DIALOG_ENABLED=true`. This prevents the compact local UI from replacing the newer lead workflow during the merge. Existing demo containers are not rebuilt or redeployed by this merge.

Both paths consume the shared backend ingredient policy. The compact dialog disables AI when a graph candidate is `allow_bounded` **and** `selectionPolicy.mode=eligible`. A missing selection policy never grants selection. Locked candidates remain visible for explanation. A manual unknown choice requires `manual_confirmation`, a bound graph revision, the same result on recheck, and the existing manual-save callback. AI mixtures cannot use manual confirmation of their title to skip component screening. Every introduced component must be eligible before accepting an AI option.

`cook_context` remains an explicit product request mode after the protected research branch; it cannot bypass research authorization. Amounts and methods from the model remain labeled as estimates. USDA comparison is available in both Scan and the compact dialog, and the shared comparison displays calories, protein, carbohydrate and fat with per-side missing-data labels.

Historical acceptance packets describe their pinned runtime, not a rerun of this merge. See the merge verification report for code-level checks.
