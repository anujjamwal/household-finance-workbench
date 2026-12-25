---
name: household-finance
description: Open, configure, reprocess, and query the local-first Household Finance Workbench — deterministic statement ingestion, hybrid LLM categorization for unmapped merchants, Trips & Travel Intelligence, subscriptions & cancellations, merchant mapping, Gmail receipt verification, and optional Google Drive backup.
---

# Household Finance Workbench Skill

Use the `household-finance_household_finance` MCP tools whenever the user wants to set up folders, ingest or reprocess bank/credit card statements, categorize expenses, inspect trips & travel intelligence, cancel subscriptions, map merchants, generate LLM reports, back up analyses, or ask financial Q&A.

## First-Time Onboarding Checklist
Whenever the user is running in **Demo Mode** or asks to set up the plugin for their own finances, check `get_finance_summary(section="setup")` and ask the user for:
1. **Statements Folder (`statements_dir`)**: Local directory containing CSV exports from credit cards and bank accounts (AMEX, Apple Card, HSBC, Chase, Capital One, Citi, Discover, Bank of America, or generic bank/card CSVs).
2. **Analyses Folder (`analyses_dir`)**: Local directory where processed datasets (`audit_dataset.json`), Markdown audit reports, summaries, and saved LLM reports live—the **Reports** tab scans `analyses_dir` and `analyses_dir/reports/` directly to render every `.md` report live.
3. **Home City / Region Keywords (optional)**: Comma-separated home city/state keywords (e.g., `SEATTLE, BELLEVUE, WA`) and home ZIP codes so Travel Intelligence distinguishes local dining/Uber rides from away-from-home travel.
4. **Gmail Plugin (Optional — Receipt & Cancellation Enrichment)**: Check `list_plugin_accounts` to see if the official Gmail plugin (`antigravity-plugins-official/plugin/gmail`) is installed and connected. If connected and permitted by the user, use `gmail readonly search` to verify cryptic charges (PayPal/Amazon/Check receipts), confirm flight/hotel itineraries, and `gmail mutate create-draft` to draft subscription cancellation emails (never send without explicit confirmation). If not installed, suggest `antigravity-plugins-official/plugin/gmail`.
5. **Google Drive Backup (Optional)**: Ask whether the user wants to back up their processed dataset, overrides, and Markdown reports to Google Drive. If allowed:
   - Check whether the official Google Drive plugin (`antigravity-plugins-official/plugin/gdrive`) is installed and connected.
   - If not installed, search the marketplace / show `<plugin-card catalog-id="antigravity-plugins-official/plugin/gdrive"></plugin-card>` so the user can add and connect it.
   - Once connected, upload `audit_dataset.json`, `user_overrides.json`, and generated Markdown reports from `analyses_dir` into the user's configured Drive backup folder (default: `Household Finance Backups`).

Once folders are provided, call:
1. `manage_workspace(action="configure", statements_dir=..., analyses_dir=..., home_city_keywords=..., enable_gmail=..., enable_gdrive_backup=..., use_demo_data=false)`
2. `manage_workspace(action="reprocess")` to run the **Stage 1 Deterministic Ingestion & Categorization Pipeline** across all CSVs in `statements_dir`.
3. `open_finance_dashboard(tab="overview")` to show the live dashboard.

## Hybrid Categorization Workflow (Deterministic First + LLM for Unmapped)
- **Stage 1 (Deterministic — Automatic on Reprocess):** Vendor unmasking (`AplPay`, `TST*`, `SQ *`, `SP `, `PAYPAL *`, etc.), internal CC-payment deduplication, user persistent `merchant_rules`, high-confidence deterministic category/tag patterns (Restaurants, Coffee/Cafes, Food Delivery, Groceries, Clothes, Travel Airfare/Hotels/Rentals, Rideshare Uber/Lyft/Ola/Transit, Utilities, Insurance, Subscriptions, Kids, Healthcare, Mortgage/Housing), recurring subscription detection, and travel trip auto-detection.
- **Stage 2 (LLM — Only for Unmapped / Low-Confidence Charges):**
  1. Call `get_finance_summary(section="unmapped")` (or `query_transactions(classification_status="unmapped")`) to inspect only the remaining unmapped / ambiguous merchants.
  2. If Gmail is enabled, optionally search `gmail readonly search` for cryptic PayPal/Amazon/Check descriptors.
  3. Persist clean reusable rules in batch via `manage_merchant_mapping(action="batch_save", rules=[...])` or individual overrides via `recategorize_transaction(...)` so future reprocesses classify those merchants deterministically with zero LLM calls.

## Available MCP Tools (8 Tools)
- **`open_finance_dashboard`**: Opens/updates the interactive UI (`overview`, `spending`, `trips`, `subscriptions`, `transactions`, `merchants`, `reports`, `optimizer`, `alerts`, `setup`).
- **`query_transactions`**: Searches/filters all transactions (`flow`, `source`, `who`, `month`, `category`, `trip`, `tag`, `classification_status`).
- **`get_finance_summary`**: Fetches live JSON for `overview`, `tiers`, `monthly`, `trips`, `subscriptions`, `alerts`, `amex_perks`, `amazon`, `optimization`, `merchants`, `reports`, `setup`, or `unmapped`.
- **`recategorize_transaction`**: Persistently overrides a transaction's category/tier/merchant/trip tag (or creates a merchant rule).
- **`manage_merchant_mapping`**: `save`, `batch_save`, or `delete` persistent merchant normalization & categorization rules.
- **`manage_subscription`**: `update_status`, `add`, or `toggle_alert`.
- **`manage_trips`**: `save_trip`, `delete_trip`, `toggle_rollup`, or `assign_tx`.
- **`manage_workspace`**: `configure` (set folders, home region, Gmail/Drive preferences), `reprocess` (re-ingest all CSVs in `statements_dir` through the deterministic pipeline), or `save_report` (persist LLM Markdown report into the app & `analyses_dir`).

## Issues & Feedback
Direct users to report bugs or request new bank CSV parsers at:
https://github.com/anujjamwal/household-finance-workbench/issues/new
