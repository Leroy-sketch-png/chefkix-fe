# Cook Now author-option negation boundary

FE baseline `4a9fe19e44792d040ee150f6f70e56b0ed0dc4bb`. The Cook Now player and full ingredient dialog feed the recipe's ingredient name and step description into the production option parser. The active-step path also requires exact active/target identity and recipe ingredient membership; the other-step reference reuses the step parser. Standalone article or recipe notes are not passed as authored-option constraints. No curated note, rule data, new effect on candidate ranking, or source was injected into product code.

On baseline, the real drawer showed a recipe-listed option **and** its return action for both adversarial EN/VI negative `or`/ `hoặc` step strings after settings resolved. Those two strings are parser fixtures, not observed catalog records. The genuine seed Tiramisu step 5 (“Quick dip in espresso, don't soak”) serves as a non-inversion control; the genuine Overnight Oats seed step still renders the positive shortcut. Both come from `seed/seed.js` in infrastructure `cd7c8c5c8046ad4196f52e955f24b3352d9ba0a8`. No actual catalog negative option flip was verified.

The shared parser now refuses an explicit negative clause on either side of a supposed alternative. It does not rewrite source text or equate “no-salt” and “không đường” ingredient modifiers with a prohibition. The bare English “no” check also suppresses genuine unhyphenated qualifiers such as “no salt added tomatoes” or “no sugar added applesauce” if used in an alternative line. The original wording remains in the recipe; only the option card/shortcut is withheld. This is an intentionally bounded ambiguity check, not general negation understanding or evidence that the AI suggestion flow consumes authored restrictions.

```powershell
npm test -- --runInBand src/lib/explicit-recipe-option.test.ts src/components/cooking/__tests__/cooking-substitution-feedback.test.tsx
```

These are offline production-component tests with locale/profile/service fixtures; no browser, deployment, model call, recipe write, or actual swap.
