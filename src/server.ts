import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  classifyDeterministic,
  ClassificationSource,
  GENERIC_CANCEL_META,
  unmaskVendor,
} from "./classifier.js";
import { ingestStatementsFolder } from "./ingest.js";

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

interface RawTxn {
  id: string;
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
}

interface EffectiveTxn extends RawTxn {
  raw_merchant: string;
  canonical_merchant: string;
  base_tier: string;
  base_category: string;
  tags: string[];
  classification_source: ClassificationSource;
  confidence: "high" | "medium" | "low";
  mapped_by_rule?: string;
  overridden?: boolean;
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

interface MerchantRule {
  id: string;
  pattern: string;
  match_mode?: "substring" | "regex";
  canonical_name: string;
  tier: string;
  category: string;
  is_subscription?: boolean;
  notes?: string;
  updated_at: string;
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

const DEFAULT_ONLINE_EXCLUSIONS = [
  "AMAZON", "AMZN", "INSTACART", "WALMART.COM", "WALMART2000", "WWW COSTCO", "COSTCO WHSE",
  "TEMU", "PAYPAL", "GRUBHUB", "UBER EATS", "DOORDASH", "APPLE.COM", "APPLE SERVICES",
  "CLAUDE", "ANTHROPIC", "OPENAI", "OPENROUTER", "GOOGLE", "NETFLIX", "HULU", "YOUTUBE",
  "SLING", "GOODRX", "AUDIBLE", "DEEPSTASH", "KINDLE", "CLEARME", "PUBLIC STORAGE",
  "VERIZON", "DOMINION", "ERIEINSURANCE", "MONTHLY INSTALLMENTS", "PLATINUM ", "MASTERCARD",
  "HONEYFUND", "CONSULAR", "TIKTOK", "SP ", "WWW.", "SQSP*", "MINT MOBILE", "B&H PHOTO",
  "EPSON", "LULULEMON", "NORDRACKCOM", "FINISHLINE", "DOLLAR TREE", "HOME DEPOT", "LOWE'S",
  "TARGET", "UPS ", "USPS", "FEDEX", "WHOLE LATTE", "ARCTERYX", "HELLY HANSEN", "REI.COM",
  "MIELE", "DREAME", "WMT PLUS", "SHISEIDO", "DAILY CASH ADJUSTMENT",
];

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
1. Open the **⚙ Setup & Data** tab (top bar) and enter:
   - **Statements Folder**: directory containing your exported bank/credit card CSVs (AMEX, Apple Card, HSBC, Chase, Capital One, Citi, Discover, BofA, or generic CSVs).
   - **Analyses Folder**: directory where processed datasets and Markdown audit reports will be saved.
   - **Home City / Region Keywords**: e.g. \`SEATTLE, BELLEVUE, WA\` so Travel Intelligence separates local dining/Ubers from away-from-home trips.
2. Click **🔄 Reprocess Statements Now** to run the **Stage 1 Deterministic Pipeline** (vendor unmasking, regex & substring merchant rules, category classification, recurring subscription detection, and trip detection).
3. Click **🤖 Classify Unmapped with Gemini** to classify any remaining cryptic or unmapped merchants (e.g., PayPal, Square, Checks) and save reusable **Substring or Regex Merchant Rules**.
4. *(Optional)* Enable **Gmail** (uses the official Antigravity Gmail plugin) for receipt verification & cancellation drafts, and **Google Drive** for backing up your analyses.`,
  },
];

function addDays(isoDate: string, delta: number): string {
  const dt = new Date(isoDate + "T12:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

// Normalize legacy category names so Dining unifies Restaurants + Cafes/Bakeries and Food Delivery
function normalizeCategoryName(cat: string): string {
  const c = (cat || "").trim();
  if (
    c === "Restaurants & Dining" ||
    c === "Coffee, Cafes & Bakeries" ||
    c === "Dining — Restaurants, Cafes & Bakeries" ||
    c === "Restaurant and Dining"
  ) {
    return "Dining — Restaurants & Dining";
  }
  if (c === "Food Delivery (Grubhub & Uber Eats)" || c === "Food Delivery") {
    return "Dining — Food Delivery";
  }
  return c;
}

function isDiningCategory(cat: string): boolean {
  return (
    cat.startsWith("Dining") ||
    cat === "Restaurants & Dining" ||
    cat === "Coffee, Cafes & Bakeries" ||
    cat.includes("Food Delivery")
  );
}

// Compile & safely test a MerchantRule (supports substring, explicit regex mode, or /pattern/flags literal)
export function validateRulePattern(pattern: string, matchMode?: "substring" | "regex"): string | null {
  const trimmed = pattern.trim();
  if (!trimmed) return "Pattern cannot be empty.";
  const isSlashRegex = /^\/.+\/[gimsuy]*$/.test(trimmed);
  if (matchMode === "regex" || isSlashRegex) {
    try {
      if (isSlashRegex) {
        const lastSlash = trimmed.lastIndexOf("/");
        new RegExp(trimmed.slice(1, lastSlash), trimmed.slice(lastSlash + 1) || "i");
      } else {
        new RegExp(trimmed, "i");
      }
    } catch (err) {
      return `Invalid regex pattern "${trimmed}": ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return null;
}

function matchesMerchantRule(rule: MerchantRule, rawMerchant: string, unmaskedMerchant: string): boolean {
  const pat = (rule.pattern || "").trim();
  if (!pat) return false;
  const isSlashRegex = /^\/.+\/[gimsuy]*$/.test(pat);
  if (rule.match_mode === "regex" || isSlashRegex) {
    try {
      let rx: RegExp;
      if (isSlashRegex) {
        const lastSlash = pat.lastIndexOf("/");
        const body = pat.slice(1, lastSlash);
        const flags = pat.slice(lastSlash + 1) || "i";
        rx = new RegExp(body, flags.includes("i") ? flags : flags + "i");
      } else {
        rx = new RegExp(pat, "i");
      }
      return rx.test(rawMerchant) || rx.test(unmaskedMerchant);
    } catch {
      return false;
    }
  }
  const upPat = pat.toUpperCase();
  return rawMerchant.toUpperCase().includes(upPat) || unmaskedMerchant.toUpperCase().includes(upPat);
}

function loadWorkspaceConfig(): WorkspaceConfig {
  try {
    if (fs.existsSync(WORKSPACE_CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(WORKSPACE_CONFIG_PATH, "utf8")) as Partial<WorkspaceConfig>;
      return {
        statements_dir: parsed.statements_dir ?? "",
        analyses_dir: parsed.analyses_dir ?? "",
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
      custom_dataset_path: LEGACY_DATA_PATH,
      home_city_keywords: [],
      home_zips: [],
      enable_gmail: true,
      enable_gdrive_backup: false,
      gdrive_backup_folder: "Household Finance Backups",
      use_demo_data: false,
    };
  }
  return {
    statements_dir: "",
    analyses_dir: "",
    home_city_keywords: ["SEATTLE", "BELLEVUE", "WA"],
    home_zips: ["98101", "98102", "98109", "98004"],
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

function resolveActiveDatasetPath(cfg: WorkspaceConfig): { datasetPath: string; isDemo: boolean } {
  if (!cfg.use_demo_data) {
    if (cfg.analyses_dir) {
      const processed = path.join(cfg.analyses_dir, "audit_dataset.json");
      if (fs.existsSync(processed)) return { datasetPath: processed, isDemo: false };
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

function buildLiveModel() {
  const cfg = loadWorkspaceConfig();
  const raw = loadRawDataset(cfg);
  const ov = loadOverrides(raw);

  const rules = ov.merchant_rules;
  const homeExclusions = [
    ...DEFAULT_ONLINE_EXCLUSIONS,
    ...cfg.home_city_keywords.map((k) => k.toUpperCase()).filter(Boolean),
  ];
  const homeZips = new Set(cfg.home_zips.map((z) => z.trim()).filter(Boolean));
  const tripMap = new Map(ov.trips.map((tr) => [tr.id, tr]));

  const effectiveTxns: EffectiveTxn[] = (raw.transactions as RawTxn[]).map((t) => {
    const unmasked = t.unmasked_merchant || unmaskVendor(t.merchant).clean;
    let canonical = unmasked;
    let tier = t.tier;
    let category = normalizeCategoryName(t.category);
    let classification_source: ClassificationSource = t.classification_source || "deterministic";
    let confidence: "high" | "medium" | "low" = t.confidence || "high";
    let mapped_by_rule: string | undefined;
    let overridden = false;
    const tags = new Set<string>(t.tags ?? []);
    if (category.startsWith("Dining")) tags.add("dining");

    // If an incoming dataset transaction is marked uncategorized, re-check deterministic classifier first
    if (category === "Uncategorized — Needs LLM Review" || !category) {
      const det = classifyDeterministic({
        raw_merchant: t.merchant,
        amex_category: t.amex_category,
        flow: t.flow,
        foreign_spend: t.foreign_spend,
        uber_zip: t.uber_zip,
        passenger: t.passenger,
      });
      tier = det.tier;
      category = det.category;
      classification_source = det.classification_source;
      confidence = det.confidence;
      for (const tg of det.tags) tags.add(tg);
    }

    // Apply user's persistent Merchant Rules (supports BOTH Substring & Regex!)
    for (const r of rules) {
      if (matchesMerchantRule(r, t.merchant, unmasked)) {
        canonical = r.canonical_name || canonical;
        if (r.tier) tier = r.tier;
        if (r.category) {
          category = normalizeCategoryName(r.category);
          if (category.startsWith("Dining")) tags.add("dining");
          classification_source = "rule";
          confidence = "high";
          tags.delete("needs-llm-review");
        }
        mapped_by_rule = r.id;
        break;
      }
    }

    // Apply per-transaction manual or LLM overrides
    const txOv = ov.tx_overrides[t.id];
    if (txOv) {
      if (txOv.canonical_merchant) canonical = txOv.canonical_merchant;
      if (txOv.tier) tier = txOv.tier;
      if (txOv.category) {
        category = normalizeCategoryName(txOv.category);
        if (category.startsWith("Dining")) tags.add("dining");
        classification_source = txOv.source || "manual";
        confidence = "high";
        tags.delete("needs-llm-review");
      }
      overridden = true;
    }

    const base_tier = tier;
    const base_category = category;

    // Travel Intelligence: Passenger + Location + Pre-Trip Booking + Smart Uber ZIP + Date-Window
    let trip_id: string | undefined;
    let trip_name: string | undefined;
    let trip_match_reason: string | undefined;
    let reclassified_to_travel = false;

    const manualTrip = ov.tx_trip_overrides[t.id];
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
      const isDirectTravel = base_category.startsWith("Travel");
      const isCoreLiving = base_tier.startsWith("1.");
      const isUberRide =
        (hay.includes("UBER") && !hay.includes("EATS") && !hay.includes("UBER ONE")) ||
        /\b(LYFT|OLA\s*CAB|OLACABS|GRAB|BOLT)\b/i.test(hay);
      const isTravelUber =
        isUberRide &&
        (Boolean(t.foreign_spend) ||
          hay.includes("UBERBV") ||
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
            if (isDirectTravel || hay.includes("OEBB") || hay.includes("BOOKING.COM") || hay.includes("METROPOLITAN WASHING")) {
              trip_id = tr.id;
              trip_name = tr.name;
              trip_match_reason = "booking";
              break;
            }
          }
        }
      }

      // Priority 3: Smart Travel Rideshare (non-home ZIP / Airport / Foreign)
      if (!trip_id && isTravelUber) {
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

      // Priority 4: Date-window fallback for away-from-home in-person spend
      if (!trip_id && isCoreLiving && t.source !== "HSBC" && t.source !== "BANK" && !isExcludedHomeOrOnline && !isUberRide) {
        for (const tr of ov.trips) {
          if (tr.match_date_window === false) continue;
          if (t.date >= tr.start_date && t.date <= tr.end_date) {
            if (
              !base_category.startsWith("Subscriptions") &&
              !base_category.startsWith("Childcare") &&
              !base_category.startsWith("Utilities") &&
              !base_category.startsWith("Housing") &&
              !base_category.startsWith("Insurance")
            ) {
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

    if (ov.travel_rollup_mode && trip_id && base_tier.startsWith("1.") && !base_category.startsWith("Travel") && !overridden) {
      category = "Travel — In-Trip Dining, Groceries & Local";
      reclassified_to_travel = true;
    }

    return {
      ...t,
      raw_merchant: t.merchant,
      unmasked_merchant: unmasked,
      canonical_merchant: canonical,
      base_tier,
      base_category,
      tags: [...tags].sort(),
      classification_source,
      confidence,
      tier,
      category,
      mapped_by_rule,
      overridden,
      trip_id,
      trip_name,
      trip_match_reason,
      reclassified_to_travel,
    };
  });

  // Dynamic Tier & Category rollups
  const tierMap = new Map<string, Map<string, { hsbc: number; amex: number; apple: number; hsbc_cc: number; total: number; count: number }>>();
  for (const t of effectiveTxns) {
    if (t.flow === "inflow") continue;
    if (!tierMap.has(t.tier)) tierMap.set(t.tier, new Map());
    const cm = tierMap.get(t.tier)!;
    const cur = cm.get(t.category) || { hsbc: 0, amex: 0, apple: 0, hsbc_cc: 0, total: 0, count: 0 };
    if (t.source === "HSBC" || t.source === "BANK") cur.hsbc += t.amount;
    else if (t.source === "AMEX") cur.amex += t.amount;
    else if (t.source === "APPLE") cur.apple += t.amount;
    else cur.hsbc_cc += t.amount;
    cur.total += t.amount;
    cur.count += 1;
    cm.set(t.category, cur);
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const tiers = [...tierMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([tierName, cm]) => {
      const categories = [...cm.entries()]
        .map(([name, v]) => ({
          name,
          hsbc: r2(v.hsbc),
          amex: r2(v.amex),
          apple: r2(v.apple),
          hsbc_cc: r2(v.hsbc_cc),
          total: r2(v.total),
          count: v.count,
        }))
        .sort((a, b) => b.total - a.total);
      const total = r2(categories.reduce((acc, c) => acc + c.total, 0));
      return { tier: tierName, total, categories };
    });

  // KPIs
  const kpis = { ...(raw.kpis || {}) };
  const coreTier = tiers.find((t) => t.tier.startsWith("1."));
  const buildTier = tiers.find((t) => t.tier.startsWith("2."));
  const bizTier = tiers.find((t) => t.tier.startsWith("3."));
  const taxTier = tiers.find((t) => t.tier.startsWith("4."));
  const unitemTier = tiers.find((t) => t.tier.startsWith("5."));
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

  // Travel Intelligence summary
  let inTripDiningTotal = 0, inTripGroceriesTotal = 0, inTripUberTotal = 0, inTripOtherLocalTotal = 0, inTripReclassifiedCount = 0;
  let directTravelTotal = 0, unassignedTravelCount = 0, unassignedTravelTotal = 0;
  for (const t of spendTxns) {
    if (t.base_category.startsWith("Travel")) {
      directTravelTotal += t.amount;
      if (!t.trip_id) { unassignedTravelCount += 1; unassignedTravelTotal += t.amount; }
    } else if (t.trip_id && t.base_tier.startsWith("1.")) {
      inTripReclassifiedCount += 1;
      if (isDiningCategory(t.base_category)) inTripDiningTotal += t.amount;
      else if (t.base_category.includes("Groceries")) inTripGroceriesTotal += t.amount;
      else if (t.base_category.includes("Uber") || t.base_category.includes("Rideshare")) inTripUberTotal += t.amount;
      else inTripOtherLocalTotal += t.amount;
    }
  }
  const inTripTotal = r2(inTripDiningTotal + inTripGroceriesTotal + inTripUberTotal + inTripOtherLocalTotal);
  const tripsSummary = ov.trips
    .map((tr) => {
      const matched = spendTxns.filter((t) => t.trip_id === tr.id);
      let airfare = 0, lodging = 0, rental_rail_ins = 0, uber_transit = 0, dining = 0, groceries = 0, local_other = 0;
      for (const t of matched) {
        if (t.base_category === "Travel — Airfare & Airlines") airfare += t.amount;
        else if (t.base_category === "Travel — Hotels, Resorts & Lodging") lodging += t.amount;
        else if (t.base_category.startsWith("Travel")) rental_rail_ins += t.amount;
        else if (t.base_category.includes("Uber") || t.base_category.includes("Rideshare")) uber_transit += t.amount;
        else if (isDiningCategory(t.base_category)) dining += t.amount;
        else if (t.base_category.includes("Groceries")) groceries += t.amount;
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
  kpis.dining_total = r2(spendTxns.filter((t) => isDiningCategory(t.category)).reduce((a, t) => a + t.amount, 0));

  // Subscriptions
  const baseSubs = ((raw.subscriptions || []) as any[]).map((s, idx) => {
    const id = `SUB-${String(idx + 1).padStart(2, "0")}`;
    const gen = GENERIC_CANCEL_META.find((m) => m.pattern.test(s.name));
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

  // Merge Markdown reports directly from configured analyses_dir (+ analyses_dir/reports) with saved in-app reports
  const fileReports = !cfg.use_demo_data && cfg.analyses_dir ? loadReportsFromAnalysesDir(cfg.analyses_dir) : [];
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
  const effectiveReportPath = existingMetaReport || fileReports[0]?.file_path || "";

  return {
    meta: {
      ...(raw.meta || {}),
      report_path: effectiveReportPath,
      analyses_dir: cfg.analyses_dir || "",
      file_reports_count: fileReports.length,
      overrides_count: Object.keys(ov.tx_overrides).length,
      rules_count: rules.length,
      github_repo_url: GITHUB_REPO_URL,
      github_issues_url: GITHUB_ISSUES_URL,
    },
    workspace: cfg,
    classification_stats: clsStats,
    unmapped_merchants: unmappedMerchants,
    kpis,
    tiers,
    monthly: raw.monthly || [],
    subscriptions,
    alerts: raw.alerts || [],
    done_alerts: ov.done_alerts,
    levers: raw.levers || [],
    amex_perks: raw.amex_perks || [],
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
  }
) {
  let rows = txns;
  if (opts.search && opts.search.trim()) {
    const q = opts.search.trim().toLowerCase();
    rows = rows.filter(
      (t) =>
        t.canonical_merchant.toLowerCase().includes(q) ||
        t.raw_merchant.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.base_category.toLowerCase().includes(q) ||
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
    rows = rows.filter((t) => t.classification_source === opts.classification_status);
  }
  if (opts.trip && opts.trip !== "ALL") {
    if (opts.trip === "ANY_TRIP") rows = rows.filter((t) => Boolean(t.trip_id));
    else if (opts.trip === "IN_TRIP_RECLASSIFIED") rows = rows.filter((t) => Boolean(t.trip_id) && !t.base_category.startsWith("Travel"));
    else if (opts.trip === "UNASSIGNED_TRAVEL") rows = rows.filter((t) => !t.trip_id && t.base_category.startsWith("Travel"));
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

  const byMerchant = new Map<string, { merchant: string; count: number; total: number }>();
  for (const t of sorted) {
    const key = t.canonical_merchant;
    const cur = byMerchant.get(key) || { merchant: key, count: 0, total: 0 };
    cur.count += 1;
    cur.total = r2(cur.total + t.amount);
    byMerchant.set(key, cur);
  }
  const topMerchants = [...byMerchant.values()]
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .slice(0, 10);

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
    top_merchants: topMerchants,
    transactions: page,
  };
}

function makeDashboardPayload(args: { tab?: string; search?: string; category?: string; month?: string; trip?: string } = {}) {
  const m = buildLiveModel();
  const initialTxns = filterTransactions(m.transactions, {
    search: args.search,
    category: args.category,
    month: args.month,
    trip: args.trip,
    flow: "spend",
    limit: 80,
  });
  const categories = [...new Set(m.transactions.map((t) => t.category))].sort();
  const tiersList = [...new Set(m.transactions.map((t) => t.tier))].sort();
  const tagsList = [...new Set(m.transactions.flatMap((t) => t.tags))].sort();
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
    classification_stats: m.classification_stats,
    unmapped_merchants: m.unmapped_merchants,
    kpis: m.kpis,
    tiers: m.tiers,
    monthly: m.monthly,
    subscriptions: m.subscriptions,
    alerts: m.alerts,
    done_alerts: m.done_alerts,
    levers: m.levers,
    amex_perks: m.amex_perks,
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
  version: "2.2.0",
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
    const modeNote = structured.meta.is_demo ? " [DEMO MODE — configure folders in Setup]" : "";
    const text = [
      `Opened Household Finance Workbench (tab: ${structured.initialView.tab})${modeNote}.`,
      `- External Inflows: $${k.external_inflows.toLocaleString("en-US", { minimumFractionDigits: 2 })} | Total Net Outflows: $${k.total_economic_outflow.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
      `- Categorization: ${cs.rule_count} rules, ${cs.deterministic_count} deterministic, ${cs.manual_llm_count} manual/LLM, ${cs.unmapped_count} unmapped ($${cs.unmapped_total.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`,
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
      classification_status: z.enum(["ALL", "rule", "deterministic", "llm", "manual", "unmapped"]).optional(),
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
    const res = filterTransactions(m.transactions, args);
    const summaryLine =
      res.inflow_count > 0 && res.outflow_count > 0
        ? `Matched ${res.total_count} transactions (Spend: $${res.outflow_total.toLocaleString("en-US", { minimumFractionDigits: 2 })} across ${res.outflow_count} txns | Inflows: $${res.inflow_total.toLocaleString("en-US", { minimumFractionDigits: 2 })} across ${res.inflow_count} txns | Net Cash Flow: $${res.net_cashflow.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`
        : `Matched ${res.total_count} transactions totaling $${res.total_amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}.`;
    const lines = [
      summaryLine,
      `Top merchants: ${res.top_merchants.slice(0, 5).map((x) => `${x.merchant} (${x.count}x, $${x.total.toFixed(2)})`).join("; ")}`,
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
      "Fetch live structured data for overview, tiers, monthly, trips, subscriptions, alerts, amex_perks, amazon, optimization, merchants, reports, setup, or unmapped (Stage 2 LLM classification queue).",
    inputSchema: {
      section: z.enum([
        "overview", "tiers", "monthly", "trips", "subscriptions", "alerts",
        "amex_perks", "amazon", "optimization", "merchants", "reports", "setup", "unmapped",
      ]),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async ({ section }) => {
    const m = buildLiveModel();
    const map: Record<string, Record<string, unknown>> = {
      overview: { meta: m.meta, kpis: m.kpis, classification_stats: m.classification_stats },
      tiers: { tiers: m.tiers },
      monthly: { monthly: m.monthly },
      trips: { travel_intel: m.travel_intel },
      subscriptions: { subscriptions: m.subscriptions },
      alerts: { alerts: m.alerts, done_alerts: m.done_alerts },
      amex_perks: { amex_perks: m.amex_perks },
      amazon: { amazon: m.amazon },
      optimization: { levers: m.levers },
      merchants: { merchant_rules: m.merchant_rules, top_merchants: m.top_merchants },
      reports: { llm_reports: m.llm_reports },
      setup: { workspace: m.workspace, classification_stats: m.classification_stats, meta: m.meta },
      unmapped: { classification_stats: m.classification_stats, unmapped_merchants: m.unmapped_merchants },
    };
    const payload = map[section];
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: payload };
  }
);

// Tool 4: Purchase Categorization
server.registerTool(
  "recategorize_transaction",
  {
    title: "Recategorize Purchase",
    description:
      "Persistently recategorize a transaction (and optionally create a substring/regex merchant mapping rule or override its Trip tag). Automatically recomputes all dashboard totals.",
    inputSchema: {
      tx_id: z.string().describe("Transaction ID (e.g. T0042)"),
      category: z.string().describe("New category name"),
      tier: z.string().optional(),
      canonical_merchant: z.string().optional(),
      apply_to_merchant: z.boolean().optional(),
      match_mode: z.enum(["substring", "regex"]).optional(),
      trip_id: z.string().optional().describe("'AUTO', 'NONE', or a Trip ID"),
      source: z.enum(["manual", "llm"]).optional(),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const m = buildLiveModel();
    const target = m.transactions.find((t) => t.id === args.tx_id);
    if (!target) return { content: [{ type: "text", text: `Transaction ${args.tx_id} not found.` }], isError: true };

    let chosenTier = args.tier || target.base_tier;
    if (!args.tier) {
      const existing = m.transactions.find((t) => t.base_category === args.category);
      if (existing) chosenTier = existing.base_tier;
    }

    const cfg = loadWorkspaceConfig();
    const raw = loadRawDataset(cfg);
    const ov = loadOverrides(raw);

    if (args.trip_id !== undefined) {
      if (args.trip_id === "AUTO" || args.trip_id === "") delete ov.tx_trip_overrides[args.tx_id];
      else ov.tx_trip_overrides[args.tx_id] = args.trip_id;
    }
    if (args.apply_to_merchant) {
      const pat = target.raw_merchant.trim();
      const idx = ov.merchant_rules.findIndex((r) => r.pattern.toUpperCase() === pat.toUpperCase());
      const rule: MerchantRule = {
        id: idx >= 0 ? ov.merchant_rules[idx].id : `R${String(Date.now()).slice(-5)}`,
        pattern: pat,
        match_mode: args.match_mode || "substring",
        canonical_name: args.canonical_merchant || target.canonical_merchant,
        tier: chosenTier,
        category: args.category,
        notes: "Created from inline recategorization",
        updated_at: new Date().toISOString().slice(0, 10),
      };
      if (idx >= 0) ov.merchant_rules[idx] = rule;
      else ov.merchant_rules.unshift(rule);
    } else if (args.category !== target.category || (args.canonical_merchant && args.canonical_merchant !== target.canonical_merchant) || (args.tier && args.tier !== target.base_tier)) {
      ov.tx_overrides[args.tx_id] = {
        ...ov.tx_overrides[args.tx_id],
        tier: chosenTier,
        category: args.category,
        canonical_merchant: args.canonical_merchant || ov.tx_overrides[args.tx_id]?.canonical_merchant,
        source: args.source || "manual",
      };
    }
    saveOverrides(ov);
    const updated = makeDashboardPayload();
    return {
      content: [{ type: "text", text: `Updated ${args.apply_to_merchant ? `all "${target.raw_merchant}" purchases` : args.tx_id} → [${chosenTier}] ${args.category}.` }],
      structuredContent: { ok: true, dashboard: updated },
    };
  }
);

// Tool 5: Merchant Mapping Rules (Supports Substring + Regex + Batch Save for LLM!)
const ruleItemSchema = z.object({
  id: z.string().optional(),
  pattern: z.string().min(2).describe("Substring or regular expression (e.g. 'ACH PAYMENT TO EASTMAN CREDIT U-[A-Z0-9]+')"),
  match_mode: z.enum(["substring", "regex"]).optional().describe("'substring' (default) or 'regex' (also auto-detected if wrapped in /.../)"),
  canonical_name: z.string().min(1).describe("Clean canonical merchant name (e.g. 'Eastman Credit Union')"),
  tier: z.string().optional(),
  category: z.string().optional(),
  is_subscription: z.boolean().optional(),
  notes: z.string().optional(),
});

server.registerTool(
  "manage_merchant_mapping",
  {
    title: "Manage Merchant Mapping Rules (Substring & Regex)",
    description:
      "Create/update (action='save'), batch-create from LLM classification (action='batch_save'), or delete (action='delete') persistent merchant mapping rules supporting BOTH substring and regular-expression matching (e.g. 'ACH PAYMENT TO EASTMAN CREDIT U-.*' → 'Eastman Credit Union' | Mortgage).",
    inputSchema: {
      action: z.enum(["save", "batch_save", "delete"]).default("save"),
      id: z.string().optional(),
      pattern: z.string().optional(),
      match_mode: z.enum(["substring", "regex"]).optional(),
      canonical_name: z.string().optional(),
      tier: z.string().optional(),
      category: z.string().optional(),
      is_subscription: z.boolean().optional(),
      notes: z.string().optional(),
      rules: z.array(ruleItemSchema).optional().describe("Array of rules for action='batch_save'"),
    },
    _meta: { ui: { visibility: ["model", "app"] } },
  },
  async (args) => {
    const cfg = loadWorkspaceConfig();
    const raw = loadRawDataset(cfg);
    const ov = loadOverrides(raw);

    if (args.action === "delete") {
      if (!args.id) return { content: [{ type: "text", text: "Missing rule id for delete." }], isError: true };
      const before = ov.merchant_rules.length;
      ov.merchant_rules = ov.merchant_rules.filter((r) => r.id !== args.id);
      saveOverrides(ov);
      const updated = makeDashboardPayload();
      return {
        content: [{ type: "text", text: before === ov.merchant_rules.length ? `Rule ${args.id} not found.` : `Deleted merchant rule ${args.id}.` }],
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
              is_subscription: args.is_subscription,
              notes: args.notes,
            },
          ];

    if (items.length === 0) return { content: [{ type: "text", text: "No rules provided." }], isError: true };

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

      let idx = it.id ? ov.merchant_rules.findIndex((r) => r.id === it.id) : -1;
      if (idx < 0) idx = ov.merchant_rules.findIndex((r) => r.pattern.toUpperCase() === pattern.toUpperCase());

      const rule: MerchantRule = {
        id: idx >= 0 ? ov.merchant_rules[idx].id : `R${String(Date.now() + i).slice(-5)}`,
        pattern,
        match_mode: mode,
        canonical_name: canonicalName,
        tier: it.tier?.trim() || (it.category ? "1. Core Household Living" : ""),
        category: it.category?.trim() || "",
        is_subscription: Boolean(it.is_subscription),
        notes: it.notes?.trim() || "",
        updated_at: now,
      };
      if (idx >= 0) ov.merchant_rules[idx] = rule;
      else ov.merchant_rules.unshift(rule);
      savedIds.push(rule.id);
    }

    saveOverrides(ov);
    const updated = makeDashboardPayload();
    const firstRule = updated.merchant_rules.find((r) => r.id === savedIds[0]);
    const summary =
      items.length === 1
        ? `Saved ${firstRule?.match_mode || "substring"} mapping "${firstRule?.pattern}" → "${firstRule?.canonical_name}" (${firstRule?.match_count ?? 0} txns matched, $${(firstRule?.match_total ?? 0).toFixed(2)}).`
        : `Saved ${items.length} merchant mapping rules. Remaining unmapped transactions: ${updated.classification_stats.unmapped_count}.`;
    return {
      content: [{ type: "text", text: summary }],
      structuredContent: { ok: true, rule: firstRule, saved_count: items.length, dashboard: updated },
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

// Tool 8: Workspace Setup, Statement Reprocessing & Saving LLM Reports
server.registerTool(
  "manage_workspace",
  {
    title: "Configure Workspace, Reprocess Statements & Save LLM Reports",
    description:
      "Configure local folders & integrations (action='configure': statements_dir, analyses_dir, home_city_keywords, home_zips, enable_gmail, enable_gdrive_backup, gdrive_backup_folder, use_demo_data), re-ingest and deterministically classify all CSV statements in statements_dir (action='reprocess'), or save an LLM-generated Markdown financial report into the app & analyses_dir (action='save_report').",
    inputSchema: {
      action: z.enum(["configure", "reprocess", "save_report"]).default("configure"),
      // configure fields
      statements_dir: z.string().optional().describe("Absolute path to folder containing bank & credit card CSV statements"),
      analyses_dir: z.string().optional().describe("Absolute path to folder where processed datasets & audit reports are stored"),
      custom_dataset_path: z.string().optional().describe("Optional path to an existing audit_dataset.json"),
      home_city_keywords: z.array(z.string()).optional().describe("Home city/state keywords excluded from Travel Intelligence date-window matching"),
      home_zips: z.array(z.string()).optional().describe("Home ZIP codes excluded from Travel Uber matching"),
      enable_gmail: z.boolean().optional().describe("Allow Gemini to use existing Gmail plugin for receipts & cancellation drafts"),
      enable_gdrive_backup: z.boolean().optional().describe("Allow backing up analyses & overrides to Google Drive via gdrive plugin"),
      gdrive_backup_folder: z.string().optional().describe("Target Google Drive folder name for backups"),
      use_demo_data: z.boolean().optional().describe("Switch between synthetic demo dataset and your local statements/analyses folders"),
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

      // Save Markdown file inside analyses_dir/reports if configured so the Analyses directory is the source of truth
      let savedFile = "";
      let relName = "";
      if (cfg.analyses_dir) {
        try {
          const rptDir = path.join(cfg.analyses_dir, "reports");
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
      if (args.custom_dataset_path !== undefined) cfg.custom_dataset_path = args.custom_dataset_path.trim() || undefined;
      if (args.home_city_keywords !== undefined) cfg.home_city_keywords = args.home_city_keywords;
      if (args.home_zips !== undefined) cfg.home_zips = args.home_zips;
      if (args.enable_gmail !== undefined) cfg.enable_gmail = args.enable_gmail;
      if (args.enable_gdrive_backup !== undefined) cfg.enable_gdrive_backup = args.enable_gdrive_backup;
      if (args.gdrive_backup_folder !== undefined) cfg.gdrive_backup_folder = args.gdrive_backup_folder.trim() || "Household Finance Backups";
      if (args.use_demo_data !== undefined) cfg.use_demo_data = args.use_demo_data;
      saveWorkspaceConfig(cfg);
      const updated = makeDashboardPayload({ tab: "setup" });
      return {
        content: [
          {
            type: "text",
            text: `Saved workspace settings: statements_dir="${cfg.statements_dir || "(unset)"}", analyses_dir="${cfg.analyses_dir || "(unset)"}", gmail=${cfg.enable_gmail}, gdrive_backup=${cfg.enable_gdrive_backup}, demo=${cfg.use_demo_data}.`,
          },
        ],
        structuredContent: { ok: true, workspace: cfg, dashboard: updated },
      };
    }

    // action === "reprocess"
    const stmtDir = (args.statements_dir || cfg.statements_dir || "").trim();
    const analDir = (args.analyses_dir || cfg.analyses_dir || DATA_DIR).trim();
    if (!stmtDir) {
      return {
        content: [{ type: "text", text: "Statements Folder (statements_dir) is not set yet. Configure statements_dir and analyses_dir first in the Setup tab." }],
        isError: true,
      };
    }
    try {
      const result = ingestStatementsFolder(stmtDir, analDir, cfg.home_city_keywords);
      cfg.statements_dir = stmtDir;
      cfg.analyses_dir = analDir;
      cfg.use_demo_data = false;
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
              `Reprocessed ${result.files_processed.length} CSV file(s) from "${stmtDir}" → "${analDir}".`,
              `- Transactions: ${result.total_transactions} (${result.deterministic_count} deterministic, ${updated.classification_stats.rule_count} matched by rules, ${updated.classification_stats.unmapped_count} unmapped ready for Gemini LLM review).`,
              `- Auto-detected: ${result.subscriptions_detected} subscriptions, ${result.trips_detected} trips.`,
            ].join("\n"),
          },
        ],
        structuredContent: { ok: true, reprocess: { ...result, dataset: undefined }, dashboard: updated },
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
