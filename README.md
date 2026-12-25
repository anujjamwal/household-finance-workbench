# Household Finance Workbench (Antigravity MCP App Plugin)

A **local-first** personal & household finance workbench built as an [Antigravity](https://antigravity.google) MCP App plugin. Analyze bank & credit card CSV statements privately on your machine, categorize expenses with a **two-stage Deterministic + LLM pipeline**, track trips with **Travel Intelligence**, manage subscription cancellations, and run live Q&A with Gemini.

> **100% Local & Private:** Your CSV statements, processed datasets, and merchant rules stay strictly on your local filesystem (`~/.gemini/antigravity/plugin_data/` and your chosen Analyses folder). Nothing is uploaded anywhere unless you explicitly enable Google Drive backup.

---

## Features

- **Homepage Expense Categorization:** Instant clickable tiles for Mortgage & Housing, Kids & Childcare, Travel (All-In), Restaurants & Dining, Coffee/Cafes/Bakeries, Food Delivery, Groceries, Clothes & Apparel, Transport (Uber/Lyft/Ola/Transit), Auto/Gas, Utilities, Insurance, Subscriptions, Healthcare, Electronics, and more.
- **Two-Stage Hybrid Categorization:**
  - **Stage 1 (Deterministic, 0 tokens):** Payment processor vendor unmasking (`AplPay`, `TST*`, `SQ *`, `SP `, `PAYPAL *`, etc.), internal CC-payment deduplication, persistent **Substring & Regex Merchant Rules** (e.g. `ACH PAYMENT TO EASTMAN CREDIT U-[A-Z0-9]+` → `Eastman Credit Union` | Mortgage), high-confidence category/tag rules, subscription detection, and trip clustering.
  - **Stage 2 (LLM Queue):** Only truly unmapped or cryptic descriptors (e.g. PayPal, paper checks, obscure local shops) enter the **Unmapped Queue** for one-click batch classification with Gemini (which writes back reusable rules so future reprocesses run deterministically!).
- **Trips & Travel Intelligence:** Detects trips by destination keywords, airline passenger names, hotel bookings, foreign currency, and non-home rideshare ZIPs—with a live toggle to roll in-trip restaurants, groceries, and Ubers into Travel vs. keeping them in Food/Transport.
- **Subscriptions & Cancellation Playbooks:** Tracks recurring charges, flags price hikes, surfaces cancellation portal links, persists `cancel_planned` / `cancel_drafted` / `paused` / `cancelled` states, and drafts cancellation emails via Gmail.
- **Shared Cross-Year `Config/` Directory (Parallel to `Statements/` & `Analyses/`):**
  - `Config/categories.json`: Fully customizable breakdown parent categories, ordered sublevels, icons, colors, default `#tags`, and legacy aliases (automatically drives Overview tiles, Breakdowns parent/sublevel grouping, and Tag filters).
  - `Config/merchant_rules.json`: Cross-year Substring & Regex merchant mapping rules with custom `#tags` — shared across all annual reports (`2025`, `2026`, `2027`) and executed directly during CSV statement processing.
- **Annual / Named Report Directories & Per-Year Statements:** Organize CSV statements per year (`Statements/2025/`, `Statements/2026/`, `Statements/2027/`) and keep each named/annual report in its own directory (`Analyses/2025/`, `Analyses/2026/`). Automatically picks up the latest report and switches between annual reports from the Topbar dropdown.
- **Specific-Expense Recategorization, Unique IDs & Localized Notes:** Every processed transaction receives a deterministic, reprocess-stable unique ID (`TX-<12-hex>`). Localized category changes, merchant labels, trip tags, and free-text notes are persisted in `Analyses/<report_name>/transaction_overrides.json` and synced onto `audit_dataset.json`, surviving every statement reprocess cleanly.
- **Vendor Frequency & Spend Breakdown:** Switch between row-level Expenses, Category/Tier Breakdowns, and **By Vendor (Frequency & Spend)** using the full filter bar (Search, Source, Member, Month, Category, Trip, Tag, Classifier) to inspect visit counts, total spend, avg/visit, min–max range, and share of spend per vendor.
- **Sortable Tables Everywhere:** Click any column header in Purchases, Vendors, Trips, Subscriptions, Merchant Map, or rendered Markdown report tables to sort ascending/descending.
- **Live Analyses Directory Report Renderer:** Automatically scans your configured **Analyses Folder** (and `Analyses/reports/`) for Markdown (`.md`) audit reports, summaries, and Gemini-generated playbooks, rendering full GFM tables, headings, blockquotes, and code blocks right inside the **Reports** tab with one-click **Rescan Folder** and **Open File ↗**.
- **Multi-Bank CSV Reprocessing:** Built-in parsers for **AMEX** (incl. `Extended Details` for passenger names, Uber ZIPs, and foreign currency), **Apple Card**, **HSBC Checking & Credit Cards**, **Chase**, **Capital One**, **Citi**, **Discover**, **Bank of America**, and generic bank/card CSVs—reprocess anytime with one click.
- **Optional Integrations:**
  - **Gmail Plugin (`antigravity-plugins-official/plugin/gmail`):** Cross-check receipts for cryptic charges, verify travel confirmations, and draft cancellation emails (draft-only; never auto-sends).
  - **Google Drive Backup (`antigravity-plugins-official/plugin/gdrive`):** Opt-in backup of your processed dataset, merchant rules, and Markdown audit reports to a Drive folder you choose.
- **Synthetic Demo Mode Out of the Box:** Ships with a 100% synthetic sample dataset so you can explore the full workbench immediately before pointing it at your own folders.

---

## Install in Antigravity (Zero-Build)

Clone this repository directly into your Antigravity plugins directory (`dist/server.cjs` and `dist/app.html` are pre-bundled):

```bash
git clone https://github.com/anujjamwal/household-finance-workbench.git \
  ~/.gemini/config/plugins/household-finance
```

Antigravity discovers the plugin automatically (no restart needed). Open **Household Finance** from the **`+`** side-pane menu, the left sidebar, or ask Gemini:

> *"Open Household Finance and help me set up my Statements and Analyses folders."*

---

## First-Time Setup

1. Open the **`⚙ Setup & Data`** tab inside the app (or ask Gemini for Guided Setup).
2. Enter your two local folder paths:
   - **Statements Folder:** directory containing your bank & credit card CSV exports.
   - **Analyses Output Folder:** directory where processed datasets (`audit_dataset.json`) and saved Markdown reports will be written.
3. Add your **Home City / Region keywords** (e.g. `SEATTLE, BELLEVUE, WA`) and optional **Home ZIP codes** for Travel Intelligence.
4. Choose whether to enable **Gmail** receipt/cancellation integration and optional **Google Drive backup**.
5. Click **`🔄 Reprocess Statements Now`**, then click **`🤖 Classify Unmapped with Gemini`** to turn remaining ambiguous merchants into reusable **Substring or Regex** rules!

---

## Regex Merchant Mapping Examples

In the **Merchant Map** tab, switch **Match Mode** to **Regex** to normalize rotating IDs or statement prefixes:

| Match Mode | Pattern | Canonical Name | Category |
| :--- | :--- | :--- | :--- |
| `REGEX` | `ACH PAYMENT TO EASTMAN CREDIT U-[A-Z0-9]+` | Eastman Credit Union | Housing — Mortgage, Rent & HOA |
| `REGEX` | `^CHECK\s+#\d+.*` | Paper Check | Gifts, Charity & Misc |
| `SUBSTR` | `WHOLEFDS` | Whole Foods Market | Groceries & Supermarkets |

---

## Development & Building from Source

Requires Node.js 20+:

```bash
npm install
npm run build
```

---

## Issues & Feature Requests

Found a bug, need support for another bank's CSV format, or have an idea?
👉 **[Submit an Issue on GitHub](https://github.com/anujjamwal/household-finance-workbench/issues/new)**

## License

MIT — see [LICENSE](./LICENSE).
