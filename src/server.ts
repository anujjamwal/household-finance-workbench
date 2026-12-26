import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  classifyDeterministic,
  ClassificationSource,
  compileCancelGuides,
  createClassifier,
  findCancellationGuide,
  unmaskVendor,
} from "./classifier.js";
import {
  buildCategoryLookup,
  CategoriesBundle,
  CategoryGroup,
  CategoryLookup,
  formatMoney,
  formatSublevelFullName,
  loadBankFormatsConfig,
  loadCategoriesBundle,
  loadCurrenciesConfig,
  loadEcommerceConfig,
  loadMerchantRulesConfig,
  loadTravelRulesConfig,
  matchesMerchantRule,
  MerchantRule,
  normalizeTagList,
  resolveCurrencyLocale,
  saveCategoriesConfig,
  saveMerchantRulesConfig,
  slugifyId,
  validateRulePattern,
} from "./config_store.js";
import {
  computeStableTxId,
  findStatementFiles,
  ingestStatementsFolder,
  loadLlmExtractedStatements,
  LocalizedTxOverride,
  PendingStatementDoc,
  saveLlmExtractedStatement,
} from "./ingest.js";

const APP_URI = "ui://household-finance/dashboard.html";
const GITHUB_REPO_URL = "https://github.com/anujjamwal/household-finance-workbench";
const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues/new`;

function resolveArg(flag: string, envKey: string, fallback: string): string {
  for (let i = 0; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a.startsWith(flag + "=")) return a.slice(flag.length + 1);
    if (a === flag && process.argv[i + 1]) return process.argv[i + 1];
  }
  if (process.env[envKey]) return process.env[envKey]!;
  return fallback;
}

const SCRIPT_DIR = typeof __dirname !== "undefined" ? __dirname : path.dirname(process.argv[1] || ".");
const DEMO_DATA_PATH = resolveArg(
  "--demo_data",
  "HOUSEHOLD_FINANCE_DEMO_DATA",
  path.resolve(SCRIPT_DIR, "../data/demo_dataset.json")
);
const LEGACY_DATA_PATH = resolveArg("--data", "HOUSEHOLD_FINANCE_DATA", "");
const HTML_PATH = resolveArg(
  "--html",
  "HOUSEHOLD_FINANCE_HTML",
  path.resolve(SCRIPT_DIR, "app.html")
);
const DATA_DIR = resolveArg(
  "--data_dir",
  "HOUSEHOLD_FINANCE_DATA_DIR",
  path.resolve(SCRIPT_DIR, "../data")
);
const WORKSPACE_CONFIG_PATH = path.join(DATA_DIR, "workspace_config.json");
const OVERRIDES_PATH = path.join(DATA_DIR, "user_overrides.json");

interface WorkspaceConfig {
  statements_dir: string;
  analyses_dir: string;
  config_dir?: string;
  active_report_name?: string;
  statements_year?: string;
  currency?: string;
  locale?: string;
  custom_dataset_path?: string;
  home_city_keywords: string[];
  home_zips: string[];
  enable_gmail: boolean;
  enable_gdrive_backup: boolean;
  gdrive_backup_folder: string;
  use_demo_data: boolean;
  last_reprocessed_at?: string;
  last_reprocess_files?: string[];
}

interface DiscoveredReportDir {
  name: string;
  label: string;
  dir: string;
  has_dataset: boolean;
  report_files_count: number;
  updated_at: string;
  is_root?: boolean;
}

interface RawTxn {
  id: string;
  legacy_id?: string;
  ref_id?: string;
  date: string;
  ym: string;
  account: string;
  source: string;
  who: string;
  merchant: string;
  unmasked_merchant?: string;
  amex_category?: string;
  passenger?: string;
  uber_zip?: string;
  foreign_spend?: string;
  city_state?: string;
  tags?: string[];
  tier: string;
  category: string;
  subcategory: string;
  amount: number;
  flow: string;
  classification_source?: ClassificationSource;
  confidence?: "high" | "medium" | "low";
  notes?: string;
  user_override?: {
    tier?: string;
    category?: string;
    canonical_merchant?: string;
    notes?: string;
    tags?: string[];
    trip_id?: string;
    source?: "manual" | "llm";
    updated_at?: string;
  };
}

interface EffectiveTxn extends RawTxn {
  raw_merchant: string;
  canonical_merchant: string;
  base_tier: string;
  base_category: string;
  original_category: string;
  tags: string[];
  classification_source: ClassificationSource;
  confidence: "high" | "medium" | "low";
  mapped_by_rule?: string;
  overridden?: boolean;
  notes?: string;
  override_updated_at?: string;
  trip_id?: string;
  trip_name?: string;
  trip_match_reason?: string;
  reclassified_to_travel?: boolean;
}

interface TripDef {
  id: string;
  name: string;
  destination: string;
  start_date: string;
  end_date: string;
  location_keywords: string[];
  booking_keywords: string[];
  passenger_keywords?: string[];
  booking_window_start?: string;
  booking_window_end?: string;
  match_date_window?: boolean;
  notes?: string;
}

interface SubOverride {
  status?: string;
  cancel_url?: string;
  cancel_method?: string;
  notes?: string;
  updated_at: string;
}

interface CustomSub {
  id: string;
  name: string;
  card: string;
  freq: string;
  actual_2026: number;
  run_rate_2027: number;
  net_2027: number;
  status: string;
  flag: string;
  action: string;
  savings: number;
  category: string;
  cancel_url?: string;
  cancel_method?: string;
  notes?: string;
}

interface LlmReport {
  id: string;
  title: string;
  report_type: string;
  created_at: string;
  summary: string;
  markdown: string;
  tags: string[];
  source?: "file" | "saved" | "demo";
  file_path?: string;
  file_name?: string;
  size_bytes?: number;
}

interface UserOverrides {
  schema_version?: number;
  merchant_rules: MerchantRule[];
  tx_overrides: Record<
    string,
    {
      tier?: string;
      category?: string;
      canonical_merchant?: string;
      notes?: string;
      tags?: string[];
      source?: "manual" | "llm";
    }
  >;
  sub_overrides: Record<string, SubOverride>;
  custom_subscriptions: CustomSub[];
  llm_reports: LlmReport[];
  done_alerts: Record<string, boolean>;
  trips: TripDef[];
  tx_trip_overrides: Record<string, string>;
  travel_rollup_mode: boolean;
}

const DEFAULT_DEMO_RULES: MerchantRule[] = [
  {
    id: "R001",
    pattern: "ACH PAYMENT TO PACIFIC CREDIT U-[A-Z0-9]+",
    match_mode: "regex",
    canonical_name: "Pacific Credit Union (Mortgage)",
    tier: "1. Core Household Living",
    category: "Housing — Mortgage, Rent & HOA",
    is_subscription: true,
    notes: "Regex example: strips rotating transaction IDs",
    updated_at: "2026-06-30",
  },
  {
    id: "R002",
    pattern: "AMAZON",
    match_mode: "substring",
    canonical_name: "Amazon",
    tier: "",
    category: "",
    is_subscription: false,
    notes: "Normalizes AMZN.COM / AMAZON MARKETPLACE descriptors",
    updated_at: "2026-06-30",
  },
  {
    id: "R003",
    pattern: "WHOLEFDS",
    match_mode: "substring",
    canonical_name: "Whole Foods Market",
    tier: "1. Core Household Living",
    category: "Groceries & Supermarkets",
    is_subscription: false,
    notes: "Normalizes Whole Foods store IDs",
    updated_at: "2026-06-30",
  },
];

export interface EcommerceBreakdown {
  id: string;
  vendor: string;
  total_orders: number;
  gross_spend: number;
  direct_refunds: number;
  net_spend: number;
  points_credits?: number;
  open_returns_risk?: number;
  buckets: Array<{ name: string; amount: number; count?: number; note?: string }>;
}

const SEED_DEMO_REPORTS: LlmReport[] = [
  {
    id: "RPT-WELCOME",
    title: "Welcome to Household Finance Workbench (Quick Start)",
    report_type: "Getting Started",
    created_at: "2026-06-30",
    summary:
      "You are viewing synthetic sample data. Open ⚙ Setup & Data to point to your own Statements & Analyses folders, connect Gmail/Drive, and run deterministic + Gemini classification.",
    tags: ["setup", "guide"],
    markdown: `### Getting Started With Your Own Finances
1. Open the **⚙ Setup & Data** tab (top bar) and configure your 3-folder workspace:
   - **Report Name / Year**: e.g. \`2026\` (creates \`Analyses/2026/\` and appears in the Topbar dropdown so you can switch between annual reports).
   - **Statements Root Folder**: directory containing your bank/credit card CSVs organized per year (\`Statements/2025/\`, \`Statements/2026/\`) or flat CSVs (AMEX, Apple Card, HSBC, Chase, Capital One, Citi, Discover, BofA, or generic CSVs).
   - **Analyses Root Folder**: directory holding your per-year/named report folders (\`audit_dataset.json\`, \`transaction_overrides.json\`, and Markdown reports rendered live in the **Reports** tab).
   - **Shared Config Folder (optional)**: defaults automatically to sibling \`Config/\` holding cross-year \`categories.json\` (customizable breakdown categories & sublevels) and \`merchant_rules.json\` (Substring & Regex rules + tags applied during processing).
   - **Home City / Region Keywords**: e.g. \`SEATTLE, BELLEVUE, WA\` so Travel Intelligence separates local dining/Ubers from away-from-home trips.
2. Click **🔄 Reprocess Statements Now** to run the **Stage 1 Deterministic Pipeline** using your cross-year \`Config/\` rules while preserving any localized expense edits & notes.
3. Click **🤖 Classify Unmapped with Gemini** to classify remaining cryptic merchants and save reusable **Substring or Regex Merchant Rules** (with custom \`#tags\`).
4. Explore **Breakdowns → 🏪 By Vendor** for vendor visit frequency & spend, click **Edit** on any row in **Purchases** to recategorize a specific expense or attach localized notes/tags, and customize breakdown categories in **Rules & Categories**.
5. *(Optional)* Enable **Gmail** (uses the official Antigravity Gmail plugin) for receipt verification & cancellation drafts, and **Google Drive** for backing up your analyses & \`Config/\`.`,
  },
];

function addDays(isoDate: string, delta: number): string {
  const dt = new Date(isoDate + "T12:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export { validateRulePattern };

function loadWorkspaceConfig(): WorkspaceConfig {
  try {
    if (fs.existsSync(WORKSPACE_CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(WORKSPACE_CONFIG_PATH, "utf8")) as Partial<WorkspaceConfig>;
      return {
        statements_dir: parsed.statements_dir ?? "",
        analyses_dir: parsed.analyses_dir ?? "",
        config_dir: parsed.config_dir ?? "",
        active_report_name: parsed.active_report_name ?? "",
        statements_year: parsed.statements_year ?? "",
        currency: parsed.currency ?? "USD",
        locale: parsed.locale ?? "",
        custom_dataset_path: parsed.custom_dataset_path,
        home_city_keywords: parsed.home_city_keywords ?? [],
        home_zips: parsed.home_zips ?? [],
        enable_gmail: parsed.enable_gmail ?? true,
        enable_gdrive_backup: parsed.enable_gdrive_backup ?? false,
        gdrive_backup_folder: parsed.gdrive_backup_folder ?? "Household Finance Backups",
        use_demo_data: parsed.use_demo_data ?? (!parsed.statements_dir && !parsed.custom_dataset_path),
        last_reprocessed_at: parsed.last_reprocessed_at,
        last_reprocess_files: parsed.last_reprocess_files,
      };
    }
  } catch (e) {
    console.error("Failed to read workspace_config.json:", e);
  }
  // If launched with an explicit legacy --data file that exists, use it; otherwise start in Demo Mode
  if (LEGACY_DATA_PATH && fs.existsSync(LEGACY_DATA_PATH)) {
    return {
      statements_dir: "",
      analyses_dir: path.dirname(LEGACY_DATA_PATH),
      config_dir: "",
      active_report_name: "",
      statements_year: "",
      custom_dataset_path: LEGACY_DATA_PATH,
      home_city_keywords: [],
      home_zips: [],
      enable_gmail: true,
      enable_gdrive_backup: false,
      gdrive_backup_folder: "Household Finance Backups",
      use_demo_data: false,
    };
  }
  const demoHome = loadTravelRulesConfig("").default_demo_home;
  return {
    statements_dir: "",
    analyses_dir: "",
    config_dir: "",
    active_report_name: "",
    statements_year: "",
    home_city_keywords: demoHome.home_city_keywords,
    home_zips: demoHome.home_zips,
    enable_gmail: true,
    enable_gdrive_backup: false,
    gdrive_backup_folder: "Household Finance Backups",
    use_demo_data: true,
  };
}

function saveWorkspaceConfig(cfg: WorkspaceConfig) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(WORKSPACE_CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

function sanitizeReportName(name: string): string {
  return (name || "")
    .trim()
    .replace(/[\/\\]+/g, "-")
    .replace(/\.\.+/g, "")
    .replace(/[^a-zA-Z0-9._\-\s]/g, "")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

const IGNORED_ANALYSES_SUBDIRS = new Set([
  "reports",
  "node_modules",
  ".git",
  "dist",
  "src",
  "assets",
  "data",
  "finance-app",
  "household-finance-workbench",
]);

function countMdFilesInDir(dir: string): number {
  let cnt = 0;
  const ignore = new Set(["readme.md", "license.md", "changelog.md"]);
  const scan = (d: string) => {
    try {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        if (ent.isFile() && !ent.name.startsWith(".") && /\.(md|markdown)$/i.test(ent.name) && !ignore.has(ent.name.toLowerCase())) {
          cnt++;
        }
      }
    } catch { /* ignore */ }
  };
  scan(dir);
  const sub = path.join(dir, "reports");
  if (fs.existsSync(sub)) scan(sub);
  return cnt;
}

function discoverAvailableReports(analysesDir: string): DiscoveredReportDir[] {
  if (!analysesDir || !fs.existsSync(analysesDir)) return [];
  const found: DiscoveredReportDir[] = [];
  try {
    const entries = fs.readdirSync(analysesDir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith(".") || IGNORED_ANALYSES_SUBDIRS.has(ent.name.toLowerCase())) continue;
      const fullDir = path.join(analysesDir, ent.name);
      const dsPath = path.join(fullDir, "audit_dataset.json");
      const ovPath = path.join(fullDir, "transaction_overrides.json");
      const hasDs = fs.existsSync(dsPath);
      const mdCount = countMdFilesInDir(fullDir);
      if (!hasDs && !fs.existsSync(ovPath) && mdCount === 0) continue;
      let mtimeMs = 0;
      try {
        mtimeMs = hasDs ? fs.statSync(dsPath).mtimeMs : fs.statSync(fullDir).mtimeMs;
      } catch { /* ignore */ }
      found.push({
        name: ent.name,
        label: ent.name,
        dir: fullDir,
        has_dataset: hasDs,
        report_files_count: mdCount,
        updated_at: mtimeMs ? new Date(mtimeMs).toISOString().slice(0, 10) : "",
      });
    }
  } catch { /* ignore */ }

  // Sort newest year / newest updated_at first so the latest report is picked up automatically
  found.sort((a, b) => {
    const ya = a.name.match(/^(\d{4})/)?.[1] || "";
    const yb = b.name.match(/^(\d{4})/)?.[1] || "";
    if (ya !== yb) return yb.localeCompare(ya);
    if (a.updated_at !== b.updated_at) return b.updated_at.localeCompare(a.updated_at);
    return b.name.localeCompare(a.name);
  });

  // Also include root analysesDir if it directly has audit_dataset.json or top-level markdown reports
  const rootHasDs = fs.existsSync(path.join(analysesDir, "audit_dataset.json"));
  const rootMdCount = countMdFilesInDir(analysesDir);
  if (rootHasDs || rootMdCount > 0) {
    let mtimeMs = 0;
    try {
      mtimeMs = rootHasDs ? fs.statSync(path.join(analysesDir, "audit_dataset.json")).mtimeMs : fs.statSync(analysesDir).mtimeMs;
    } catch { /* ignore */ }
    found.push({
      name: "__root__",
      label: `${path.basename(analysesDir)} (Root)`,
      dir: analysesDir,
      has_dataset: rootHasDs,
      report_files_count: rootMdCount,
      updated_at: mtimeMs ? new Date(mtimeMs).toISOString().slice(0, 10) : "",
      is_root: true,
    });
  }
  return found;
}

function discoverStatementYears(statementsDir: string): string[] {
  if (!statementsDir || !fs.existsSync(statementsDir)) return [];
  const years: string[] = [];
  try {
    for (const ent of fs.readdirSync(statementsDir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
      const subDir = path.join(statementsDir, ent.name);
      const hasCsv = fs.readdirSync(subDir).some((f) => f.toLowerCase().endsWith(".csv"));
      if (hasCsv || /^\d{4}/.test(ent.name)) years.push(ent.name);
    }
  } catch { /* ignore */ }
  years.sort((a, b) => b.localeCompare(a));
  return years;
}

function resolveEffectiveDirs(cfg: WorkspaceConfig): {
  available_reports: DiscoveredReportDir[];
  available_statement_years: string[];
  effective_report_name: string;
  effective_analyses_dir: string;
  effective_statements_dir: string;
  effective_statements_year: string;
  effective_config_dir: string;
} {
  const available_reports = !cfg.use_demo_data && cfg.analyses_dir ? discoverAvailableReports(cfg.analyses_dir) : [];
  const available_statement_years = !cfg.use_demo_data && cfg.statements_dir ? discoverStatementYears(cfg.statements_dir) : [];

  let effective_report_name = (cfg.active_report_name || "").trim();
  if (!effective_report_name && available_reports.length > 0) {
    // Automatically pick up the latest named report directory!
    effective_report_name = available_reports[0].name;
  }

  let effective_analyses_dir = cfg.analyses_dir || "";
  if (cfg.analyses_dir && effective_report_name && effective_report_name !== "__root__") {
    const safe = sanitizeReportName(effective_report_name);
    if (safe) {
      effective_analyses_dir = path.join(cfg.analyses_dir, safe);
      effective_report_name = safe;
    }
  }

  // Resolve shared cross-year Config/ directory (explicit config_dir OR sibling Config/ parallel to Analyses/ & Statements/)
  let effective_config_dir = "";
  if (!cfg.use_demo_data) {
    if (cfg.config_dir && cfg.config_dir.trim()) {
      effective_config_dir = cfg.config_dir.trim();
    } else if (cfg.analyses_dir) {
      effective_config_dir = path.join(path.dirname(cfg.analyses_dir), "Config");
    } else if (cfg.statements_dir) {
      effective_config_dir = path.join(path.dirname(cfg.statements_dir), "Config");
    }
  }

  // Resolve per-year statements directory if available
  let effective_statements_dir = cfg.statements_dir || "";
  let effective_statements_year = (cfg.statements_year || "").trim();
  if (cfg.statements_dir && fs.existsSync(cfg.statements_dir)) {
    const candidates: string[] = [];
    if (effective_statements_year && effective_statements_year !== "__root__") candidates.push(effective_statements_year);
    if (effective_report_name && effective_report_name !== "__root__") {
      candidates.push(effective_report_name);
      const yrMatch = effective_report_name.match(/\b(20\d{2})\b/);
      if (yrMatch) candidates.push(yrMatch[1]);
    }
    let matchedYear = "";
    for (const cand of candidates) {
      const sub = path.join(cfg.statements_dir, cand);
      if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) {
        effective_statements_dir = sub;
        matchedYear = cand;
        break;
      }
    }
    if (!matchedYear && effective_statements_year !== "__root__" && available_statement_years.length > 0) {
      // If root statements_dir has NO top-level CSVs, auto-select the latest year folder!
      const rootHasCsv = fs.readdirSync(cfg.statements_dir).some((f) => f.toLowerCase().endsWith(".csv"));
      if (!rootHasCsv) {
        matchedYear = available_statement_years[0];
        effective_statements_dir = path.join(cfg.statements_dir, matchedYear);
      }
    }
    effective_statements_year = matchedYear;
  }

  return {
    available_reports,
    available_statement_years,
    effective_report_name,
    effective_analyses_dir,
    effective_statements_dir,
    effective_statements_year,
    effective_config_dir,
  };
}

// Ensure Config/categories.json and Config/merchant_rules.json exist and stay cleanly synced
function loadEffectiveConfig(cfg: WorkspaceConfig, ov: UserOverrides): {
  configDir: string;
  categoriesBundle: CategoriesBundle;
  categories: CategoryGroup[];
  rules: MerchantRule[];
} {
  const eff = resolveEffectiveDirs(cfg);
  const configDir = eff.effective_config_dir;
  if (!configDir) {
    const bundle = loadCategoriesBundle("");
    return {
      configDir: "",
      categoriesBundle: bundle,
      categories: bundle.categories,
      rules: ov.merchant_rules,
    };
  }

  // Load or initialize Config/categories.json
  const categoriesBundle = loadCategoriesBundle(configDir);
  const categories = categoriesBundle.categories;
  const catFile = path.join(configDir, "categories.json");
  if (!fs.existsSync(catFile)) {
    try { saveCategoriesConfig(configDir, categories, categoriesBundle.tiers, categoriesBundle.system_categories); } catch { /* ignore */ }
  }

  // Load Config/merchant_rules.json, migrating existing plugin_data rules once if not yet present
  let rules = loadMerchantRulesConfig(configDir);
  if (rules === null) {
    rules = [...ov.merchant_rules];
    try { saveMerchantRulesConfig(configDir, rules); } catch { /* ignore */ }
  }
  return { configDir, categoriesBundle, categories, rules };
}

function resolveActiveDatasetPath(cfg: WorkspaceConfig): { datasetPath: string; isDemo: boolean } {
  if (!cfg.use_demo_data) {
    const eff = resolveEffectiveDirs(cfg);
    if (eff.effective_analyses_dir) {
      const processed = path.join(eff.effective_analyses_dir, "audit_dataset.json");
      if (fs.existsSync(processed)) return { datasetPath: processed, isDemo: false };
    }
    if (cfg.analyses_dir) {
      const rootProcessed = path.join(cfg.analyses_dir, "audit_dataset.json");
      if (fs.existsSync(rootProcessed)) return { datasetPath: rootProcessed, isDemo: false };
    }
    if (cfg.custom_dataset_path && fs.existsSync(cfg.custom_dataset_path)) {
      return { datasetPath: cfg.custom_dataset_path, isDemo: false };
    }
  }
  return { datasetPath: DEMO_DATA_PATH, isDemo: true };
}

function stripMdInline(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function prettifyFilename(fileName: string): string {
  return fileName
    .replace(/\.(md|markdown)$/i, "")
    .replace(/^\d{4}-\d{2}-\d{2}[_-]?/, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

function inferReportType(relPath: string, title: string): string {
  const hay = `${relPath} ${title}`.toLowerCase();
  if (hay.includes("cancel") || hay.includes("playbook")) return "Cancellation Playbook";
  if (hay.includes("travel") || hay.includes("trip")) return "Travel Audit";
  if (hay.includes("budget")) return "Budget Plan";
  if (hay.includes("audit")) return "Audit Report";
  if (hay.includes("summary")) return "Financial Summary";
  if (relPath.startsWith("reports/")) return "Saved Report";
  return "Analyses Report";
}

function loadReportsFromAnalysesDir(analysesDir: string): LlmReport[] {
  if (!analysesDir || !fs.existsSync(analysesDir)) return [];
  const ignoredNames = new Set(["readme.md", "license.md", "changelog.md", "contributing.md"]);
  const candidates: Array<{ fullPath: string; relPath: string; mtimeMs: number; size: number }> = [];

  const scanOneDir = (dir: string, prefix: string) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isFile()) continue;
        if (ent.name.startsWith(".")) continue;
        if (!/\.(md|markdown)$/i.test(ent.name)) continue;
        if (ignoredNames.has(ent.name.toLowerCase())) continue;
        const fullPath = path.join(dir, ent.name);
        try {
          const st = fs.statSync(fullPath);
          if (st.size > 2_000_000) continue; // safety guard: skip >2MB files
          candidates.push({
            fullPath,
            relPath: prefix ? `${prefix}/${ent.name}` : ent.name,
            mtimeMs: st.mtimeMs,
            size: st.size,
          });
        } catch { /* ignore unreadable file */ }
      }
    } catch { /* ignore unreadable dir */ }
  };

  scanOneDir(analysesDir, "");
  const subReportsDir = path.join(analysesDir, "reports");
  if (fs.existsSync(subReportsDir)) {
    scanOneDir(subReportsDir, "reports");
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs || a.relPath.localeCompare(b.relPath));

  const out: LlmReport[] = [];
  for (const c of candidates) {
    try {
      const markdown = fs.readFileSync(c.fullPath, "utf8");
      const lines = markdown.split(/\r?\n/);
      let title = "";
      let summary = "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (!title && /^#\s+(.+)$/.test(line)) {
          title = stripMdInline(line.replace(/^#\s+/, ""));
          continue;
        }
        if (!summary && /^>\s+(.+)$/.test(line)) {
          summary = stripMdInline(line.replace(/^>\s+/, "")).slice(0, 180);
          continue;
        }
        if (
          !summary &&
          !line.startsWith("#") &&
          !line.startsWith("|") &&
          !line.startsWith("---") &&
          !line.startsWith("***") &&
          !line.startsWith("```") &&
          !line.startsWith("- ") &&
          !line.startsWith("* ")
        ) {
          summary = stripMdInline(line).slice(0, 180);
        }
        if (title && summary) break;
      }
      if (!title) title = prettifyFilename(path.basename(c.fullPath)) || path.basename(c.fullPath);
      if (!summary) summary = `Markdown report from ${c.relPath}`;

      const dateMatch = path.basename(c.fullPath).match(/^(\d{4}-\d{2}-\d{2})/);
      const created_at = dateMatch ? dateMatch[1] : new Date(c.mtimeMs).toISOString().slice(0, 10);
      const report_type = inferReportType(c.relPath, title);
      const tags = ["analyses-dir"];
      if (c.relPath.startsWith("reports/")) tags.push("reports");
      if (report_type.toLowerCase().includes("audit")) tags.push("audit");
      if (report_type.toLowerCase().includes("playbook")) tags.push("subscriptions");
      if (report_type.toLowerCase().includes("travel")) tags.push("travel");

      out.push({
        id: `FILE-${c.relPath.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
        title,
        report_type,
        created_at,
        summary,
        markdown,
        tags,
        source: "file",
        file_path: c.fullPath,
        file_name: c.relPath,
        size_bytes: c.size,
      });
    } catch { /* ignore unreadable file */ }
  }
  return out;
}

function loadRawDataset(cfg: WorkspaceConfig) {
  const { datasetPath, isDemo } = resolveActiveDatasetPath(cfg);
  const raw = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
  raw.meta = { ...(raw.meta || {}), is_demo: isDemo, dataset_path: datasetPath };
  return raw;
}

function loadOverrides(raw: any): UserOverrides {
  try {
    if (fs.existsSync(OVERRIDES_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(OVERRIDES_PATH, "utf8")) as Partial<UserOverrides>;
      return {
        schema_version: parsed.schema_version ?? 4,
        merchant_rules: parsed.merchant_rules ?? (raw.meta?.is_demo ? [...DEFAULT_DEMO_RULES] : []),
        tx_overrides: parsed.tx_overrides ?? {},
        sub_overrides: parsed.sub_overrides ?? {},
        custom_subscriptions: parsed.custom_subscriptions ?? [],
        llm_reports: parsed.llm_reports?.length ? parsed.llm_reports : [...SEED_DEMO_REPORTS],
        done_alerts: parsed.done_alerts ?? {},
        trips: parsed.trips?.length ? parsed.trips : (raw.detected_trips ?? []),
        tx_trip_overrides: parsed.tx_trip_overrides ?? {},
        travel_rollup_mode: parsed.travel_rollup_mode ?? true,
      };
    }
  } catch (e) {
    console.error("Failed to read overrides:", e);
  }
  return {
    schema_version: 4,
    merchant_rules: raw.meta?.is_demo ? [...DEFAULT_DEMO_RULES] : [],
    tx_overrides: {},
    sub_overrides: {},
    custom_subscriptions: [],
    llm_reports: [...SEED_DEMO_REPORTS],
    done_alerts: {},
    trips: raw.detected_trips ?? [],
    tx_trip_overrides: {},
    travel_rollup_mode: true,
  };
}

function saveOverrides(ov: UserOverrides) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OVERRIDES_PATH, JSON.stringify(ov, null, 2), "utf8");
}

function getAnalysesOverridesPath(cfg: WorkspaceConfig): string {
  if (cfg.use_demo_data || !cfg.analyses_dir) return "";
  const eff = resolveEffectiveDirs(cfg);
  return eff.effective_analyses_dir ? path.join(eff.effective_analyses_dir, "transaction_overrides.json") : "";
}

function loadAnalysesTxOverrides(cfg: WorkspaceConfig): Record<string, LocalizedTxOverride> {
  const filePath = getAnalysesOverridesPath(cfg);
  if (!filePath || !fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return parsed?.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {};
  } catch {
    return {};
  }
}

function saveAnalysesTxOverrides(cfg: WorkspaceConfig, overrides: Record<string, LocalizedTxOverride>) {
  const filePath = getAnalysesOverridesPath(cfg);
  if (!filePath) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
      filePath,
      JSON.stringify({ schema_version: 1, updated_at: new Date().toISOString(), overrides }, null, 2),
      "utf8"
    );
  } catch (e) {
    console.error("Failed to save analyses transaction_overrides.json:", e);
  }
}

function syncRecordOverrideIntoDatasetFile(
  cfg: WorkspaceConfig,
  txId: string,
  legacyId: string | undefined,
  overrideData: LocalizedTxOverride | null
) {
  if (cfg.use_demo_data || !cfg.analyses_dir) return;
  const eff = resolveEffectiveDirs(cfg);
  const dsPath = path.join(eff.effective_analyses_dir || cfg.analyses_dir, "audit_dataset.json");
  if (!fs.existsSync(dsPath)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(dsPath, "utf8"));
    if (!Array.isArray(raw.transactions)) return;
    let changed = false;
    const occCounts = new Map<string, number>();
    for (const t of raw.transactions as RawTxn[]) {
      let curId = t.id;
      if (!curId || !curId.startsWith("TX-")) {
        const occKey = `${t.source}|${t.account}|${t.date}|${Math.round((t.amount || 0) * 100)}|${(t.merchant || "").toUpperCase()}`;
        const occ = (occCounts.get(occKey) || 0) + 1;
        occCounts.set(occKey, occ);
        const computed = computeStableTxId({
          source: t.source,
          account: t.account,
          date: t.date,
          amount: t.amount,
          merchant: t.merchant,
          refId: t.ref_id,
          occurrence: occ,
        });
        if (!t.legacy_id && t.id) t.legacy_id = t.id;
        t.id = computed;
        curId = computed;
        changed = true;
      }
      if (curId === txId || (legacyId && (t.legacy_id === legacyId || t.id === legacyId))) {
        if (!overrideData) {
          delete t.notes;
          delete t.user_override;
        } else {
          if (overrideData.notes) t.notes = overrideData.notes;
          else delete t.notes;
          t.user_override = {
            ...(overrideData.tier ? { tier: overrideData.tier } : {}),
            ...(overrideData.category ? { category: overrideData.category } : {}),
            ...(overrideData.canonical_merchant ? { canonical_merchant: overrideData.canonical_merchant } : {}),
            ...(overrideData.notes ? { notes: overrideData.notes } : {}),
            ...(overrideData.trip_id ? { trip_id: overrideData.trip_id } : {}),
            source: overrideData.source || "manual",
            updated_at: overrideData.updated_at,
          };
        }
        changed = true;
      }
    }
    if (changed) {
      fs.writeFileSync(dsPath, JSON.stringify(raw, null, 2), "utf8");
    }
  } catch (e) {
    console.error("Failed to sync localized override into audit_dataset.json:", e);
  }
}

function buildLiveModel() {
  const cfg = loadWorkspaceConfig();
  const raw = loadRawDataset(cfg);
  const ov = loadOverrides(raw);
  const analysesTxOv = loadAnalysesTxOverrides(cfg);
  const effCfg = loadEffectiveConfig(cfg, ov);
  const categoriesConfig = effCfg.categories;
  const catLookup = buildCategoryLookup(effCfg.categoriesBundle);
  const classifier = createClassifier(effCfg.configDir, catLookup);
  const travelCfg = loadTravelRulesConfig(effCfg.configDir);
  const cancelGuides = compileCancelGuides(effCfg.configDir);
  const ecomCfg = loadEcommerceConfig(effCfg.configDir);
  const currenciesList = loadCurrenciesConfig(effCfg.configDir);
  const bankFmt = loadBankFormatsConfig(effCfg.configDir);
  const rules = effCfg.rules;

  const rideshareIncludeRx = (() => {
    try { return new RegExp(travelCfg.rideshare_include_pattern, "i"); }
    catch { return /\b(UBER|LYFT)\b/i; }
  })();
  const rideshareExcludeUpper = travelCfg.rideshare_exclude_keywords.map((k) => k.toUpperCase()).filter(Boolean);
  const foreignRideshareUpper = travelCfg.foreign_rideshare_keywords.map((k) => k.toUpperCase()).filter(Boolean);
  const bookingAnchorsUpper = travelCfg.booking_anchor_keywords.map((k) => k.toUpperCase()).filter(Boolean);
  const unmappedSysCat = catLookup.getSystemCategory("unmapped").category;
  const travelInTripCat = catLookup.getCategoryByRole("travel_in_trip") || "Travel — In-Trip Dining, Groceries & Local";

  const homeExclusions = [
    ...travelCfg.online_exclusions.map((k) => k.toUpperCase()).filter(Boolean),
    ...cfg.home_city_keywords.map((k) => k.toUpperCase()).filter(Boolean),
  ];
  const homeZips = new Set(cfg.home_zips.map((z) => z.trim()).filter(Boolean));
  const tripMap = new Map(ov.trips.map((tr) => [tr.id, tr]));

  const occCounts = new Map<string, number>();
  const effectiveTxns: EffectiveTxn[] = (raw.transactions as RawTxn[]).map((t) => {
    // Guarantee every processed record has a deterministic, reprocess-stable unique ID (TX-...)
    let stableId = t.id;
    let legacyId = t.legacy_id;
    if (!stableId || !stableId.startsWith("TX-")) {
      const occKey = `${t.source}|${t.account}|${t.date}|${Math.round((t.amount || 0) * 100)}|${(t.merchant || "").toUpperCase()}`;
      const occ = (occCounts.get(occKey) || 0) + 1;
      occCounts.set(occKey, occ);
      if (t.id) legacyId = t.id;
      stableId = computeStableTxId({
        source: t.source,
        account: t.account,
        date: t.date,
        amount: t.amount,
        merchant: t.merchant,
        refId: t.ref_id,
        occurrence: occ,
      });
    }

    const unmasked = t.unmasked_merchant || unmaskVendor(t.merchant, classifier).clean;
    let canonical = unmasked;
    let tier = t.tier;
    let category = catLookup.normalizeCategory(t.category);
    let classification_source: ClassificationSource = t.classification_source || "deterministic";
    let confidence: "high" | "medium" | "low" = t.confidence || "high";
    let mapped_by_rule: string | undefined;
    let overridden = false;
    let notes = t.notes || t.user_override?.notes || "";
    let override_updated_at = t.user_override?.updated_at;
    const tags = new Set<string>(t.tags ?? []);

    // If an incoming dataset transaction is marked uncategorized, re-check deterministic classifier first
    if (category === unmappedSysCat || !category) {
      const det = classifyDeterministic(
        {
          raw_merchant: t.merchant,
          amex_category: t.amex_category,
          flow: t.flow,
          foreign_spend: t.foreign_spend,
          uber_zip: t.uber_zip,
          passenger: t.passenger,
        },
        classifier
      );
      tier = det.tier;
      category = catLookup.normalizeCategory(det.category);
      classification_source = det.classification_source;
      confidence = det.confidence;
      for (const tg of det.tags) tags.add(tg);
    }

    // Apply cross-year Config/merchant_rules.json (supports BOTH Substring & Regex + custom rule tags!)
    for (const r of rules) {
      if (matchesMerchantRule(r, t.merchant, unmasked)) {
        canonical = r.canonical_name || canonical;
        if (r.tier) tier = r.tier;
        if (r.category) {
          category = catLookup.normalizeCategory(r.category);
          if (!r.tier) tier = catLookup.getTierForCategory(category) || tier;
          classification_source = "rule";
          confidence = "high";
          tags.delete("needs-llm-review");
        }
        for (const rt of normalizeTagList(r.tags)) tags.add(rt);
        mapped_by_rule = r.id;
        break;
      }
    }

    const original_category = category;

    // Apply localized per-transaction override (priority: analyses_dir/transaction_overrides.json -> embedded record user_override -> plugin_data user_overrides)
    const txOv =
      analysesTxOv[stableId] ||
      (legacyId ? analysesTxOv[legacyId] : undefined) ||
      t.user_override ||
      ov.tx_overrides[stableId] ||
      (legacyId ? ov.tx_overrides[legacyId] : undefined);

    if (txOv) {
      if (txOv.canonical_merchant) {
        canonical = txOv.canonical_merchant;
        overridden = true;
      }
      if (txOv.tier) {
        tier = txOv.tier;
        overridden = true;
      }
      if (txOv.category) {
        category = catLookup.normalizeCategory(txOv.category);
        if (!txOv.tier) tier = catLookup.getTierForCategory(category) || tier;
        classification_source = txOv.source || "manual";
        confidence = "high";
        tags.delete("needs-llm-review");
        overridden = true;
      }
      if (txOv.notes !== undefined) {
        notes = txOv.notes;
      }
      if ("tags" in txOv && Array.isArray(txOv.tags)) {
        for (const lt of normalizeTagList(txOv.tags)) tags.add(lt);
      }
      if ("updated_at" in txOv && txOv.updated_at) {
        override_updated_at = txOv.updated_at;
      }
    }

    // Attach default category & sublevel tags from Config/categories.json
    for (const ct of catLookup.getTagsForCategory(category)) tags.add(ct);

    const base_tier = tier;
    const base_category = category;

    // Travel Intelligence: Passenger + Location + Pre-Trip Booking + Smart Rideshare ZIP + Date-Window (all config-driven)
    let trip_id: string | undefined;
    let trip_name: string | undefined;
    let trip_match_reason: string | undefined;
    let reclassified_to_travel = false;

    const manualTrip =
      (txOv && "trip_id" in txOv ? txOv.trip_id : undefined) ||
      ov.tx_trip_overrides[stableId] ||
      (legacyId ? ov.tx_trip_overrides[legacyId] : undefined);
    if (manualTrip === "NONE") {
      // Explicitly marked At Home
    } else if (manualTrip && tripMap.has(manualTrip)) {
      const tr = tripMap.get(manualTrip)!;
      trip_id = tr.id;
      trip_name = tr.name;
      trip_match_reason = "manual";
    } else if (t.flow !== "inflow") {
      const hay = `${t.merchant} ${canonical}`.toUpperCase();
      const passengerUpper = (t.passenger || "").toUpperCase();
      const isDirectTravel = catLookup.hasRole(base_category, "travel");
      const isCoreLiving = catLookup.hasTierRole(base_tier, "core_living");
      const isRideshare =
        rideshareIncludeRx.test(hay) &&
        !rideshareExcludeUpper.some((ex) => hay.includes(ex));
      const isTravelRideshare =
        isRideshare &&
        (Boolean(t.foreign_spend) ||
          foreignRideshareUpper.some((fk) => hay.includes(fk)) ||
          (t.uber_zip ? !homeZips.has(t.uber_zip) : true));
      const isExcludedHomeOrOnline = homeExclusions.some((ex) => ex && hay.includes(ex));

      // Priority 0: Explicit Passenger Name match
      if (passengerUpper) {
        for (const tr of ov.trips) {
          if (tr.passenger_keywords?.length) {
            const bStart = tr.booking_window_start || addDays(tr.start_date, -90);
            const bEnd = tr.booking_window_end || addDays(tr.end_date, 5);
            if (t.date >= bStart && t.date <= bEnd && tr.passenger_keywords.some((pk) => passengerUpper.includes(pk.toUpperCase()))) {
              trip_id = tr.id;
              trip_name = tr.name;
              trip_match_reason = "passenger";
              break;
            }
          }
        }
      }

      // Priority 1: Explicit location keyword match (+/- posting lag)
      if (!trip_id) {
        for (const tr of ov.trips) {
          const winStart = addDays(tr.start_date, -2);
          const winEnd = addDays(tr.end_date, 3);
          if (t.date >= winStart && t.date <= winEnd) {
            if (tr.location_keywords.some((kw) => kw && hay.includes(kw.toUpperCase()))) {
              trip_id = tr.id;
              trip_name = tr.name;
              trip_match_reason = "location";
              break;
            }
          }
        }
      }

      // Priority 2: Pre-trip booking keyword match
      if (!trip_id) {
        for (const tr of ov.trips) {
          const bStart = tr.booking_window_start || addDays(tr.start_date, -60);
          const bEnd = tr.booking_window_end || addDays(tr.end_date, 3);
          if (t.date >= bStart && t.date <= bEnd && tr.booking_keywords.some((kw) => kw && hay.includes(kw.toUpperCase()))) {
            if (isDirectTravel || bookingAnchorsUpper.some((bk) => hay.includes(bk))) {
              trip_id = tr.id;
              trip_name = tr.name;
              trip_match_reason = "booking";
              break;
            }
          }
        }
      }

      // Priority 3: Smart Travel Rideshare (non-home ZIP / Airport / Foreign)
      if (!trip_id && isTravelRideshare) {
        for (const tr of ov.trips) {
          if (tr.match_date_window === false) continue;
          const uStart = addDays(tr.start_date, -1);
          const uEnd = addDays(tr.end_date, 2);
          if (t.date >= uStart && t.date <= uEnd) {
            trip_id = tr.id;
            trip_name = tr.name;
            trip_match_reason = t.foreign_spend ? "foreign_uber" : "travel_uber";
            break;
          }
        }
      }

      // Priority 4: Date-window fallback for away-from-home in-person spend (excludes fixed_home roles from categories.json)
      if (!trip_id && isCoreLiving && t.source !== "HSBC" && t.source !== "BANK" && !isExcludedHomeOrOnline && !isRideshare) {
        for (const tr of ov.trips) {
          if (tr.match_date_window === false) continue;
          if (t.date >= tr.start_date && t.date <= tr.end_date) {
            if (!catLookup.hasRole(base_category, "fixed_home")) {
              trip_id = tr.id;
              trip_name = tr.name;
              trip_match_reason = "date_window";
              break;
            }
          }
        }
      }
    }

    if (trip_id) tags.add("travel-trip");

    if (ov.travel_rollup_mode && trip_id && catLookup.hasTierRole(base_tier, "core_living") && !catLookup.hasRole(base_category, "travel") && !overridden) {
      category = travelInTripCat;
      reclassified_to_travel = true;
    }

    return {
      ...t,
      id: stableId,
      ...(legacyId ? { legacy_id: legacyId } : {}),
      raw_merchant: t.merchant,
      unmasked_merchant: unmasked,
      canonical_merchant: canonical,
      base_tier,
      base_category,
      original_category,
      tags: [...tags].sort(),
      classification_source,
      confidence,
      tier,
      category,
      mapped_by_rule,
      overridden,
      ...(notes ? { notes } : {}),
      ...(override_updated_at ? { override_updated_at } : {}),
      trip_id,
      trip_name,
      trip_match_reason,
      reclassified_to_travel,
    };
  });

  // Dynamic Tier & Category rollups (with generic by_source breakdown + legacy source fields)
  const tierMap = new Map<
    string,
    Map<string, { hsbc: number; amex: number; apple: number; hsbc_cc: number; by_source: Record<string, number>; total: number; count: number }>
  >();
  for (const t of effectiveTxns) {
    if (t.flow === "inflow") continue;
    if (!tierMap.has(t.tier)) tierMap.set(t.tier, new Map());
    const cm = tierMap.get(t.tier)!;
    const cur = cm.get(t.category) || { hsbc: 0, amex: 0, apple: 0, hsbc_cc: 0, by_source: {}, total: 0, count: 0 };
    if (t.source === "HSBC" || t.source === "BANK") cur.hsbc += t.amount;
    else if (t.source === "AMEX") cur.amex += t.amount;
    else if (t.source === "APPLE") cur.apple += t.amount;
    else cur.hsbc_cc += t.amount;
    const srcLabel = t.account || t.source || "Other";
    cur.by_source[srcLabel] = (cur.by_source[srcLabel] || 0) + t.amount;
    cur.total += t.amount;
    cur.count += 1;
    cm.set(t.category, cur);
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const tiers = [...tierMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([tierName, cm]) => {
      const categories = [...cm.entries()]
        .map(([name, v]) => {
          const roundedBySrc: Record<string, number> = {};
          for (const [k, val] of Object.entries(v.by_source)) {
            if (Math.abs(val) >= 0.01) roundedBySrc[k] = r2(val);
          }
          return {
            name,
            hsbc: r2(v.hsbc),
            amex: r2(v.amex),
            apple: r2(v.apple),
            hsbc_cc: r2(v.hsbc_cc),
            by_source: roundedBySrc,
            total: r2(v.total),
            count: v.count,
          };
        })
        .sort((a, b) => b.total - a.total);
      const total = r2(categories.reduce((acc, c) => acc + c.total, 0));
      return { tier: tierName, total, categories };
    });

  // KPIs (resolved by tier role from categories.json instead of hardcoded tier numbers!)
  const kpis = { ...(raw.kpis || {}) };
  const coreTier = tiers.find((t) => catLookup.hasTierRole(t.tier, "core_living"));
  const buildTier = tiers.find((t) => catLookup.hasTierRole(t.tier, "capital"));
  const bizTier = tiers.find((t) => catLookup.hasTierRole(t.tier, "business"));
  const taxTier = tiers.find((t) => catLookup.hasTierRole(t.tier, "taxes_wealth"));
  const unitemTier = tiers.find((t) => catLookup.hasTierRole(t.tier, "unitemized"));
  kpis.external_inflows = r2(effectiveTxns.filter((t) => t.flow === "inflow").reduce((a, t) => a + t.amount, 0));
  kpis.core_living = coreTier?.total ?? 0;
  kpis.core_living_normalized = kpis.core_living_normalized ?? kpis.core_living;
  kpis.home_build_capital = buildTier?.total ?? 0;
  kpis.business_llc = bizTier?.total ?? 0;
  kpis.taxes_remittances_wealth = taxTier?.total ?? 0;
  kpis.other_cards_unitemized = unitemTier?.total ?? 0;
  kpis.total_economic_outflow = r2(tiers.reduce((acc, t) => acc + t.total, 0));

  // Classification health stats (Stage 1 Deterministic vs Stage 2 LLM Unmapped Queue)
  const spendTxns = effectiveTxns.filter((t) => t.flow !== "inflow");
  const clsStats = {
    total_spend_txns: spendTxns.length,
    rule_count: spendTxns.filter((t) => t.classification_source === "rule").length,
    deterministic_count: spendTxns.filter((t) => t.classification_source === "deterministic").length,
    manual_llm_count: spendTxns.filter((t) => t.classification_source === "manual" || t.classification_source === "llm").length,
    unmapped_count: spendTxns.filter((t) => t.classification_source === "unmapped").length,
    unmapped_total: r2(spendTxns.filter((t) => t.classification_source === "unmapped").reduce((a, t) => a + t.amount, 0)),
  };

  // Grouped unmapped merchants for Stage 2 LLM batch classification
  const unmappedMap = new Map<string, { raw_merchant: string; unmasked_merchant: string; count: number; total: number; sample_dates: string[]; accounts: Set<string>; tx_ids: string[] }>();
  for (const t of spendTxns) {
    if (t.classification_source !== "unmapped") continue;
    const key = t.raw_merchant;
    const cur = unmappedMap.get(key) || {
      raw_merchant: t.raw_merchant,
      unmasked_merchant: t.unmasked_merchant || t.raw_merchant,
      count: 0,
      total: 0,
      sample_dates: [],
      accounts: new Set<string>(),
      tx_ids: [],
    };
    cur.count += 1;
    cur.total = r2(cur.total + t.amount);
    if (cur.sample_dates.length < 3) cur.sample_dates.push(t.date);
    cur.accounts.add(t.account);
    if (cur.tx_ids.length < 5) cur.tx_ids.push(t.id);
    unmappedMap.set(key, cur);
  }
  const unmappedMerchants = [...unmappedMap.values()]
    .map((m) => ({ ...m, accounts: [...m.accounts] }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .slice(0, 60);

  // Travel Intelligence summary (driven by category semantic roles from categories.json!)
  let inTripDiningTotal = 0, inTripGroceriesTotal = 0, inTripUberTotal = 0, inTripOtherLocalTotal = 0, inTripReclassifiedCount = 0;
  let directTravelTotal = 0, unassignedTravelCount = 0, unassignedTravelTotal = 0;
  for (const t of spendTxns) {
    if (catLookup.hasRole(t.base_category, "travel")) {
      directTravelTotal += t.amount;
      if (!t.trip_id) { unassignedTravelCount += 1; unassignedTravelTotal += t.amount; }
    } else if (t.trip_id && catLookup.hasTierRole(t.base_tier, "core_living")) {
      inTripReclassifiedCount += 1;
      if (catLookup.hasRole(t.base_category, "dining")) inTripDiningTotal += t.amount;
      else if (catLookup.hasRole(t.base_category, "groceries")) inTripGroceriesTotal += t.amount;
      else if (catLookup.hasRole(t.base_category, "rideshare")) inTripUberTotal += t.amount;
      else inTripOtherLocalTotal += t.amount;
    }
  }
  const inTripTotal = r2(inTripDiningTotal + inTripGroceriesTotal + inTripUberTotal + inTripOtherLocalTotal);
  const tripsSummary = ov.trips
    .map((tr) => {
      const matched = spendTxns.filter((t) => t.trip_id === tr.id);
      let airfare = 0, lodging = 0, rental_rail_ins = 0, uber_transit = 0, dining = 0, groceries = 0, local_other = 0;
      for (const t of matched) {
        if (catLookup.hasRole(t.base_category, "travel_airfare")) airfare += t.amount;
        else if (catLookup.hasRole(t.base_category, "travel_lodging")) lodging += t.amount;
        else if (catLookup.hasRole(t.base_category, "travel")) rental_rail_ins += t.amount;
        else if (catLookup.hasRole(t.base_category, "rideshare")) uber_transit += t.amount;
        else if (catLookup.hasRole(t.base_category, "dining")) dining += t.amount;
        else if (catLookup.hasRole(t.base_category, "groceries")) groceries += t.amount;
        else local_other += t.amount;
      }
      const direct = airfare + lodging + rental_rail_ins;
      return {
        ...tr,
        tx_count: matched.length,
        airfare: r2(airfare),
        lodging: r2(lodging),
        rental_rail_ins: r2(rental_rail_ins),
        direct_travel: r2(direct),
        uber_transit: r2(uber_transit),
        in_trip_dining: r2(dining),
        in_trip_groceries: r2(groceries),
        in_trip_local: r2(local_other),
        in_trip_non_travel: r2(uber_transit + dining + groceries + local_other),
        total_spend: r2(direct + uber_transit + dining + groceries + local_other),
      };
    })
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const travelIntel = {
    rollup_mode: ov.travel_rollup_mode,
    trips_count: tripsSummary.length,
    direct_travel_total: r2(directTravelTotal),
    in_trip_dining_total: r2(inTripDiningTotal),
    in_trip_groceries_total: r2(inTripGroceriesTotal),
    in_trip_uber_total: r2(inTripUberTotal),
    in_trip_local_total: r2(inTripOtherLocalTotal),
    in_trip_total: inTripTotal,
    in_trip_tx_count: inTripReclassifiedCount,
    combined_travel_total: r2(directTravelTotal + inTripTotal),
    unassigned_travel_count: unassignedTravelCount,
    unassigned_travel_total: r2(unassignedTravelTotal),
    trips: tripsSummary,
  };
  kpis.travel_total = ov.travel_rollup_mode ? travelIntel.combined_travel_total : travelIntel.direct_travel_total;
  kpis.dining_total = r2(spendTxns.filter((t) => catLookup.hasRole(t.category, "dining")).reduce((a, t) => a + t.amount, 0));

  // Generic E-Commerce Order Breakdowns (config/ecommerce.json + dataset overrides + legacy raw.amazon normalization)
  const ecommerceBreakdowns: EcommerceBreakdown[] = [];
  const seenEcomIds = new Set<string>();
  if (Array.isArray(raw.ecommerce_breakdowns)) {
    for (const eb of raw.ecommerce_breakdowns) {
      if (!eb?.vendor) continue;
      const id = (eb.id || slugifyId(eb.vendor)).toLowerCase();
      seenEcomIds.add(id);
      ecommerceBreakdowns.push({
        id,
        vendor: eb.vendor,
        total_orders: Number(eb.total_orders || 0),
        gross_spend: r2(Number(eb.gross_spend ?? eb.gross_amex ?? 0)),
        direct_refunds: r2(Number(eb.direct_refunds || 0)),
        net_spend: r2(Number(eb.net_spend ?? eb.net_amex_before_pts ?? 0)),
        points_credits: eb.points_credits,
        open_returns_risk: eb.open_returns_risk,
        buckets: Array.isArray(eb.buckets) ? eb.buckets : [],
      });
    }
  }
  if (raw.amazon && !seenEcomIds.has("amazon")) {
    seenEcomIds.add("amazon");
    ecommerceBreakdowns.push({
      id: "amazon",
      vendor: "Amazon",
      total_orders: Number(raw.amazon.total_orders || 0),
      gross_spend: r2(Number(raw.amazon.gross_amex ?? raw.amazon.gross_spend ?? 0)),
      direct_refunds: r2(Number(raw.amazon.direct_refunds || 0)),
      net_spend: r2(Number(raw.amazon.net_amex_before_pts ?? raw.amazon.net_spend ?? 0)),
      points_credits: raw.amazon.points_credits,
      open_returns_risk: raw.amazon.open_returns_risk,
      buckets: Array.isArray(raw.amazon.buckets) ? raw.amazon.buckets : [],
    });
  }
  // Auto-compute live breakdowns for every marketplace in config/ecommerce.json that has transactions
  for (const vDef of ecomCfg.vendors || []) {
    const vid = vDef.id.toLowerCase();
    if (seenEcomIds.has(vid)) continue;
    let rx: RegExp;
    try { rx = new RegExp(vDef.pattern, "i"); } catch { continue; }
    const matched = spendTxns.filter((t) => rx.test(t.raw_merchant) || rx.test(t.canonical_merchant));
    if (matched.length === 0) continue;
    let gross = 0, refunds = 0, orderCount = 0;
    const catBuckets = new Map<string, { amount: number; count: number; accounts: Set<string> }>();
    for (const t of matched) {
      if (t.amount >= 0) {
        gross += t.amount;
        orderCount += 1;
      } else {
        refunds += Math.abs(t.amount);
      }
      const bKey = t.category || "General Orders";
      const cur = catBuckets.get(bKey) || { amount: 0, count: 0, accounts: new Set<string>() };
      cur.amount += t.amount;
      cur.count += 1;
      cur.accounts.add(t.account);
      catBuckets.set(bKey, cur);
    }
    const net = r2(gross - refunds);
    const buckets = [...catBuckets.entries()]
      .map(([name, info]) => ({
        name,
        amount: r2(info.amount),
        count: info.count,
        note: `${info.count} txn${info.count === 1 ? "" : "s"} across ${[...info.accounts].slice(0, 3).join(", ")}`,
      }))
      .sort((a, b) => b.amount - a.amount);
    seenEcomIds.add(vid);
    ecommerceBreakdowns.push({
      id: vid,
      vendor: vDef.name,
      total_orders: orderCount,
      gross_spend: r2(gross),
      direct_refunds: r2(refunds),
      net_spend: net,
      buckets,
    });
  }
  ecommerceBreakdowns.sort((a, b) => b.net_spend - a.net_spend);

  // Subscriptions
  const baseSubs = ((raw.subscriptions || []) as any[]).map((s, idx) => {
    const id = `SUB-${String(idx + 1).padStart(2, "0")}`;
    const gen = findCancellationGuide(s.name, cancelGuides);
    const subOv = ov.sub_overrides[id] || ov.sub_overrides[s.name] || {};
    return {
      id,
      ...s,
      status: subOv.status ?? s.status,
      cancel_url: subOv.cancel_url ?? s.cancel_url ?? gen?.url ?? "",
      cancel_method: subOv.cancel_method ?? s.cancel_method ?? gen?.method ?? "Check billing portal to manage.",
      notes: subOv.notes ?? s.notes ?? "",
    };
  });
  const customSubs = ov.custom_subscriptions.map((s) => {
    const subOv = ov.sub_overrides[s.id] || ov.sub_overrides[s.name] || {};
    return {
      ...s,
      status: subOv.status ?? s.status,
      cancel_url: subOv.cancel_url ?? s.cancel_url,
      cancel_method: subOv.cancel_method ?? s.cancel_method,
      notes: subOv.notes ?? s.notes ?? "",
    };
  });
  const subscriptions = [...baseSubs, ...customSubs];

  // Merchant stats & live rule match counts
  const merchStats = new Map<string, { raw_merchant: string; canonical_merchant: string; tier: string; category: string; count: number; total: number; mapped_by_rule?: string; classification_source: string; sources: Set<string> }>();
  for (const t of spendTxns) {
    const key = t.raw_merchant;
    const cur = merchStats.get(key) || {
      raw_merchant: t.raw_merchant,
      canonical_merchant: t.canonical_merchant,
      tier: t.tier,
      category: t.category,
      count: 0,
      total: 0,
      mapped_by_rule: t.mapped_by_rule,
      classification_source: t.classification_source,
      sources: new Set<string>(),
    };
    cur.count += 1;
    cur.total = r2(cur.total + t.amount);
    cur.sources.add(t.source);
    merchStats.set(key, cur);
  }

  const rulesWithStats = rules.map((r) => {
    let matches = 0;
    let total = 0;
    for (const t of spendTxns) {
      if (matchesMerchantRule(r, t.raw_merchant, t.unmasked_merchant || t.raw_merchant)) {
        matches += 1;
        total += t.amount;
      }
    }
    return { ...r, match_mode: r.match_mode || "substring", match_count: matches, match_total: r2(total) };
  });

  const topRawMerchants = [...merchStats.values()]
    .map((m) => ({ ...m, sources: [...m.sources] }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .slice(0, 80);

  // Merge Markdown reports directly from effective report directory (+ reports/) with saved in-app reports
  const eff = resolveEffectiveDirs(cfg);
  const fileReports = !cfg.use_demo_data && eff.effective_analyses_dir ? loadReportsFromAnalysesDir(eff.effective_analyses_dir) : [];
  const seenPaths = new Set(fileReports.map((r) => r.file_path).filter(Boolean));
  const seenTitles = new Set(fileReports.map((r) => r.title.trim().toLowerCase()));
  const mergedReports: LlmReport[] = [...fileReports];

  for (const r of ov.llm_reports) {
    if (!cfg.use_demo_data && r.id === "RPT-WELCOME" && (fileReports.length > 0 || ov.llm_reports.length > 1)) {
      continue;
    }
    if (r.file_path && seenPaths.has(r.file_path)) continue;
    if (seenTitles.has(r.title.trim().toLowerCase())) continue;
    mergedReports.push({
      ...r,
      source: r.id === "RPT-WELCOME" ? "demo" : r.source || "saved",
    });
  }

  const existingMetaReport = raw.meta?.report_path && fs.existsSync(raw.meta.report_path) ? raw.meta.report_path : "";
  const effectiveReportPath = fileReports[0]?.file_path || existingMetaReport || "";

  const curLoc = resolveCurrencyLocale(cfg.currency, cfg.locale, currenciesList);

  // Discover any pending PDF / Excel / unparsed statement docs in effective_statements_dir
  const llmOnlyExts = new Set(bankFmt.llm_only_extensions.map((e) => e.toLowerCase()));
  const pendingDocsMap = new Map<string, PendingStatementDoc>();
  for (const d of (raw.meta?.needs_llm_extraction || []) as PendingStatementDoc[]) {
    if (d?.file_name) pendingDocsMap.set(d.file_name, d);
  }
  if (!cfg.use_demo_data && eff.effective_statements_dir && fs.existsSync(eff.effective_statements_dir)) {
    const llmCache = loadLlmExtractedStatements(eff.effective_analyses_dir || cfg.analyses_dir);
    for (const fp of findStatementFiles(eff.effective_statements_dir, effCfg.configDir)) {
      const bn = path.basename(fp);
      const ext = path.extname(bn).toLowerCase();
      if (llmOnlyExts.has(ext) && !llmCache[bn]?.transactions?.length && !pendingDocsMap.has(bn)) {
        let size_bytes = 0;
        try { size_bytes = fs.statSync(fp).size; } catch { /* ignore */ }
        pendingDocsMap.set(bn, {
          file_path: fp,
          file_name: bn,
          ext,
          size_bytes,
          reason: ext === ".pdf" ? "PDF statement — needs Gemini extraction" : "Spreadsheet/text statement — needs Gemini extraction",
        });
      }
    }
  }
  const pendingStatementDocs = [...pendingDocsMap.values()];
  const cardPerks = raw.card_perks || raw.amex_perks || [];

  return {
    meta: {
      ...(raw.meta || {}),
      report_path: effectiveReportPath,
      analyses_dir: eff.effective_analyses_dir || cfg.analyses_dir || "",
      config_dir: effCfg.configDir,
      currency: curLoc.currency,
      locale: curLoc.locale,
      currency_symbol: curLoc.symbol,
      supported_currencies: currenciesList,
      tiers_config: effCfg.categoriesBundle.tiers,
      pending_statement_docs: pendingStatementDocs,
      active_report_name: eff.effective_report_name,
      effective_statements_dir: eff.effective_statements_dir,
      effective_statements_year: eff.effective_statements_year,
      available_reports: eff.available_reports,
      available_statement_years: eff.available_statement_years,
      file_reports_count: fileReports.length,
      overrides_count: effectiveTxns.filter((t) => t.overridden || Boolean(t.notes)).length,
      rules_count: rules.length,
      categories_count: categoriesConfig.length,
      github_repo_url: GITHUB_REPO_URL,
      github_issues_url: GITHUB_ISSUES_URL,
    },
    workspace: cfg,
    catLookup,
    categories_config: categoriesConfig,
    classification_stats: clsStats,
    unmapped_merchants: unmappedMerchants,
    kpis,
    tiers,
    monthly: raw.monthly || [],
    subscriptions,
    alerts: raw.alerts || [],
    done_alerts: ov.done_alerts,
    levers: raw.levers || [],
    card_perks: cardPerks,
    amex_perks: cardPerks,
    ecommerce_breakdowns: ecommerceBreakdowns,
    amazon: raw.amazon || null,
    merchant_rules: rulesWithStats,
    top_merchants: topRawMerchants,
    llm_reports: mergedReports,
    travel_intel: travelIntel,
    transactions: effectiveTxns,
  };
}

function filterTransactions(
  txns: EffectiveTxn[],
  opts: {
    search?: string;
    tier?: string;
    category?: string;
    source?: string;
    who?: string;
    month?: string;
    flow?: string;
    trip?: string;
    tag?: string;
    classification_status?: string;
    min_amount?: number;
    max_amount?: number;
    sort?: string;
    limit?: number;
    offset?: number;
  },
  catLookup?: CategoryLookup
) {
  let rows = txns;
  if (opts.search && opts.search.trim()) {
    const q = opts.search.trim().toLowerCase();
    rows = rows.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        (t.legacy_id && t.legacy_id.toLowerCase().includes(q)) ||
        t.canonical_merchant.toLowerCase().includes(q) ||
        t.raw_merchant.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.base_category.toLowerCase().includes(q) ||
        (t.notes && t.notes.toLowerCase().includes(q)) ||
        (t.trip_name && t.trip_name.toLowerCase().includes(q)) ||
        (t.passenger && t.passenger.toLowerCase().includes(q)) ||
        t.tags.some((tg) => tg.includes(q)) ||
        t.subcategory.toLowerCase().includes(q) ||
        t.account.toLowerCase().includes(q) ||
        t.date.includes(q)
    );
  }
  if (opts.tier && opts.tier !== "ALL") rows = rows.filter((t) => t.tier === opts.tier);
  if (opts.category && opts.category !== "ALL") rows = rows.filter((t) => t.category === opts.category);
  if (opts.source && opts.source !== "ALL") rows = rows.filter((t) => t.source === opts.source);
  if (opts.who && opts.who !== "ALL") rows = rows.filter((t) => t.who.toLowerCase() === opts.who!.toLowerCase());
  if (opts.month && opts.month !== "ALL") rows = rows.filter((t) => t.ym === opts.month);
  if (opts.flow && opts.flow !== "ALL") {
    if (opts.flow === "spend") rows = rows.filter((t) => t.flow !== "inflow");
    else rows = rows.filter((t) => t.flow === opts.flow);
  }
  if (opts.tag && opts.tag !== "ALL") rows = rows.filter((t) => t.tags.includes(opts.tag!));
  if (opts.classification_status && opts.classification_status !== "ALL") {
    if (opts.classification_status === "edited") rows = rows.filter((t) => Boolean(t.overridden));
    else if (opts.classification_status === "has_note") rows = rows.filter((t) => Boolean(t.notes && t.notes.trim()));
    else rows = rows.filter((t) => t.classification_source === opts.classification_status);
  }
  if (opts.trip && opts.trip !== "ALL") {
    const isTravelCat = (c: string) => (catLookup ? catLookup.hasRole(c, "travel") : false);
    if (opts.trip === "ANY_TRIP") rows = rows.filter((t) => Boolean(t.trip_id));
    else if (opts.trip === "IN_TRIP_RECLASSIFIED") rows = rows.filter((t) => Boolean(t.trip_id) && !isTravelCat(t.base_category));
    else if (opts.trip === "UNASSIGNED_TRAVEL") rows = rows.filter((t) => !t.trip_id && isTravelCat(t.base_category));
    else if (opts.trip === "HOME_ONLY") rows = rows.filter((t) => !t.trip_id);
    else rows = rows.filter((t) => t.trip_id === opts.trip || t.trip_name === opts.trip);
  }
  if (typeof opts.min_amount === "number") rows = rows.filter((t) => t.amount >= opts.min_amount!);
  if (typeof opts.max_amount === "number") rows = rows.filter((t) => t.amount <= opts.max_amount!);

  const sorted = [...rows];
  switch (opts.sort) {
    case "amount_desc":
      sorted.sort((a, b) => b.amount - a.amount);
      break;
    case "amount_asc":
      sorted.sort((a, b) => a.amount - b.amount);
      break;
    case "date_asc":
      sorted.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      break;
    case "merchant_asc":
      sorted.sort((a, b) => a.canonical_merchant.localeCompare(b.canonical_merchant));
      break;
    case "merchant_desc":
      sorted.sort((a, b) => b.canonical_merchant.localeCompare(a.canonical_merchant));
      break;
    case "account_asc":
      sorted.sort((a, b) => a.account.localeCompare(b.account));
      break;
    case "account_desc":
      sorted.sort((a, b) => b.account.localeCompare(a.account));
      break;
    case "category_asc":
      sorted.sort((a, b) => a.category.localeCompare(b.category));
      break;
    case "category_desc":
      sorted.sort((a, b) => b.category.localeCompare(a.category));
      break;
    default:
      sorted.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }

  const totalCount = sorted.length;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  let outflowTotal = 0, inflowTotal = 0, outflowCount = 0, inflowCount = 0;
  for (const t of sorted) {
    if (t.flow === "inflow") { inflowTotal += t.amount; inflowCount += 1; }
    else { outflowTotal += t.amount; outflowCount += 1; }
  }
  outflowTotal = r2(outflowTotal);
  inflowTotal = r2(inflowTotal);
  const netCashflow = r2(inflowTotal - outflowTotal);
  const totalAmount = inflowCount === 0 ? outflowTotal : outflowCount === 0 ? inflowTotal : netCashflow;

  const byVendor = new Map<
    string,
    {
      vendor: string;
      count: number;
      total: number;
      min_amount: number;
      max_amount: number;
      first_date: string;
      last_date: string;
      cat_totals: Map<string, number>;
      accounts: Set<string>;
    }
  >();
  for (const t of sorted) {
    const key = t.canonical_merchant;
    const cur = byVendor.get(key) || {
      vendor: key,
      count: 0,
      total: 0,
      min_amount: t.amount,
      max_amount: t.amount,
      first_date: t.date,
      last_date: t.date,
      cat_totals: new Map<string, number>(),
      accounts: new Set<string>(),
    };
    cur.count += 1;
    cur.total = r2(cur.total + t.amount);
    if (t.amount < cur.min_amount) cur.min_amount = t.amount;
    if (t.amount > cur.max_amount) cur.max_amount = t.amount;
    if (t.date < cur.first_date) cur.first_date = t.date;
    if (t.date > cur.last_date) cur.last_date = t.date;
    cur.cat_totals.set(t.category, (cur.cat_totals.get(t.category) || 0) + Math.abs(t.amount));
    cur.accounts.add(t.account);
    byVendor.set(key, cur);
  }

  const allVendors = [...byVendor.values()]
    .map((v) => {
      let primaryCat = "";
      let bestCatVal = -1;
      for (const [cat, val] of v.cat_totals.entries()) {
        if (val > bestCatVal) { bestCatVal = val; primaryCat = cat; }
      }
      return {
        vendor: v.vendor,
        count: v.count,
        total: v.total,
        avg: r2(v.count ? v.total / v.count : 0),
        min_amount: r2(v.min_amount),
        max_amount: r2(v.max_amount),
        first_date: v.first_date,
        last_date: v.last_date,
        primary_category: primaryCat,
        accounts: [...v.accounts].slice(0, 3),
      };
    })
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));

  const topMerchants = allVendors.slice(0, 10).map((v) => ({ merchant: v.vendor, count: v.count, total: v.total }));
  const vendors = allVendors.slice(0, 250);

  const offset = Math.max(0, opts.offset ?? 0);
  const limit = Math.min(250, Math.max(1, opts.limit ?? 100));
  const page = sorted.slice(offset, offset + limit);

  return {
    total_count: totalCount,
    total_amount: totalAmount,
    outflow_total: outflowTotal,
    outflow_count: outflowCount,
    inflow_total: inflowTotal,
    inflow_count: inflowCount,
    net_cashflow: netCashflow,
    offset,
    limit,
    returned_count: page.length,
    vendor_count: byVendor.size,
    vendors,
    top_merchants: topMerchants,
    transactions: page,
  };
}

function makeDashboardPayload(args: { tab?: string; search?: string; category?: string; month?: string; trip?: string } = {}) {
  const m = buildLiveModel();
  const initialTxns = filterTransactions(
    m.transactions,
    {
      search: args.search,
      category: args.category,
      month: args.month,
      trip: args.trip,
      flow: "spend",
      limit: 80,
    },
    m.catLookup
  );
  const categories = [...new Set([...m.catLookup.allCategoryNames, ...m.transactions.map((t) => t.category)])].sort();
  const tiersList = [...new Set([...m.catLookup.allTiers.map((t) => t.name), ...m.categories_config.map((g) => g.tier), ...m.transactions.map((t) => t.tier)])].sort();
  const tagsList = [...new Set([...m.categories_config.flatMap((g) => [...g.tags, ...g.sublevels.flatMap((s) => s.tags)]), ...m.transactions.flatMap((t) => t.tags)])].sort();
  const sourcesList = [...new Set(m.transactions.map((t) => t.source))].sort();
  const membersList = [...new Set(m.transactions.map((t) => t.who))].sort();
  return {
    initialView: {
      tab: args.tab || "overview",
      search: args.search || "",
      category: args.category || "ALL",
      month: args.month || "ALL",
      trip: args.trip || "ALL",
    },
    meta: m.meta,
    workspace: m.workspace,
    categories_config: m.categories_config,
    classification_stats: m.classification_stats,
    unmapped_merchants: m.unmapped_merchants,
    kpis: m.kpis,
    tiers: m.tiers,
    monthly: m.monthly,
    subscriptions: m.subscriptions,
    alerts: m.alerts,
    done_alerts: m.done_alerts,
    levers: m.levers,
    card_perks: m.card_perks,
    amex_perks: m.amex_perks,
    ecommerce_breakdowns: m.ecommerce_breakdowns,
    amazon: m.amazon,
    merchant_rules: m.merchant_rules,
    top_merchants: m.top_merchants,
    llm_reports: m.llm_reports,
    travel_intel: m.travel_intel,
    facets: {
      categories,
      tiers: tiersList,
      tags: tagsList,
      sources: sourcesList,
      members: membersList,
      total_transactions: m.transactions.length,
    },
    initialTransactions: initialTxns,
  };
}

const server = new McpServer({
  name: "household-finance",
  version: "2.7.0",
});

// UI Resource
server.registerResource(
  "Household Finance Workbench UI",
  APP_URI,
  {
    description: "Interactive local-first Household Finance Workbench — Setup & Reprocess, Travel Intelligence, Subscriptions, Categorization, Regex Merchant Mapping & Gemini Q&A",
    mimeType: "text/html;profile=mcp-app",
    _meta: { ui: { prefersBorder: false } },
  },
  async () => {
    const html = fs.readFileSync(HTML_PATH, "utf8");
    return { contents: [{ uri: APP_URI, mimeType: "text/html;profile=mcp-app", text: html }] };
  }
);

// Tool 1: Main Entrypoint
server.registerTool(
  "open_finance_dashboard",
  {
    title: "Household Finance Dashboard",
    description:
      "Open or update the interactive Household Finance Workbench in Antigravity (side pane or sidebar). Supports overview, spending, trips, subscriptions, transactions, merchants, reports, optimizer, alerts, and setup tabs.",
    inputSchema: {
      tab: z
        .enum(["overview", "spending", "trips", "subscriptions", "transactions", "merchants", "reports", "optimizer", "alerts", "setup"])
        .optional()
        .describe("Initial tab to focus"),
      search: z.string().optional(),
      category: z.string().optional(),
      month: z.string().optional(),
      trip: z.string().optional(),
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Household Finance" },
          { type: "global", title: "Household Finance" },
        ],
      },
    },
  },
  async (args) => {
    const structured = makeDashboardPayload(args);
    const k = structured.kpis;
    const cs = structured.classification_stats;
    const f = (n: number) => formatMoney(n, structured.meta.currency, structured.meta.locale, 2);
    const modeNote = structured.meta.is_demo ? " [DEMO MODE — configure folders in Setup]" : "";
    const text = [
      `Opened Household Finance Workbench (tab: ${structured.initialView.tab}, currency: ${structured.meta.currency}/${structured.meta.locale})${modeNote}.`,
      `- External Inflows: ${f(k.external_inflows)} | Total Net Outflows: ${f(k.total_economic_outflow)}`,
      `- Categorization: ${cs.rule_count} rules, ${cs.deterministic_count} deterministic, ${cs.manual_llm_count} manual/LLM, ${cs.unmapped_count} unmapped (${f(cs.unmapped_total)}).`,
    ].join("\n");
    return { content: [{ type: "text", text }], structuredContent: structured };
  }
);

// Tool 2: Query Transactions
server.registerTool(
  "query_transactions",
  {
    title: "Query Household Transactions",
    description:
      "Search, filter, sort, and aggregate transactions with live regex/substring merchant mappings, Travel Intelligence tags, and deterministic vs unmapped status.",
    inputSchema: {
      search: z.string().optional(),
      tier: z.string().optional(),
      category: z.string().optional(),
      source: z.string().optional(),
      who: z.string().optional(),
      month: z.string().optional(),
      flow: z.enum(["ALL", "spend", "outflow", "inflow", "credit"]).optional(),
      trip: z.string().optional(),
      tag: z.string().optional(),
      classification_status: z.enum(["ALL", "rule", "deterministic", "llm", "manual", "unmapped", "edited", "has_note"]).optional(),
      min_amount: z.number().optional(),
      max_amount: z.number().optional(),
      sort: z
        .enum([
          "date_desc",
          "date_asc",
          "amount_desc",
          "amount_asc",
          "merchant_asc",
          "merchant_desc",
          "account_asc",
          "account_desc",
          "category_asc",
          "category_desc",
        ])
        .optional(),
      limit: z.number().int().min(1).max(250).optional(),
      offset: z.number().int().min(0).optional(),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const m = buildLiveModel();
    const res = filterTransactions(m.transactions, args, m.catLookup);
    const f = (n: number) => formatMoney(n, m.meta.currency, m.meta.locale, 2, m.meta.supported_currencies);
    const summaryLine =
      res.inflow_count > 0 && res.outflow_count > 0
        ? `Matched ${res.total_count} transactions (Spend: ${f(res.outflow_total)} across ${res.outflow_count} txns | Inflows: ${f(res.inflow_total)} across ${res.inflow_count} txns | Net Cash Flow: ${f(res.net_cashflow)}).`
        : `Matched ${res.total_count} transactions totaling ${f(res.total_amount)}.`;
    const lines = [
      summaryLine,
      `Top merchants: ${res.top_merchants.slice(0, 5).map((x) => `${x.merchant} (${x.count}x, ${f(x.total)})`).join("; ")}`,
    ];
    return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: res };
  }
);

// Tool 3: Structured Summary Query
server.registerTool(
  "get_finance_summary",
  {
    title: "Get Household Finance Audit Section",
    description:
      "Fetch live structured data for overview, tiers, monthly, trips, subscriptions, alerts, card_perks (or amex_perks), ecommerce (or amazon), optimization, merchants, reports, setup, or unmapped (Stage 2 LLM classification queue).",
    inputSchema: {
      section: z.enum([
        "overview", "tiers", "monthly", "trips", "subscriptions", "alerts",
        "card_perks", "amex_perks", "ecommerce", "amazon", "optimization", "merchants", "reports", "setup", "unmapped",
      ]),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async ({ section }) => {
    const m = buildLiveModel();
    const map: Record<string, Record<string, unknown>> = {
      overview: { meta: m.meta, kpis: m.kpis, classification_stats: m.classification_stats },
      tiers: { tiers: m.tiers, categories_config: m.categories_config },
      monthly: { monthly: m.monthly },
      trips: { travel_intel: m.travel_intel },
      subscriptions: { subscriptions: m.subscriptions },
      alerts: { alerts: m.alerts, done_alerts: m.done_alerts },
      card_perks: { card_perks: m.card_perks },
      amex_perks: { card_perks: m.card_perks, amex_perks: m.amex_perks },
      ecommerce: { ecommerce_breakdowns: m.ecommerce_breakdowns },
      amazon: { ecommerce_breakdowns: m.ecommerce_breakdowns, amazon: m.amazon },
      optimization: { levers: m.levers },
      merchants: { config_dir: m.meta.config_dir, categories_config: m.categories_config, merchant_rules: m.merchant_rules, top_merchants: m.top_merchants },
      reports: { llm_reports: m.llm_reports },
      setup: { workspace: m.workspace, config_dir: m.meta.config_dir, pending_statement_docs: m.meta.pending_statement_docs || [], classification_stats: m.classification_stats, meta: m.meta },
      unmapped: { classification_stats: m.classification_stats, unmapped_merchants: m.unmapped_merchants },
    };
    const payload = map[section];
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: payload };
  }
);

// Tool 4: Specific-Expense Recategorization & Localized Notes
server.registerTool(
  "recategorize_transaction",
  {
    title: "Recategorize Specific Expense & Add Notes",
    description:
      "Persistently recategorize a specific expense by its unique transaction ID (TX-...), add/update localized notes, override its merchant display name or Trip tag, or reset its override (reset=true). Localized overrides & notes are saved directly in analyses_dir/transaction_overrides.json and synced onto the processed record in audit_dataset.json so they survive every statement reprocess.",
    inputSchema: {
      tx_id: z.string().describe("Unique transaction ID (e.g. TX-8f4a21c90b1e)"),
      category: z.string().optional().describe("New category name for this specific expense"),
      tier: z.string().optional(),
      canonical_merchant: z.string().optional().describe("Optional localized merchant label for this specific expense"),
      notes: z.string().optional().describe("Localized note for this specific expense (e.g. 'Work reimbursable', 'Birthday gift', 'Amazon order item details')"),
      tags: z.array(z.string()).optional().describe("Optional custom localized tags for this specific expense (e.g. ['reimbursable', 'gift'])"),
      apply_to_merchant: z.boolean().optional().describe("Default false (localized to this single expense). Set true to also create a reusable Merchant Rule in Config/merchant_rules.json."),
      match_mode: z.enum(["substring", "regex"]).optional(),
      trip_id: z.string().optional().describe("'AUTO', 'NONE', or a Trip ID"),
      source: z.enum(["manual", "llm"]).optional(),
      reset: z.boolean().optional().describe("Set true to clear localized category/merchant/note/trip overrides for this expense"),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const m = buildLiveModel();
    const target = m.transactions.find((t) => t.id === args.tx_id || t.legacy_id === args.tx_id);
    if (!target) return { content: [{ type: "text", text: `Transaction ${args.tx_id} not found.` }], isError: true };

    const txId = target.id;
    const cfg = loadWorkspaceConfig();
    const raw = loadRawDataset(cfg);
    const ov = loadOverrides(raw);
    const analysesTxOv = loadAnalysesTxOverrides(cfg);

    if (args.reset) {
      delete ov.tx_overrides[txId];
      if (target.legacy_id) delete ov.tx_overrides[target.legacy_id];
      delete ov.tx_trip_overrides[txId];
      if (target.legacy_id) delete ov.tx_trip_overrides[target.legacy_id];
      delete analysesTxOv[txId];
      if (target.legacy_id) delete analysesTxOv[target.legacy_id];
      saveOverrides(ov);
      saveAnalysesTxOverrides(cfg, analysesTxOv);
      syncRecordOverrideIntoDatasetFile(cfg, txId, target.legacy_id, null);
      const updated = makeDashboardPayload();
      return {
        content: [{ type: "text", text: `Reset localized overrides & notes for ${txId} (${target.raw_merchant}) back to automatic classification.` }],
        structuredContent: { ok: true, tx_id: txId, dashboard: updated },
      };
    }

    const effCfg = loadEffectiveConfig(cfg, ov);
    const catLookup = buildCategoryLookup(effCfg.categoriesBundle);
    const normalizedCat = args.category ? catLookup.normalizeCategory(args.category) : undefined;
    let chosenTier = args.tier || target.base_tier;
    if (!args.tier && normalizedCat) {
      chosenTier = catLookup.getTierForCategory(normalizedCat) || m.transactions.find((t) => t.base_category === normalizedCat)?.base_tier || chosenTier;
    }

    if (args.trip_id !== undefined) {
      if (args.trip_id === "AUTO" || args.trip_id === "") {
        delete ov.tx_trip_overrides[txId];
        if (target.legacy_id) delete ov.tx_trip_overrides[target.legacy_id];
      } else {
        ov.tx_trip_overrides[txId] = args.trip_id;
      }
    }

    if (args.apply_to_merchant && normalizedCat) {
      const pat = target.raw_merchant.trim();
      const rules = [...effCfg.rules];
      const idx = rules.findIndex((r) => r.pattern.toUpperCase() === pat.toUpperCase());
      const rule: MerchantRule = {
        id: idx >= 0 ? rules[idx].id : `R${String(Date.now()).slice(-5)}`,
        pattern: pat,
        match_mode: args.match_mode || "substring",
        canonical_name: args.canonical_merchant || target.canonical_merchant,
        tier: chosenTier,
        category: normalizedCat,
        tags: args.tags ? normalizeTagList(args.tags) : rules[idx]?.tags || [],
        notes: args.notes || "Created from inline recategorization",
        updated_at: new Date().toISOString().slice(0, 10),
      };
      if (idx >= 0) rules[idx] = rule;
      else rules.unshift(rule);
      ov.merchant_rules = rules;
      if (effCfg.configDir) saveMerchantRulesConfig(effCfg.configDir, rules);
    }

    // Always persist localized note / single-expense override when not exclusively creating a global rule (or when notes/trip/single-expense edit provided)
    const nowIso = new Date().toISOString();
    const prevLocal = analysesTxOv[txId] || ov.tx_overrides[txId] || {};
    const nextLocal: LocalizedTxOverride = {
      tx_id: txId,
      ...(prevLocal.tier ? { tier: prevLocal.tier } : {}),
      ...(prevLocal.category ? { category: prevLocal.category } : {}),
      ...(prevLocal.canonical_merchant ? { canonical_merchant: prevLocal.canonical_merchant } : {}),
      ...(prevLocal.notes ? { notes: prevLocal.notes } : {}),
      ...("tags" in prevLocal && Array.isArray(prevLocal.tags) && prevLocal.tags.length ? { tags: prevLocal.tags } : {}),
      ...("trip_id" in prevLocal && prevLocal.trip_id ? { trip_id: prevLocal.trip_id } : {}),
      source: args.source || prevLocal.source || "manual",
      updated_at: nowIso,
    };

    let hasLocalizedChange = false;
    if (!args.apply_to_merchant) {
      if (normalizedCat && normalizedCat !== target.category) {
        nextLocal.category = normalizedCat;
        nextLocal.tier = chosenTier;
        hasLocalizedChange = true;
      } else if (args.tier && args.tier !== target.base_tier) {
        nextLocal.tier = chosenTier;
        hasLocalizedChange = true;
      }
      if (args.canonical_merchant && args.canonical_merchant.trim() && args.canonical_merchant.trim() !== target.canonical_merchant) {
        nextLocal.canonical_merchant = args.canonical_merchant.trim();
        hasLocalizedChange = true;
      }
    }
    if (args.notes !== undefined) {
      const trimmedNote = args.notes.trim();
      if (trimmedNote) nextLocal.notes = trimmedNote;
      else delete nextLocal.notes;
      hasLocalizedChange = true;
    }
    if (args.tags !== undefined) {
      const cleanedTags = normalizeTagList(args.tags);
      if (cleanedTags.length) nextLocal.tags = cleanedTags;
      else delete nextLocal.tags;
      hasLocalizedChange = true;
    }
    if (args.trip_id !== undefined) {
      if (args.trip_id === "AUTO" || args.trip_id === "") delete nextLocal.trip_id;
      else nextLocal.trip_id = args.trip_id;
      hasLocalizedChange = true;
    }

    if (hasLocalizedChange) {
      const isEmpty = !nextLocal.category && !nextLocal.tier && !nextLocal.canonical_merchant && !nextLocal.notes && !nextLocal.tags?.length && !nextLocal.trip_id;
      if (isEmpty) {
        delete ov.tx_overrides[txId];
        delete analysesTxOv[txId];
        syncRecordOverrideIntoDatasetFile(cfg, txId, target.legacy_id, null);
      } else {
        ov.tx_overrides[txId] = {
          tier: nextLocal.tier,
          category: nextLocal.category,
          canonical_merchant: nextLocal.canonical_merchant,
          notes: nextLocal.notes,
          tags: nextLocal.tags,
          source: nextLocal.source,
        };
        analysesTxOv[txId] = nextLocal;
        syncRecordOverrideIntoDatasetFile(cfg, txId, target.legacy_id, nextLocal);
      }
    }

    saveOverrides(ov);
    saveAnalysesTxOverrides(cfg, analysesTxOv);
    const updated = makeDashboardPayload();
    const notePreview = nextLocal.notes ? ` • Note: "${nextLocal.notes}"` : "";
    return {
      content: [
        {
          type: "text",
          text: `Updated ${args.apply_to_merchant ? `all "${target.raw_merchant}" purchases` : `${txId} (${target.canonical_merchant})`} → [${chosenTier}] ${normalizedCat || target.category}${notePreview}.`,
        },
      ],
      structuredContent: { ok: true, tx_id: txId, override: nextLocal, dashboard: updated },
    };
  }
);

// Tool 5: Shared Config/ Manager — Cross-Year Merchant Rules (Substring & Regex) + Customizable Categories & Sublevels
const ruleItemSchema = z.object({
  id: z.string().optional(),
  pattern: z.string().min(2).describe("Substring or regular expression (e.g. 'ACH PAYMENT TO PACIFIC CREDIT U-[A-Z0-9]+')"),
  match_mode: z.enum(["substring", "regex"]).optional().describe("'substring' (default) or 'regex' (also auto-detected if wrapped in /.../)"),
  canonical_name: z.string().min(1).describe("Clean canonical merchant name (e.g. 'Pacific Credit Union')"),
  tier: z.string().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional().describe("Custom tags attached to every transaction matching this rule (e.g. ['mortgage', 'fixed-cost'])"),
  is_subscription: z.boolean().optional(),
  notes: z.string().optional(),
});

const sublevelItemSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  full_name: z.string().optional(),
  tags: z.array(z.string()).optional(),
  aliases: z.array(z.string()).optional(),
});

server.registerTool(
  "manage_merchant_mapping",
  {
    title: "Manage Config/ Merchant Rules & Breakdown Categories",
    description:
      "Manage cross-year Config/merchant_rules.json (action='save' | 'batch_save' | 'delete' supporting Substring, Regex, category/sublevel & custom tags) AND customizable Config/categories.json breakdown parent categories & sublevels (action='save_category' | 'delete_category'). Shared across all annual reports and applied automatically during statement processing.",
    inputSchema: {
      action: z.enum(["save", "batch_save", "delete", "save_category", "delete_category"]).default("save"),
      // Merchant rule fields
      id: z.string().optional(),
      pattern: z.string().optional(),
      match_mode: z.enum(["substring", "regex"]).optional(),
      canonical_name: z.string().optional(),
      tier: z.string().optional(),
      category: z.string().optional(),
      tags: z.array(z.string()).optional(),
      is_subscription: z.boolean().optional(),
      notes: z.string().optional(),
      rules: z.array(ruleItemSchema).optional().describe("Array of rules for action='batch_save'"),
      // Category & sublevel fields (for save_category / delete_category)
      category_id: z.string().optional().describe("Parent category ID (e.g. 'dining', 'kids')"),
      sublevel_id: z.string().optional().describe("Optional sublevel ID to delete in action='delete_category'"),
      name: z.string().optional().describe("Parent category name (e.g. 'Home Improvement')"),
      icon: z.string().optional().describe("Emoji icon for parent category (e.g. '🔨')"),
      color: z.string().optional().describe("Hex accent color (e.g. '#f97316')"),
      sublevels: z.array(sublevelItemSchema).optional().describe("Ordered list of sublevels under this parent category"),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const cfg = loadWorkspaceConfig();
    const raw = loadRawDataset(cfg);
    const ov = loadOverrides(raw);
    const effCfg = loadEffectiveConfig(cfg, ov);

    // Customizable Breakdown Categories & Sublevels (Config/categories.json)
    if (args.action === "save_category") {
      const name = (args.name || "").trim();
      if (!name) return { content: [{ type: "text", text: "Category name is required for save_category." }], isError: true };
      const cats = [...effCfg.categories];
      const targetId = (args.category_id || "").trim() || slugifyId(name);
      const idx = cats.findIndex((c) => c.id === targetId || c.name.toLowerCase() === name.toLowerCase());
      const existing = idx >= 0 ? cats[idx] : undefined;
      const tier = (args.tier || existing?.tier || buildCategoryLookup(effCfg.categoriesBundle).getTierByRole("core_living")).trim();
      const rawSubs = args.sublevels ?? existing?.sublevels ?? [];
      const sublevels = rawSubs.map((s, i) => {
        const sName = s.name.trim();
        return {
          id: (s.id || "").trim() || slugifyId(`${targetId}-${sName}-${i}`),
          name: sName,
          full_name: (s.full_name || "").trim() || (rawSubs.length === 1 && sName.toLowerCase() === name.toLowerCase() ? name : formatSublevelFullName(name, sName)),
          tags: normalizeTagList(s.tags),
          ...(s.aliases?.length ? { aliases: s.aliases.map((a) => a.trim()).filter(Boolean) } : {}),
        };
      });
      const nextGroup: CategoryGroup = {
        id: existing?.id || targetId,
        name,
        tier,
        icon: (args.icon || existing?.icon || "🏷️").trim(),
        color: (args.color || existing?.color || "#3b82f6").trim(),
        tags: normalizeTagList(args.tags ?? existing?.tags ?? [slugifyId(name)]),
        sublevels,
      };
      if (idx >= 0) cats[idx] = nextGroup;
      else cats.push(nextGroup);
      const savedPath = effCfg.configDir ? saveCategoriesConfig(effCfg.configDir, cats, effCfg.categoriesBundle.tiers, effCfg.categoriesBundle.system_categories) : "";
      const updated = makeDashboardPayload();
      return {
        content: [
          {
            type: "text",
            text: `Saved category "${nextGroup.name}" (${nextGroup.sublevels.length} sublevel(s), tags: ${nextGroup.tags.join(", ") || "none"})${savedPath ? ` → ${savedPath}` : ""}.`,
          },
        ],
        structuredContent: { ok: true, category: nextGroup, file: savedPath, dashboard: updated },
      };
    }

    if (args.action === "delete_category") {
      if (!args.category_id) return { content: [{ type: "text", text: "category_id is required for delete_category." }], isError: true };
      const cats = [...effCfg.categories];
      const idx = cats.findIndex((c) => c.id === args.category_id);
      if (idx < 0) return { content: [{ type: "text", text: `Category ${args.category_id} not found.` }], isError: true };
      let msg = "";
      if (args.sublevel_id) {
        cats[idx] = { ...cats[idx], sublevels: cats[idx].sublevels.filter((s) => s.id !== args.sublevel_id) };
        msg = `Deleted sublevel ${args.sublevel_id} from ${cats[idx].name}.`;
      } else {
        msg = `Deleted category "${cats[idx].name}".`;
        cats.splice(idx, 1);
      }
      if (effCfg.configDir) saveCategoriesConfig(effCfg.configDir, cats);
      const updated = makeDashboardPayload();
      return { content: [{ type: "text", text: msg }], structuredContent: { ok: true, dashboard: updated } };
    }

    // Merchant Mapping Rules (Config/merchant_rules.json)
    const rules = [...effCfg.rules];
    if (args.action === "delete") {
      if (!args.id) return { content: [{ type: "text", text: "Missing rule id for delete." }], isError: true };
      const before = rules.length;
      const nextRules = rules.filter((r) => r.id !== args.id);
      ov.merchant_rules = nextRules;
      saveOverrides(ov);
      if (effCfg.configDir) saveMerchantRulesConfig(effCfg.configDir, nextRules);
      const updated = makeDashboardPayload();
      return {
        content: [{ type: "text", text: before === nextRules.length ? `Rule ${args.id} not found.` : `Deleted merchant rule ${args.id} from Config.` }],
        structuredContent: { ok: true, dashboard: updated },
      };
    }

    const items =
      args.action === "batch_save"
        ? args.rules || []
        : [
            {
              id: args.id,
              pattern: args.pattern || "",
              match_mode: args.match_mode,
              canonical_name: args.canonical_name || "",
              tier: args.tier,
              category: args.category,
              tags: args.tags,
              is_subscription: args.is_subscription,
              notes: args.notes,
            },
          ];

    if (items.length === 0) return { content: [{ type: "text", text: "No rules provided." }], isError: true };

    const catLookup = buildCategoryLookup(effCfg.categoriesBundle);
    const now = new Date().toISOString().slice(0, 10);
    const savedIds: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const pattern = (it.pattern || "").trim();
      const canonicalName = (it.canonical_name || "").trim();
      const mode: "substring" | "regex" = it.match_mode || (/^\/.+\/[gimsuy]*$/.test(pattern) ? "regex" : "substring");
      const err = validateRulePattern(pattern, mode);
      if (err) return { content: [{ type: "text", text: err }], isError: true };
      if (!canonicalName) return { content: [{ type: "text", text: "canonical_name is required." }], isError: true };

      let idx = it.id ? rules.findIndex((r) => r.id === it.id) : -1;
      if (idx < 0) idx = rules.findIndex((r) => r.pattern.toUpperCase() === pattern.toUpperCase());

      const normCat = it.category?.trim() ? catLookup.normalizeCategory(it.category.trim()) : "";
      const resolvedTier = it.tier?.trim() || (normCat ? catLookup.getTierForCategory(normCat) || catLookup.getTierByRole("core_living") : "");

      const rule: MerchantRule = {
        id: idx >= 0 ? rules[idx].id : `R${String(Date.now() + i).slice(-5)}`,
        pattern,
        match_mode: mode,
        canonical_name: canonicalName,
        tier: resolvedTier,
        category: normCat,
        tags: normalizeTagList(it.tags),
        is_subscription: Boolean(it.is_subscription),
        notes: it.notes?.trim() || "",
        updated_at: now,
      };
      if (idx >= 0) rules[idx] = rule;
      else rules.unshift(rule);
      savedIds.push(rule.id);
    }

    ov.merchant_rules = rules;
    saveOverrides(ov);
    const savedFile = effCfg.configDir ? saveMerchantRulesConfig(effCfg.configDir, rules) : "";
    const updated = makeDashboardPayload();
    const firstRule = updated.merchant_rules.find((r) => r.id === savedIds[0]);
    const summary =
      items.length === 1
        ? `Saved ${firstRule?.match_mode || "substring"} rule "${firstRule?.pattern}" → "${firstRule?.canonical_name}" (${firstRule?.match_count ?? 0} txns, $${(firstRule?.match_total ?? 0).toFixed(2)})${savedFile ? ` in ${savedFile}` : ""}.`
        : `Saved ${items.length} merchant mapping rules${savedFile ? ` to ${savedFile}` : ""}. Remaining unmapped: ${updated.classification_stats.unmapped_count}.`;
    return {
      content: [{ type: "text", text: summary }],
      structuredContent: { ok: true, rule: firstRule, file: savedFile, saved_count: items.length, dashboard: updated },
    };
  }
);

// Tool 6: Subscriptions & Alert Checklist
server.registerTool(
  "manage_subscription",
  {
    title: "Manage Subscriptions & Alerts",
    description:
      "Update a subscription's cancellation status (action='update_status'), add a new tracked subscription (action='add'), or toggle an alert done/undone (action='toggle_alert').",
    inputSchema: {
      action: z.enum(["update_status", "add", "toggle_alert"]).default("update_status"),
      sub_id: z.string().optional(),
      status: z.enum(["keep", "essential", "audit", "cut", "cancel_soon", "cancel_planned", "cancel_drafted", "paused", "cancelled"]).optional(),
      notes: z.string().optional(),
      cancel_url: z.string().optional(),
      name: z.string().optional(),
      card: z.string().optional(),
      freq: z.string().optional(),
      run_rate_2027: z.number().min(0).optional(),
      category: z.string().optional(),
      flag: z.string().optional(),
      cancel_action: z.string().optional(),
      alert_id: z.string().optional(),
      done: z.boolean().optional(),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const cfg = loadWorkspaceConfig();
    const raw = loadRawDataset(cfg);
    const ov = loadOverrides(raw);

    if (args.action === "toggle_alert") {
      if (!args.alert_id) return { content: [{ type: "text", text: "Missing alert_id." }], isError: true };
      ov.done_alerts[args.alert_id] = Boolean(args.done);
      saveOverrides(ov);
      return { content: [{ type: "text", text: `Alert ${args.alert_id} done=${Boolean(args.done)}` }], structuredContent: { ok: true, done_alerts: ov.done_alerts } };
    }
    if (args.action === "add") {
      const name = (args.name || "").trim();
      if (name.length < 2) return { content: [{ type: "text", text: "Subscription name (min 2 chars) is required." }], isError: true };
      const id = `SUB-C${String(Date.now()).slice(-4)}`;
      const cost = args.run_rate_2027 ?? 0;
      const st = args.status || "audit";
      ov.custom_subscriptions.push({
        id,
        name,
        card: (args.card || "Unknown Card").trim(),
        freq: args.freq || "Monthly",
        actual_2026: cost,
        run_rate_2027: cost,
        net_2027: cost,
        status: st,
        flag: args.flag || "User-added subscription",
        action: args.cancel_action || "Review renewal",
        savings: st === "cut" || st === "cancel_planned" ? cost : 0,
        category: args.category || "Subscriptions",
        cancel_url: args.cancel_url || "",
        cancel_method: "Manage via billing portal",
        notes: args.notes || "",
      });
      saveOverrides(ov);
      const updated = makeDashboardPayload();
      return { content: [{ type: "text", text: `Added subscription "${name}" ($${cost}/yr, id=${id}).` }], structuredContent: { ok: true, id, dashboard: updated } };
    }

    const subId = (args.sub_id || "").trim();
    const status = args.status;
    if (!subId || !status) return { content: [{ type: "text", text: "sub_id and status are required." }], isError: true };
    ov.sub_overrides[subId] = {
      ...ov.sub_overrides[subId],
      status,
      ...(args.notes !== undefined ? { notes: args.notes } : {}),
      ...(args.cancel_url !== undefined ? { cancel_url: args.cancel_url } : {}),
      updated_at: new Date().toISOString().slice(0, 10),
    };
    saveOverrides(ov);
    const updated = makeDashboardPayload();
    return { content: [{ type: "text", text: `Updated subscription ${subId} → status "${status}".` }], structuredContent: { ok: true, dashboard: updated } };
  }
);

// Tool 7: Trips & Travel Intelligence
server.registerTool(
  "manage_trips",
  {
    title: "Manage Travel Intelligence & Trips",
    description:
      "Manage Travel Intelligence trips: create/edit a trip (save_trip), delete a trip (delete_trip), toggle rolling in-trip dining/groceries/Ubers into Travel (toggle_rollup), or assign a single transaction's trip tag (assign_tx).",
    inputSchema: {
      action: z.enum(["save_trip", "delete_trip", "toggle_rollup", "assign_tx"]).default("toggle_rollup"),
      id: z.string().optional(),
      name: z.string().optional(),
      destination: z.string().optional(),
      start_date: z.string().optional(),
      end_date: z.string().optional(),
      location_keywords: z.array(z.string()).optional(),
      booking_keywords: z.array(z.string()).optional(),
      passenger_keywords: z.array(z.string()).optional(),
      match_date_window: z.boolean().optional(),
      notes: z.string().optional(),
      rollup_mode: z.boolean().optional(),
      tx_id: z.string().optional(),
      trip_id: z.string().optional(),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const cfg = loadWorkspaceConfig();
    const raw = loadRawDataset(cfg);
    const ov = loadOverrides(raw);

    if (args.action === "toggle_rollup") {
      ov.travel_rollup_mode = args.rollup_mode !== undefined ? args.rollup_mode : !ov.travel_rollup_mode;
      saveOverrides(ov);
      const updated = makeDashboardPayload({ tab: "trips" });
      return {
        content: [{ type: "text", text: `Travel rollup mode set to ${ov.travel_rollup_mode ? "ON" : "OFF"}.` }],
        structuredContent: { ok: true, rollup_mode: ov.travel_rollup_mode, dashboard: updated },
      };
    }
    if (args.action === "assign_tx") {
      if (!args.tx_id) return { content: [{ type: "text", text: "Missing tx_id." }], isError: true };
      if (!args.trip_id || args.trip_id === "AUTO") delete ov.tx_trip_overrides[args.tx_id];
      else ov.tx_trip_overrides[args.tx_id] = args.trip_id;
      saveOverrides(ov);
      const updated = makeDashboardPayload();
      return { content: [{ type: "text", text: `Updated trip tag for ${args.tx_id} → ${args.trip_id || "AUTO"}.` }], structuredContent: { ok: true, dashboard: updated } };
    }
    if (args.action === "delete_trip") {
      if (!args.id) return { content: [{ type: "text", text: "Missing trip id." }], isError: true };
      ov.trips = ov.trips.filter((t) => t.id !== args.id);
      saveOverrides(ov);
      const updated = makeDashboardPayload({ tab: "trips" });
      return { content: [{ type: "text", text: `Deleted trip ${args.id}.` }], structuredContent: { ok: true, dashboard: updated } };
    }

    const name = (args.name || "").trim();
    const start_date = (args.start_date || "").trim();
    const end_date = (args.end_date || "").trim();
    if (!name || !start_date || !end_date) {
      return { content: [{ type: "text", text: "name, start_date, and end_date are required." }], isError: true };
    }
    const idx = args.id ? ov.trips.findIndex((t) => t.id === args.id) : -1;
    const existing = idx >= 0 ? ov.trips[idx] : undefined;
    const trip: TripDef = {
      id: existing ? existing.id : `TRIP-${String(Date.now()).slice(-4)}`,
      name,
      destination: (args.destination || existing?.destination || name).trim(),
      start_date,
      end_date,
      location_keywords: args.location_keywords ?? existing?.location_keywords ?? [name.toUpperCase()],
      booking_keywords: args.booking_keywords ?? existing?.booking_keywords ?? [],
      passenger_keywords: args.passenger_keywords ?? existing?.passenger_keywords,
      booking_window_start: existing?.booking_window_start,
      booking_window_end: existing?.booking_window_end,
      match_date_window: args.match_date_window ?? existing?.match_date_window ?? true,
      notes: args.notes ?? existing?.notes ?? "",
    };
    if (idx >= 0) ov.trips[idx] = trip;
    else ov.trips.push(trip);
    saveOverrides(ov);
    const updated = makeDashboardPayload({ tab: "trips" });
    const liveTrip = updated.travel_intel.trips.find((t) => t.id === trip.id);
    return {
      content: [{ type: "text", text: `Saved trip "${trip.name}" (${trip.start_date} – ${trip.end_date}): ${liveTrip?.tx_count ?? 0} txns, $${(liveTrip?.total_spend ?? 0).toFixed(2)}.` }],
      structuredContent: { ok: true, trip: liveTrip, dashboard: updated },
    };
  }
);

// Tool 8: Workspace Setup, Statement Reprocessing, LLM Document Import & Saving Reports
const extractedTxnSchema = z.object({
  date: z.string().describe("Transaction date (YYYY-MM-DD, DD-Mon-YYYY, or MM/DD/YYYY)"),
  merchant: z.string().min(1).describe("Raw merchant / description from the statement"),
  amount: z.number().describe("Positive spend amount (or positive deposit amount when flow='inflow'; negative for credit/refund)"),
  flow: z.enum(["outflow", "inflow", "credit"]).optional(),
  category: z.string().optional().describe("Optional Gemini-suggested category if deterministic rules do not match"),
  ref_id: z.string().optional(),
  notes: z.string().optional(),
});

server.registerTool(
  "manage_workspace",
  {
    title: "Configure Workspace, Reprocess Statements, Import LLM-Extracted Docs & Save Reports",
    description:
      "Configure local folders, currency/locale & integrations (action='configure'), re-ingest and deterministically classify statements (action='reprocess' — supports CSV, TSV, OFX/QFX and flags PDF/Excel/unknown bank docs for Gemini), import transactions extracted by Gemini from a PDF/Excel/unknown-bank statement into the persistent cache and merge them into the report (action='import_extracted'), or save a Markdown report (action='save_report').",
    inputSchema: {
      action: z.enum(["configure", "reprocess", "import_extracted", "save_report"]).default("configure"),
      // configure fields
      statements_dir: z.string().optional().describe("Absolute path to Statements root folder (supports per-year subdirectories like 2025/, 2026/, or flat CSVs)"),
      analyses_dir: z.string().optional().describe("Absolute path to Analyses root folder (each named/annual report lives in its own subdirectory, e.g. Analyses/2026/)"),
      config_dir: z.string().optional().describe("Absolute path to shared cross-year Config/ folder holding categories.json & merchant_rules.json (defaults to sibling Config/ parallel to Statements/ and Analyses/)"),
      active_report_name: z.string().optional().describe("Named/annual report subdirectory under analyses_dir (e.g. '2026', '2025', '2026-Annual-Audit', or '__root__')"),
      statements_year: z.string().optional().describe("Optional year subdirectory under statements_dir (e.g. '2026', '2025', or '__root__')"),
      currency: z.string().optional().describe("Display currency ISO code (e.g. 'USD', 'INR', 'CAD', 'EUR', 'GBP', 'AUD', 'SGD', 'AED', 'JPY')"),
      locale: z.string().optional().describe("Display number/date locale (e.g. 'en-US', 'en-IN', 'en-CA', 'en-GB', or '' for auto from currency)"),
      custom_dataset_path: z.string().optional().describe("Optional path to an existing audit_dataset.json"),
      home_city_keywords: z.array(z.string()).optional().describe("Home city/state keywords excluded from Travel Intelligence date-window matching"),
      home_zips: z.array(z.string()).optional().describe("Home ZIP codes excluded from Travel Uber matching"),
      enable_gmail: z.boolean().optional().describe("Allow Gemini to use existing Gmail plugin for receipts & cancellation drafts"),
      enable_gdrive_backup: z.boolean().optional().describe("Allow backing up analyses & overrides to Google Drive via gdrive plugin"),
      gdrive_backup_folder: z.string().optional().describe("Target Google Drive folder name for backups"),
      use_demo_data: z.boolean().optional().describe("Switch between synthetic demo dataset and your local statements/analyses folders"),
      // import_extracted fields (LLM fallback for PDFs, Excel, or unknown bank formats)
      source_file: z.string().optional().describe("Filename or full path of the PDF/Excel/unknown-bank statement extracted by Gemini"),
      account: z.string().optional().describe("Account or card label (e.g. 'HDFC Millennia CC', 'TD Chequing')"),
      source: z.string().optional().describe("Source type: 'BANK', 'CARD', 'AMEX', 'APPLE', 'HSBC', etc."),
      who: z.string().optional().describe("Household member name (default 'Household')"),
      transactions: z.array(extractedTxnSchema).optional().describe("Structured transactions extracted by Gemini for action='import_extracted'"),
      // save_report fields
      title: z.string().optional(),
      report_type: z.string().optional(),
      summary: z.string().optional(),
      markdown: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const cfg = loadWorkspaceConfig();

    if (args.action === "import_extracted") {
      const srcRaw = (args.source_file || "").trim();
      const txList = args.transactions || [];
      if (!srcRaw || txList.length === 0) {
        return {
          content: [{ type: "text", text: "source_file and a non-empty transactions array are required for import_extracted." }],
          isError: true,
        };
      }
      if (args.statements_dir !== undefined) cfg.statements_dir = args.statements_dir.trim();
      if (args.analyses_dir !== undefined) cfg.analyses_dir = args.analyses_dir.trim();
      if (args.config_dir !== undefined) cfg.config_dir = args.config_dir.trim();
      if (args.active_report_name !== undefined) {
        const rn = args.active_report_name.trim();
        cfg.active_report_name = rn === "__root__" ? "__root__" : sanitizeReportName(rn);
      }
      cfg.use_demo_data = false;
      saveWorkspaceConfig(cfg);

      const eff = resolveEffectiveDirs(cfg);
      const curLoc = resolveCurrencyLocale(cfg.currency, cfg.locale);
      const analDir = eff.effective_analyses_dir || cfg.analyses_dir || DATA_DIR;
      const stmtDir = eff.effective_statements_dir || cfg.statements_dir || "";
      const reportLabel = eff.effective_report_name && eff.effective_report_name !== "__root__" ? eff.effective_report_name : "";
      const fileName = path.basename(srcRaw);

      const cacheFile = saveLlmExtractedStatement(analDir, {
        file_name: fileName,
        file_path: srcRaw.includes(path.sep) ? srcRaw : undefined,
        account: (args.account || fileName.replace(/\.[^.]+$/, "")).trim(),
        source: (args.source || "CARD").trim().toUpperCase(),
        who: (args.who || "Household").trim(),
        extracted_at: new Date().toISOString(),
        transactions: txList,
      });

      const rawPre = loadRawDataset(cfg);
      const ovPre = loadOverrides(rawPre);
      const effCfg = loadEffectiveConfig(cfg, ovPre);
      const result = ingestStatementsFolder(stmtDir || analDir, analDir, cfg.home_city_keywords, reportLabel, effCfg.configDir, curLoc.currency, curLoc.locale);
      cfg.last_reprocessed_at = new Date().toISOString();
      cfg.last_reprocess_files = result.files_processed;
      saveWorkspaceConfig(cfg);

      const updated = makeDashboardPayload({ tab: "transactions" });
      return {
        content: [
          {
            type: "text",
            text: [
              `Imported ${txList.length} Gemini-extracted transaction(s) from "${fileName}" into ${cacheFile} and merged into report "${reportLabel || "root"}".`,
              `- Total transactions now: ${result.total_transactions} (${result.needs_llm_extraction.length} document(s) still pending LLM extraction).`,
            ].join("\n"),
          },
        ],
        structuredContent: { ok: true, cache_file: cacheFile, pending_statement_docs: result.needs_llm_extraction, dashboard: updated },
      };
    }

    if (args.action === "save_report") {
      const title = (args.title || "").trim();
      const summary = (args.summary || "").trim();
      const markdown = (args.markdown || "").trim();
      if (title.length < 3 || !markdown) {
        return { content: [{ type: "text", text: "title (min 3 chars) and markdown are required for save_report." }], isError: true };
      }
      const raw = loadRawDataset(cfg);
      const ov = loadOverrides(raw);
      const createdAt = new Date().toISOString().slice(0, 10);

      // Save Markdown file inside effective report directory (analyses_dir/<report_name>/reports) if configured
      let savedFile = "";
      let relName = "";
      const eff = resolveEffectiveDirs(cfg);
      const targetAnalDir = eff.effective_analyses_dir || cfg.analyses_dir;
      if (targetAnalDir) {
        try {
          const rptDir = path.join(targetAnalDir, "reports");
          fs.mkdirSync(rptDir, { recursive: true });
          const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60) || "report";
          savedFile = path.join(rptDir, `${createdAt}_${safeName}.md`);
          relName = `reports/${createdAt}_${safeName}.md`;
          fs.writeFileSync(savedFile, `# ${title}\n\n> ${summary || markdown.slice(0, 160)}\n\n${markdown}\n`, "utf8");
        } catch (e) {
          console.error("Failed to write report markdown to analyses_dir:", e);
        }
      }

      const rpt: LlmReport = {
        id: savedFile ? `FILE-${relName.replace(/[^a-zA-Z0-9_-]/g, "_")}` : `RPT-${String(Date.now()).slice(-6)}`,
        title,
        report_type: args.report_type || "LLM Analysis",
        created_at: createdAt,
        summary: summary || markdown.slice(0, 160),
        markdown,
        tags: args.tags || ["gemini", "report"],
        source: savedFile ? "file" : "saved",
        ...(savedFile ? { file_path: savedFile, file_name: relName } : {}),
      };
      // Only store in overrides if analyses_dir wasn't configured or file write failed
      if (!savedFile) {
        ov.llm_reports.unshift(rpt);
        saveOverrides(ov);
      }

      const updated = makeDashboardPayload({ tab: "reports" });
      return {
        content: [{ type: "text", text: `Saved report "${rpt.title}"${savedFile ? ` to ${savedFile}` : ` (id=${rpt.id})`}.` }],
        structuredContent: { ok: true, report: rpt, file: savedFile, dashboard: updated },
      };
    }

    if (args.action === "configure") {
      if (args.statements_dir !== undefined) cfg.statements_dir = args.statements_dir.trim();
      if (args.analyses_dir !== undefined) cfg.analyses_dir = args.analyses_dir.trim();
      if (args.config_dir !== undefined) cfg.config_dir = args.config_dir.trim();
      if (args.currency !== undefined) cfg.currency = resolveCurrencyLocale(args.currency).currency;
      if (args.locale !== undefined) cfg.locale = args.locale.trim() === "auto" ? "" : args.locale.trim();
      if (args.active_report_name !== undefined) {
        const rn = args.active_report_name.trim();
        cfg.active_report_name = rn === "__root__" ? "__root__" : sanitizeReportName(rn);
      }
      if (args.statements_year !== undefined) {
        const sy = args.statements_year.trim();
        cfg.statements_year = sy === "__root__" ? "__root__" : sanitizeReportName(sy);
      }
      if (args.custom_dataset_path !== undefined) cfg.custom_dataset_path = args.custom_dataset_path.trim() || undefined;
      if (args.home_city_keywords !== undefined) cfg.home_city_keywords = args.home_city_keywords;
      if (args.home_zips !== undefined) cfg.home_zips = args.home_zips;
      if (args.enable_gmail !== undefined) cfg.enable_gmail = args.enable_gmail;
      if (args.enable_gdrive_backup !== undefined) cfg.enable_gdrive_backup = args.enable_gdrive_backup;
      if (args.gdrive_backup_folder !== undefined) cfg.gdrive_backup_folder = args.gdrive_backup_folder.trim() || "Household Finance Backups";
      if (args.use_demo_data !== undefined) cfg.use_demo_data = args.use_demo_data;
      saveWorkspaceConfig(cfg);
      const eff = resolveEffectiveDirs(cfg);
      const curLoc = resolveCurrencyLocale(cfg.currency, cfg.locale);
      const isQuickSwitch =
        (args.active_report_name !== undefined || args.currency !== undefined) &&
        args.statements_dir === undefined &&
        args.analyses_dir === undefined;
      const updated = makeDashboardPayload({ tab: isQuickSwitch ? "overview" : "setup" });
      return {
        content: [
          {
            type: "text",
            text: `Saved workspace settings: currency=${curLoc.currency} (${curLoc.locale}), report="${eff.effective_report_name || "(root)"}", statements="${eff.effective_statements_dir || "(unset)"}", analyses="${eff.effective_analyses_dir || "(unset)"}", config="${eff.effective_config_dir || "(demo)"}", gmail=${cfg.enable_gmail}, gdrive_backup=${cfg.enable_gdrive_backup}, demo=${cfg.use_demo_data}.`,
          },
        ],
        structuredContent: { ok: true, workspace: cfg, resolved: eff, dashboard: updated },
      };
    }

    // action === "reprocess"
    if (args.statements_dir !== undefined) cfg.statements_dir = args.statements_dir.trim();
    if (args.analyses_dir !== undefined) cfg.analyses_dir = args.analyses_dir.trim();
    if (args.config_dir !== undefined) cfg.config_dir = args.config_dir.trim();
    if (args.currency !== undefined) cfg.currency = resolveCurrencyLocale(args.currency).currency;
    if (args.locale !== undefined) cfg.locale = args.locale.trim() === "auto" ? "" : args.locale.trim();
    if (args.active_report_name !== undefined) {
      const rn = args.active_report_name.trim();
      cfg.active_report_name = rn === "__root__" ? "__root__" : sanitizeReportName(rn);
    }
    if (args.statements_year !== undefined) {
      const sy = args.statements_year.trim();
      cfg.statements_year = sy === "__root__" ? "__root__" : sanitizeReportName(sy);
    }
    cfg.use_demo_data = false;

    const eff = resolveEffectiveDirs(cfg);
    const curLoc = resolveCurrencyLocale(cfg.currency, cfg.locale);
    // Ensure Config/ files are initialized/migrated before running ingestion!
    const rawPre = loadRawDataset(cfg);
    const ovPre = loadOverrides(rawPre);
    const effCfg = loadEffectiveConfig(cfg, ovPre);

    const stmtDir = eff.effective_statements_dir || cfg.statements_dir || "";
    const analDir = eff.effective_analyses_dir || cfg.analyses_dir || DATA_DIR;
    const reportLabel = eff.effective_report_name && eff.effective_report_name !== "__root__" ? eff.effective_report_name : "";
    if (!stmtDir) {
      return {
        content: [{ type: "text", text: "Statements Folder (statements_dir) is not set yet. Configure statements_dir, analyses_dir, config_dir, and optional Report Name / Year first in the Setup tab." }],
        isError: true,
      };
    }
    try {
      const result = ingestStatementsFolder(stmtDir, analDir, cfg.home_city_keywords, reportLabel, effCfg.configDir, curLoc.currency, curLoc.locale);
      cfg.last_reprocessed_at = new Date().toISOString();
      cfg.last_reprocess_files = result.files_processed;
      saveWorkspaceConfig(cfg);

      // Merge any newly detected trips without overwriting user's customized trips
      const ov = loadOverrides(result.dataset);
      if (ov.trips.length === 0 && result.dataset.detected_trips?.length) {
        ov.trips = result.dataset.detected_trips;
        saveOverrides(ov);
      }

      const updated = makeDashboardPayload({ tab: "overview" });
      return {
        content: [
          {
            type: "text",
            text: [
              `Reprocessed ${result.files_processed.length} statement file(s) from "${stmtDir}" → "${analDir}"${reportLabel ? ` (Report: ${reportLabel})` : ""}.`,
              `- Transactions: ${result.total_transactions} (${result.deterministic_count} deterministic, ${updated.classification_stats.rule_count} matched by rules, ${updated.classification_stats.unmapped_count} unmapped ready for Gemini LLM review).`,
              `- Auto-detected: ${result.subscriptions_detected} subscriptions, ${result.trips_detected} trips.`,
              ...(result.needs_llm_extraction.length
                ? [`- Pending LLM Document Extraction (${result.needs_llm_extraction.length}): ${result.needs_llm_extraction.map((d) => `${d.file_name} (${d.reason})`).join("; ")}. Read each with read_file and import via manage_workspace(action='import_extracted').`]
                : []),
            ].join("\n"),
          },
        ],
        structuredContent: { ok: true, report_name: reportLabel, reprocess: { ...result, dataset: undefined }, dashboard: updated },
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Reprocess failed: ${err instanceof Error ? err.message : String(err)}` }],
        isError: true,
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Household Finance MCP server error:", err);
  process.exit(1);
});
