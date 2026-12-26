---
name: household-finance
description: Open, configure, reprocess, and query the local-first Household Finance Workbench — 3-folder Statements/Analyses/Config architecture, customizable breakdown categories & sublevels, cross-year Substring & Regex merchant rules, hybrid LLM categorization, By Vendor frequency & spend breakdowns, per-expense recategorization & notes, Trips & Travel Intelligence, subscriptions & cancellations, Gmail receipt verification, and optional Google Drive backup.
---

# Household Finance Workbench Skill

Use the `household-finance_household_finance` MCP tools whenever the user wants to set up folders, switch annual/named reports, ingest or reprocess bank/credit card statements, customize breakdown categories & sublevels, recategorize specific expenses with localized notes/tags, inspect vendor frequency & spend, manage trips & travel intelligence, track or cancel subscriptions, map merchants with Substring/Regex rules, generate or view Markdown reports, back up analyses, or ask financial Q&A.

## First-Time Onboarding Checklist
Whenever the user is running in **Demo Mode** or asks to set up the plugin for their own finances, check `get_finance_summary(section="setup")` and ask the user for:
1. **Statements Folder (`statements_dir`)**: Local directory containing CSV exports (supports per-year subdirectories like `Statements/2025/`, `Statements/2026/`, or flat CSVs) from AMEX, Apple Card, HSBC, Chase, Capital One, Citi, Discover, Bank of America, or generic bank/card CSVs.
2. **Analyses Folder (`analyses_dir`) & Report Name (`active_report_name`)**: Root directory where each named/annual report lives in its own subdirectory (e.g. `Analyses/2026/`), storing `audit_dataset.json`, `transaction_overrides.json`, Markdown audit reports, and `reports/`. The **Topbar Report Dropdown** automatically picks up the latest report, and the **Reports** tab renders `.md` files directly from disk.
3. **Shared Config Folder (`config_dir`, optional)**: Cross-year configuration folder parallel to `Statements/` and `Analyses/` (defaults automatically to sibling `Config/`). Stores `Config/categories.json` (customizable parent breakdown categories, ordered sublevels, icons, colors & default tags) and `Config/merchant_rules.json` (cross-year Substring & Regex merchant rules + tags used during statement processing).
4. **Home City / Region Keywords (optional)**: Comma-separated home city/state keywords (e.g., `SEATTLE, BELLEVUE, WA`) and home ZIP codes so Travel Intelligence separates local dining/Uber rides from away-from-home travel.
5. **Gmail Plugin (Optional — Receipt & Cancellation Enrichment)**: Check `list_plugin_accounts` to see if the official Gmail plugin (`antigravity-plugins-official/plugin/gmail`) is installed and connected. If connected and permitted by the user, use `gmail readonly search` to verify cryptic charges (PayPal/Amazon/Check receipts), confirm flight/hotel itineraries, and `gmail mutate create-draft` to draft subscription cancellation emails (never send without explicit confirmation). If not installed, suggest `antigravity-plugins-official/plugin/gmail`.
6. **Google Drive Backup (Optional)**: Ask whether the user wants to back up their processed datasets, `Config/` rules/categories, localized overrides, and Markdown reports to Google Drive. If allowed:
   - Check whether the official Google Drive plugin (`antigravity-plugins-official/plugin/gdrive`) is installed and connected.
   - If not installed, search the marketplace / show `<plugin-card catalog-id="antigravity-plugins-official/plugin/gdrive"></plugin-card>` so the user can add and connect it.
   - Once connected, upload `audit_dataset.json`, `transaction_overrides.json`, `Config/categories.json`, `Config/merchant_rules.json`, and Markdown reports into the user's configured Drive backup folder (default: `Household Finance Backups`).

Once folders are provided, call:
1. `manage_workspace(action="configure", statements_dir=..., analyses_dir=..., config_dir=..., active_report_name=..., statements_year=..., home_city_keywords=..., enable_gmail=..., enable_gdrive_backup=..., use_demo_data=false)`
2. `manage_workspace(action="reprocess")` to run the **Stage 1 Deterministic Ingestion & Categorization Pipeline** using cross-year `Config/merchant_rules.json` and `Config/categories.json`.
3. `open_finance_dashboard(tab="overview")` to show the live dashboard.

## Hybrid Categorization & Multi-Format LLM Statement Extraction
- **Stage 1 (Deterministic Readers — 0 Tokens):** Parses `.csv`, `.tsv`, and `.ofx`/`.qfx`/`.qbo` across AMEX, Apple Card, HSBC, Chase, Capital One, Citi, Discover, BofA, Indian banks (`Narration`/`Withdrawal Amt.`/`Deposit Amt.`/`DR`/`CR`), Canadian banks (`TD`/`RBC`/`BMO`/`CIBC`/`Scotiabank`), and generic bank layouts. Applies vendor unmasking (`AplPay`, `TST*`, `SQ *`, `SP `, `PAYPAL *`, etc.), internal CC-payment deduplication, cross-year `Config/merchant_rules.json` (Substring & Regex + custom `#tags`), `Config/categories.json` normalization & default tags, recurring subscription detection, and travel trip auto-detection.
- **Stage 1B (LLM Fallback for PDFs, Excel & Unknown Bank Formats):**
  - Whenever `manage_workspace(action="reprocess")` or `get_finance_summary(section="setup")` reports files in `pending_statement_docs` (`.pdf` statements, `.xlsx`/`.xls` spreadsheets, `.txt`, or unknown-bank `.csv` layouts):
  1. Read each file directly using Antigravity's native multimodal **`read_file`** tool (`DocumentOptions` for PDFs, `SpreadsheetOptions` for Excel, or text read for unknown CSVs).
  2. Extract every transaction accurately (`date` in `YYYY-MM-DD`, `merchant`, `amount`, `flow`: `"outflow"|"inflow"|"credit"`, optional `category`/`ref_id`/`notes`) and cross-check totals against the statement summary.
  3. Call **`manage_workspace(action="import_extracted", source_file=..., account=..., source="BANK"|"CARD", who=..., transactions=[...])`**. This caches the extraction in `Analyses/<report_name>/llm_extracted_statements.json` and merges it into the deterministic pipeline so future reprocesses reuse it with zero extra LLM calls.
- **Stage 2 (LLM — Only for Unmapped / Low-Confidence Merchants):**
  1. Call `get_finance_summary(section="unmapped")` (or `query_transactions(classification_status="unmapped")`) to inspect remaining unmapped / ambiguous merchants.
  2. If Gmail is enabled, optionally search `gmail readonly search` for cryptic PayPal/Amazon/Check descriptors.
  3. Persist clean reusable Substring or Regex rules (with optional `#tags`) into `Config/merchant_rules.json` via `manage_merchant_mapping(action="batch_save", rules=[...])`, or recategorize a specific expense (by its stable unique `TX-...` ID) with localized notes/tags via `recategorize_transaction(...)`.

## Available MCP Tools (Strictly 8 Tools)
- **`open_finance_dashboard`**: Opens/updates the interactive UI (`overview`, `spending`, `trips`, `subscriptions`, `transactions`, `merchants`, `reports`, `optimizer`, `alerts`, `setup`).
- **`query_transactions`**: Searches, filters, sorts (date, amount, merchant, account, category), and computes **By Vendor** frequency & spend rollups across all transactions (`flow`, `source`, `who`, `month`, `category`, `trip`, `tag`, `classification_status` incl. `edited` & `has_note`).
- **`get_finance_summary`**: Fetches live JSON for `overview`, `tiers`, `monthly`, `trips`, `subscriptions`, `alerts`, `card_perks` (alias `amex_perks`), `ecommerce` (alias `amazon`), `optimization`, `merchants` (incl. `categories_config` & `config_dir`), `reports`, `setup`, or `unmapped`.
- **`recategorize_transaction`**: Persistently edits a specific expense by its stable unique `TX-...` ID (`category`, `tier`, `canonical_merchant`, localized `notes`, custom `tags`, `trip_id`, `reset: true`, or optional `apply_to_merchant: true` to promote to a `Config/` rule). Saved in `Analyses/<report_name>/transaction_overrides.json` and synced to `audit_dataset.json`.
- **`manage_merchant_mapping`**: Manages shared cross-year `Config/`: `save` / `batch_save` / `delete` Substring & Regex rules with `#tags` in `Config/merchant_rules.json`, AND `save_category` / `delete_category` for customizable breakdown parent categories & sublevels in `Config/categories.json`.
- **`manage_subscription`**: `update_status`, `add`, or `toggle_alert`.
- **`manage_trips`**: `save_trip`, `delete_trip`, `toggle_rollup`, or `assign_tx`.
- **`manage_workspace`**: `configure` (set `statements_dir`, `analyses_dir`, `config_dir`, `active_report_name`, `statements_year`, `currency` [`USD`/`INR`/`CAD`/`EUR`/`GBP`/etc.], `locale` [`en-US`/`en-IN`/`en-CA`/etc.], home region, Gmail/Drive preferences), `reprocess` (re-ingest CSVs using `Config/` rules & preserving localized overrides/notes), or `save_report` (write Markdown report into `Analyses/<report_name>/reports/`).

## Issues & Feedback
Direct users to report bugs or request new bank CSV parsers at:
https://github.com/anujjamwal/household-finance-workbench/issues/new
