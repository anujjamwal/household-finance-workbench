# Household Finance Workbench (Antigravity MCP App Plugin)

A **local-first** personal & household finance workbench built as an [Antigravity](https://antigravity.google) MCP App plugin. Analyze bank & credit card CSV statements privately on your machine, categorize expenses with a **two-stage Deterministic + Gemini LLM pipeline**, customize breakdown categories & sublevels, track trips with **Travel Intelligence**, manage subscription cancellations, and run live Q&A with Gemini.

> **100% Local & Private:** Your CSV/PDF statements, processed datasets, localized notes, custom categories, and merchant rules stay strictly on your local filesystem (`Statements/`, `Analyses/`, `Config/`, and `~/.gemini/antigravity/plugin_data/`). Nothing is uploaded anywhere unless you explicitly enable Google Drive backup.

---

## Screenshots (Synthetic Demo Data)

### Overview & Data-Driven Spend by Category
![Overview Dashboard](docs/screenshots/01-overview.png)

### Expense Breakdowns — By Vendor (Frequency & Spend)
![By Vendor Frequency and Cost Breakdown](docs/screenshots/02-vendors.png)

### Shared Cross-Year `Config/` — Regex Rules, Tags & Categories Editor
![Rules and Categories](docs/screenshots/03-rules-categories.png)

### Setup, Multi-Currency/Locale (`USD`, `INR`, `CAD`) & Multi-Format LLM Fallback
![Setup and Locale Configuration](docs/screenshots/04-setup-locale.png)

---

## Features

- **Data-Driven Homepage Expense Categorization:** Instant clickable tiles powered by `Config/categories.json` — including Mortgage & Housing, Kids & Childcare, Travel (All-In), **Dining** (`1. Restaurants & Dining` incl. cafes & bakeries, `2. Food Delivery`), Groceries, Clothes & Apparel, Transportation (`1. Auto Loans, Gas & Parking`, `2. Uber, Rideshare & Transit`), Utilities, Insurance, Subscriptions, Healthcare, Electronics, and any custom categories/sublevels you create.
- **3-Folder Multi-Year Architecture (`Statements/`, `Analyses/`, `Config/`):**
  - **`Statements/<year>/`:** Organize raw bank & credit card CSVs per year (`2025/`, `2026/`, `2027/`) — or drop flat CSVs directly in `Statements/`.
  - **`Analyses/<report_name>/`:** Each named or annual report (`2025/`, `2026/`, `2026-Annual-Audit/`) lives in its own isolated directory with `audit_dataset.json`, `transaction_overrides.json`, Markdown audit reports, and `reports/`. The **Topbar Report Dropdown** automatically picks up the latest report and switches between years in one click.
  - **`Config/` (Shared Cross-Year & Overridable Defaults):** Parallel to `Statements/` and `Analyses/`. Every domain table ships as clean, contributor-friendly JSON in [`config/`](./config/) and can be overridden or extended in your local `Config/` folder without touching TypeScript:
    - `categories.json`: Tiers, system categories, customizable parent breakdown categories, ordered sublevels, icons, colors, default `#tags`, legacy aliases, and semantic `roles` (`dining`, `groceries`, `travel`, `rideshare`, `fixed_home`, `recurring_candidate`).
    - `classifier_rules.json`: Payment-processor unmasking prefixes and Stage 1 deterministic merchant patterns — **decoupled from tiers** (tiers & canonical names resolve dynamically from `categories.json`).
    - `travel_rules.json`: E-commerce & online exclusions, rideshare patterns, and booking anchor keywords.
    - `ecommerce.json`: Generic E-Commerce marketplace definitions (`Amazon`, `Flipkart`, `Walmart`, `Costco`, `Target`, `Myntra`, `Nykaa`, `Canadian Tire`, `Best Buy`, `Etsy`, `eBay`, `Temu`, `Wayfair`, etc.) powering the **E-Commerce Order Breakdown** card in **Breakdowns**.
    - `subscriptions.json`: Cancellation portal URLs, instructions, and price-hike / annual detection thresholds.
    - `bank_formats.json`: Supported statement extensions, internal payment/transfer filters, column aliases, and checking/card sign heuristics.
    - `currencies.json`: Supported currencies, symbols, locales, and compact chart unit styles (`western` vs `indian` L/Cr).
    - `Config/merchant_rules.json`: Your personal cross-year **Substring & Regex** merchant rules with custom `#tags`, executed automatically during statement processing across every year.
- **Two-Stage Hybrid Categorization:**
  - **Stage 1 (Deterministic, 0 tokens):** Payment processor vendor unmasking (`AplPay`, `TST*`, `SQ *`, `SP `, `PAYPAL *`, etc.), internal CC-payment deduplication, cross-year `Config/merchant_rules.json` (Substring & Regex + tags), high-confidence category/tag rules, subscription detection, and trip clustering.
  - **Stage 2 (Gemini LLM Queue):** Only truly unmapped or cryptic descriptors (e.g. PayPal, paper checks, obscure local shops) enter the **Unmapped Queue** for one-click batch classification with Gemini (which writes reusable rules back to `Config/merchant_rules.json` so future reprocesses run deterministically).
- **Specific-Expense Recategorization, Unique IDs & Localized Notes:** Every processed transaction receives a deterministic, reprocess-stable unique ID (`TX-<12-hex>`). Click **Edit** on any expense to change its category, rename it, attach custom `#tags`, add free-text **📝 Notes**, or override its Trip tag — persisted in `Analyses/<report_name>/transaction_overrides.json` and synced onto `audit_dataset.json` so localized edits survive every reprocess without altering sibling charges.
- **Vendor Frequency & Spend Breakdown:** Switch between row-level **Transactions**, **By Category & Tier**, and **By Vendor (Frequency & Cost)** using the full filter bar (`Search`, `Flow`, `Source`, `Member`, `Month`, `Category`, `Trip`, `Tag`, `Classifier`) to see visit counts, total cost, avg/visit, min–max range, share of spend, and one-click drill-down.
- **Trips & Travel Intelligence:** Detects trips by destination keywords, airline passenger names, hotel bookings, foreign currency, and non-home rideshare ZIPs — with a live toggle to roll in-trip restaurants, groceries, and Ubers into Travel vs. keeping them in base categories.
- **Subscriptions & Cancellation Playbooks:** Tracks recurring charges, flags price hikes, surfaces cancellation portal links, persists `cancel_planned` / `cancel_drafted` / `paused` / `cancelled` states, and drafts cancellation emails via Gmail.
- **Sortable Tables Everywhere:** Click any column header in Purchases, Vendors, Trips, Subscriptions, Rules & Categories, or rendered Markdown report tables to sort ascending/descending.
- **Live Analyses Directory Report Renderer:** Automatically scans `Analyses/<report_name>/` (and `/reports/`) for Markdown (`.md`) audit reports, summaries, and Gemini-generated playbooks, rendering full GFM tables, headings, blockquotes, and code blocks with **🔄 Rescan Folder** and **Open File ↗**.
- **Multi-Currency & Locale Support (`USD`, `INR`, `CAD`, `EUR`, `GBP`, `AUD`, `SGD`, `AED`, `JPY`):** Switch display currency & number/date locale in one click from the Topbar or Setup tab — supports Indian Rupee (`₹1,25,450.00` with lakh/crore grouping & `DD-Mon-YYYY` / `DD/MM/YYYY` bank CSVs plus Swiggy/Zomato/Blinkit/Zepto/Flipkart/Jio/BESCOM/IndiGo/Ola rules) and Canadian Dollar (`CA$1,250.00` with Loblaws/No Frills/Tim Hortons/SkipTheDishes/Presto/Rogers/Bell/Air Canada/WestJet rules).
- **Multi-Format Statement Processing + LLM Fallback (CSV, TSV, OFX/QFX, PDF, Excel & Unknown Banks):**
  - **Deterministic Readers (0 Tokens):** Built-in parsers for **AMEX** (incl. `Extended Details`), **Apple Card**, **HSBC Checking & Credit Cards**, **Chase**, **Capital One**, **Citi**, **Discover**, **Bank of America**, **Indian banks** (`Narration`/`Withdrawal Amt.`/`Deposit Amt.`/`DR`/`CR`), **Canadian banks** (`TD`/`RBC`/`BMO`/`CIBC`/`Scotiabank`), **OFX/QFX/QBO**, and generic CSV/TSV layouts.
  - **LLM Fallback for PDFs, Excel & Unknown Formats:** Any `.pdf`, `.xlsx`/`.xls`, `.txt`, or unrecognized bank CSV is automatically queued in `pending_statement_docs` with a one-click **🤖 Extract Docs with Gemini** button. Gemini reads the document natively via `read_file` and imports the extracted transactions via `manage_workspace(action="import_extracted")` — cached in `Analyses/<report_name>/llm_extracted_statements.json` so future reprocesses reuse them deterministically at 0 tokens.
- **Optional Integrations:**
  - **Gmail Plugin (`antigravity-plugins-official/plugin/gmail`):** Cross-check receipts for cryptic charges, verify travel confirmations, and draft cancellation emails (draft-only; never auto-sends).
  - **Google Drive Backup (`antigravity-plugins-official/plugin/gdrive`):** Opt-in backup of your processed datasets, overrides, `Config/` files, and Markdown audit reports to your chosen Drive folder.
- **Synthetic Demo Mode Out of the Box:** Ships with a 100% synthetic sample dataset so you can explore the full workbench immediately before pointing it at your own folders.

---

## Recommended Folder Layout

```text
Finance/
├── Statements/              # Raw CSV exports (per year or flat)
│   ├── 2025/
│   └── 2026/
├── Analyses/                # One isolated folder per named/annual report
│   ├── 2025/
│   │   ├── audit_dataset.json
│   │   ├── transaction_overrides.json
│   │   └── reports/
│   └── 2026/
│       ├── audit_dataset.json
│       ├── transaction_overrides.json
│       ├── Household_Financial_Summary.md
│       └── reports/
└── Config/                  # Shared across ALL years & used during processing
    ├── categories.json      # Customizable breakdown categories, sublevels & default tags
    └── merchant_rules.json  # Cross-year Substring & Regex merchant mapping rules
```

---

## Install in Antigravity (Zero-Build)

Clone this repository directly into your Antigravity plugins directory (`dist/server.cjs` and `dist/app.html` are pre-bundled):

```bash
git clone https://github.com/anujjamwal/household-finance-workbench.git \
  ~/.gemini/config/plugins/household-finance
```

Antigravity discovers the plugin automatically (no restart needed). Open **Household Finance** from the **`+`** side-pane menu, the left sidebar, or ask Gemini:

> *"Open Household Finance and help me set up my Statements, Analyses, and Config folders."*

---

## First-Time Setup Guide

1. Open the **`⚙ Setup & Data`** tab inside the app (or click **⚙ Guided Setup** in the Gemini bar).
2. Configure your folders & active report:
   - **Report Name / Year:** e.g. `2026` (creates `Analyses/2026/` and appears in the Topbar dropdown).
   - **Statements Root Folder** & **Statements Year Subfolder:** points to your CSV exports (`Statements/2026/` or flat `Statements/`).
   - **Analyses Root Folder:** directory holding your per-year/named report folders.
   - **Config Folder (optional):** defaults automatically to sibling `Config/` parallel to `Statements/` and `Analyses/`.
3. Add your **Home City / Region keywords** (e.g. `SEATTLE, BELLEVUE, WA`) and optional **Home ZIP codes** for Travel Intelligence.
4. Choose whether to enable **Gmail** receipt/cancellation integration and optional **Google Drive backup**.
5. Click **`🔄 Reprocess Statements Now`** — runs Stage 1 deterministic ingestion using your cross-year `Config/` rules and preserves any localized expense edits/notes.
6. Click **`🤖 Classify Unmapped with Gemini`** to turn remaining ambiguous merchants into reusable **Substring or Regex** rules in `Config/merchant_rules.json`.

---

## Customizing Categories, Sublevels & Regex Merchant Rules

In the **Rules & Categories** tab:

- **🗂️ Categories & Sublevels (`Config/categories.json`):** Add, edit, or reorder parent breakdown categories, define numbered sublevels (e.g. `Dining` → `1. Restaurants & Dining`, `2. Food Delivery`), pick icons/colors, and attach default `#tags`.
- **🏷️ Merchant Rules (`Config/merchant_rules.json`):** Switch **Match Mode** to **Regex** to normalize rotating IDs or statement prefixes and attach custom `#tags`:

| Match Mode | Pattern | Canonical Name | Category / Sublevel | Tags |
| :--- | :--- | :--- | :--- | :--- |
| `REGEX` | `ACH PAYMENT TO PACIFIC CREDIT U-[A-Z0-9]+` | Pacific Credit Union | Housing — Mortgage, Rent & HOA | `#mortgage`, `#fixed-cost` |
| `REGEX` | `^CHECK\s+#\d+.*` | Paper Check | Gifts, Charity & Misc | `#check` |
| `SUBSTR` | `WHOLEFDS` | Whole Foods Market | Groceries & Supermarkets | `#groceries` |

---

## Using on Antigravity Mobile (iOS & Android)

- **Paired Desktop Workstation:** Works smoothly via Antigravity Mobile's encrypted WebRTC pairing to your desktop workstation — all local statements, `Config/` rules, Gemini Q&A, and responsive mobile UI tables/reports run seamlessly from your phone.
- **Cloud-Only Remote Agents:** Because the server is 100% local-first (`stdio` reading local files), standalone cloud Remote Agents without a paired desktop require syncing your folders (e.g. via Google Drive) into the remote workspace.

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
