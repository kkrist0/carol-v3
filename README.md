# C.A.R.O.L. v3

This is the Expo/React Native client for C.A.R.O.L. The legacy `carol-v2` project remains unchanged and is retained as a functional reference during the migration.

The cross-platform client is in [`mobile/`](./mobile/). It uses Expo and React Native for iOS, Android, and web. Email/password Supabase sign-in, private per-user cloud state, the monthly dashboard, account management, transactions, category/group management, monthly budgets, savings goals, recurring payments, credit tracking, trips, investments, career, reports, archive, and settings are implemented. Google Drive integration remains future work.

## Run the client

```powershell
cd mobile
npm ci
npm run web
```

Check TypeScript and create the static web export with:

```powershell
npm run lint
npm run typecheck
npm run web:export
```

The static website is generated in `mobile/dist`.

## GitHub Pages

The workflow in `.github/workflows/deploy-carol-web.yml` exports the web client and deploys it to GitHub Pages on pushes to `main` or `master`. It derives the Expo web base path from the repository name. GitHub Pages must be configured to use GitHub Actions as its build and deployment source.

## Supabase backend

The first migration stores non-financial application state privately per authenticated user. The normalization migration creates dedicated tables for accounts, categories, transactions, groups, subcategories, and budgets, and retains a legacy JSON backup during transition.

The normalized operations migration moves account and transaction writes to row-level operations protected by RLS. Supabase computes the dashboard's monthly totals, recent transactions, per-account balances, and linked-transaction counts. The categories/budgets migration adds atomic category and group operations and a server-side monthly budget summary. Savings goals, recurring payments, and credits use dedicated RLS-protected tables; PostgreSQL RPCs handle goal contributions, recurring-payment recording, and atomic credit collection with linked-expense adjustments. The client handles rendering and formatting; it no longer sends the full financial state to save an individual normalized record. Account deletion detaches its references while preserving transaction history. The client still uses `load_my_app_state`/`save_my_app_state` for remaining non-financial state.

All seven migrations currently in the repository have been applied to the linked Supabase project and its migration history is aligned. The root `supabase/config.jsonc` is the CLI configuration; the CLI login is stored outside this repository. To inspect migration status:

```powershell
npx --yes supabase migration list --remote
```

Review every new migration before applying it to the production project. Keep production changes additive and data-preserving unless a separate change has been explicitly approved.

Do not put service-role keys, market-provider API keys, or Logo.dev secrets in client-side environment variables. The current quotes function uses public providers without keys; if a future provider requires credentials, configure them as server-side secrets. Supabase URL and publishable/anon key are client configuration only and must be protected by database Row Level Security.

Supabase Edge Functions are for external integrations or scheduled work, not ordinary CRUD or financial calculations:

- **Quotes and price history:** `supabase/functions/market-quotes` validates symbols and requires an authenticated user. It fetches equity/ETF data from Yahoo Finance and supported crypto from CoinGecko; no provider key is needed or exposed to the client. The client caches quotes for 15 minutes and saves returned history per account. Deploy it to the linked project with `npx --yes supabase functions deploy market-quotes`. Portfolio totals and performance calculations remain in the client/Postgres read models.
- **Logo.dev:** use a proxy only if its API key must remain private. Confirm provider terms and caching limits first.
- **Exchange rates:** consider a cached or scheduled function only if a shared, up-to-date rate source becomes necessary.
- **Recurring payments and credit reminders:** keep user-triggered payment recording and account/credit updates in Postgres transactions/RPC. A scheduled Edge Function is only justified if automatic reminders or payment generation are explicitly required; sending email also requires opt-in and a provider decision.
- **Google Drive:** keep OAuth and files user-specific. Consider an Edge Function only for a protected per-user token exchange/refresh, never for sharing one user's token with others.
- **Geocoding and place lookups:** keep client-side initially; add Edge caching/rate limits only if usage or provider constraints require it.

Row CRUD, report aggregates, account balances, budgets, savings-goal contributions, credit collection, and recording recurring payments belong in RLS-protected tables and Postgres RPCs, not Edge Functions. Credit reminders and the other unmigrated sections remain future work.

Copy `mobile/.env.example` to `mobile/.env` for local development and set the Supabase URL and publishable key. Enable email/password sign-in in Supabase Auth and configure its site URL and allowed redirect URLs for the deployed web app. Mobile email-confirmation deep links still need to be configured before production use.

For GitHub Pages, add repository Actions variables named `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never use the service-role key in the app or these public variables.

Google Drive will remain a user-authorized personal integration. Google Sheets will not be part of the new application.
