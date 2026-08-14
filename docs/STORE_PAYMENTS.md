# Store payments — do this before installing Stripe

Selling tools/agents inside the app is digital goods. Apple and Google IAP rules differ by region and changed in 2025–2026.

Do **not** add `@stripe/stripe-react-native` until:

1. Read current Apple External Purchase / US storefront rules
2. Read Google Play third-party billing rules for your regions
3. Decide Stripe Connect vs platform IAP (or a region split)
4. Pick Connect account type (Standard / Express / Custom) and commission %

Until then, `src/lib/marketplace/client.ts` can list/publish JSON tools to a tiny backend, but `paymentsEnabled()` stays `false`.
