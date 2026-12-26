import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { z } from "zod";

interface Txn {
  id: string;
  legacy_id?: string;
  date: string;
  ym: string;
  account: string;
  source: string;
  who: string;
  merchant: string;
  raw_merchant: string;
  canonical_merchant: string;
  unmasked_merchant?: string;
  amex_category?: string;
  passenger?: string;
  uber_zip?: string;
  foreign_spend?: string;
  city_state?: string;
  tags?: string[];
  classification_source?: string;
  confidence?: string;
  base_tier?: string;
  base_category?: string;
  original_category?: string;
  tier: string;
  category: string;
  subcategory: string;
  amount: number;
  flow: string;
  mapped_by_rule?: string;
  overridden?: boolean;
  notes?: string;
  override_updated_at?: string;
  trip_id?: string;
  trip_name?: string;
  trip_match_reason?: string;
  reclassified_to_travel?: boolean;
}

interface VendorStat {
  vendor: string;
  count: number;
  total: number;
  avg: number;
  min_amount: number;
  max_amount: number;
  first_date: string;
  last_date: string;
  primary_category: string;
  accounts: string[];
}

interface TxnQueryResult {
  total_count: number;
  total_amount: number;
  outflow_total?: number;
  outflow_count?: number;
  inflow_total?: number;
  inflow_count?: number;
  net_cashflow?: number;
  offset: number;
  limit: number;
  returned_count: number;
  vendor_count?: number;
  vendors?: VendorStat[];
  top_merchants: Array<{ merchant: string; count: number; total: number }>;
  transactions: Txn[];
}

interface TripSummary {
  id: string;
  name: string;
  destination: string;
  start_date: string;
  end_date: string;
  location_keywords: string[];
  booking_keywords: string[];
  notes?: string;
  tx_count: number;
  airfare: number;
  lodging: number;
  rental_rail_ins: number;
  direct_travel: number;
  uber_transit: number;
  in_trip_dining: number;
  in_trip_groceries: number;
  in_trip_local: number;
  in_trip_non_travel: number;
  total_spend: number;
}

interface TravelIntel {
  rollup_mode: boolean;
  trips_count: number;
  direct_travel_total: number;
  in_trip_dining_total: number;
  in_trip_groceries_total: number;
  in_trip_uber_total: number;
  in_trip_local_total: number;
  in_trip_total: number;
  in_trip_tx_count: number;
  combined_travel_total: number;
  unassigned_travel_count: number;
  unassigned_travel_total: number;
  trips: TripSummary[];
}

interface SubItem {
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

interface CategorySublevel {
  id: string;
  name: string;
  full_name: string;
  tags: string[];
  aliases?: string[];
}

interface CategoryGroup {
  id: string;
  name: string;
  tier: string;
  icon: string;
  color: string;
  tags: string[];
  sublevels: CategorySublevel[];
}

interface MerchantRule {
  id: string;
  pattern: string;
  match_mode?: "substring" | "regex";
  canonical_name: string;
  tier: string;
  category: string;
  tags?: string[];
  is_subscription?: boolean;
  notes?: string;
  updated_at: string;
  match_count: number;
  match_total: number;
}

interface RawMerchantStat {
  raw_merchant: string;
  canonical_merchant: string;
  tier: string;
  category: string;
  count: number;
  total: number;
  mapped_by_rule?: string;
  classification_source?: string;
  sources: string[];
}

interface UnmappedMerchant {
  raw_merchant: string;
  unmasked_merchant: string;
  count: number;
  total: number;
  sample_dates: string[];
  accounts: string[];
  tx_ids: string[];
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

interface DiscoveredReportDir {
  name: string;
  label: string;
  dir: string;
  has_dataset: boolean;
  report_files_count: number;
  updated_at: string;
  is_root?: boolean;
}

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

interface ClassificationStats {
  total_spend_txns: number;
  rule_count: number;
  deterministic_count: number;
  manual_llm_count: number;
  unmapped_count: number;
  unmapped_total: number;
}

interface EcommerceBreakdown {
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

interface CurrencyPreset {
  code: string;
  label: string;
  symbol: string;
  defaultLocale: string;
  explicitSymbolPrefix?: boolean;
  zeroDecimals?: boolean;
  compactUnitStyle?: "western" | "indian";
}

interface DashboardPayload {
  initialView?: { tab?: string; search?: string; category?: string; month?: string; trip?: string };
  meta: {
    household: string;
    period: string;
    verified_checks: string;
    itemized_coverage_pct: number;
    report_path?: string;
    analyses_dir?: string;
    config_dir?: string;
    currency?: string;
    locale?: string;
    currency_symbol?: string;
    supported_currencies?: CurrencyPreset[];
    tiers_config?: Array<{ id: string; name: string; role?: string }>;
    pending_statement_docs?: Array<{ file_path: string; file_name: string; ext: string; reason: string; size_bytes: number }>;
    active_report_name?: string;
    effective_statements_dir?: string;
    effective_statements_year?: string;
    available_reports?: DiscoveredReportDir[];
    available_statement_years?: string[];
    file_reports_count?: number;
    overrides_count?: number;
    rules_count?: number;
    categories_count?: number;
    is_demo?: boolean;
    github_repo_url?: string;
    github_issues_url?: string;
  };
  workspace: WorkspaceConfig;
  categories_config?: CategoryGroup[];
  classification_stats: ClassificationStats;
  unmapped_merchants: UnmappedMerchant[];
  kpis: Record<string, number>;
  tiers: Array<{
    tier: string;
    total: number;
    categories: Array<{
      name: string;
      hsbc: number;
      amex: number;
      apple: number;
      hsbc_cc: number;
      by_source?: Record<string, number>;
      total: number;
      count?: number;
    }>;
  }>;
  monthly: Array<{ ym: string; label: string; payroll: number; equity: number; other_in: number; net_sav: number; fixed_bank: number; amex: number; apple: number; hsbc_cc: number }>;
  subscriptions: SubItem[];
  alerts: Array<{ id: string; severity: string; deadline: string; title: string; amount: number; detail: string }>;
  done_alerts?: Record<string, boolean>;
  levers: Array<{ id: string; group: string; name: string; min: number; max: number; default_on: boolean }>;
  card_perks?: Array<{ perk: string; allowance: number; claimed: number; status: string; note: string }>;
  amex_perks: Array<{ perk: string; allowance: number; claimed: number; status: string; note: string }>;
  ecommerce_breakdowns?: EcommerceBreakdown[];
  amazon: { total_orders: number; retail_orders: number; digital_orders: number; gross_amex: number; direct_refunds: number; net_amex_before_pts: number; points_credits: number; open_returns_risk: number; buckets: Array<{ name: string; amount: number; note: string }> } | null;
  merchant_rules: MerchantRule[];
  top_merchants: RawMerchantStat[];
  llm_reports: LlmReport[];
  travel_intel?: TravelIntel;
  facets: { categories: string[]; tiers: string[]; tags?: string[]; sources?: string[]; members?: string[]; total_transactions: number };
  initialTransactions: TxnQueryResult;
}

const state = {
  data: null as DashboardPayload | null,
  tab: "overview",
  chartMode: "cashflow" as "cashflow" | "cards",
  subFilter: "ALL",
  subSearch: "",
  showAddSub: false,
  cancelModalSub: null as SubItem | null,
  recatModalTxn: null as Txn | null,
  merchantSearch: "",
  merchantListMode: "unmapped" as "unmapped" | "all",
  merchantSubTab: "rules" as "rules" | "categories",
  editingRule: null as Partial<MerchantRule> | null,
  editingCategory: null as Partial<CategoryGroup> | null,
  editingTrip: null as Partial<TripSummary> | null,
  showTripForm: false,
  selectedReportId: "" as string,
  reportSearch: "",
  reprocessing: false,
  txViewMode: "list" as "list" | "vendors",
  spendingViewMode: "categories" as "categories" | "vendors",
  selectedEcomId: "ALL" as string,
  tableSort: {
    trips: { col: "start_date", dir: "asc" as "asc" | "desc" },
    subs: { col: "run_rate_2027", dir: "desc" as "asc" | "desc" },
    rules: { col: "match_total", dir: "desc" as "asc" | "desc" },
    rawMerchants: { col: "total", dir: "desc" as "asc" | "desc" },
    vendors: { col: "total", dir: "desc" as "asc" | "desc" },
  },
  txFilters: {
    search: "",
    tier: "ALL",
    category: "ALL",
    source: "ALL",
    who: "ALL",
    month: "ALL",
    flow: "spend",
    trip: "ALL",
    tag: "ALL",
    classification_status: "ALL",
    sort: "date_desc",
    offset: 0,
    limit: 80,
  },
  txResult: null as TxnQueryResult | null,
  txLoading: false,
  leverState: {} as Record<string, boolean>,
  doneAlerts: {} as Record<string, boolean>,
  canMessage: false,
  canContext: false,
  canServerTools: false,
  canOpenLinks: false,
  attachedLabel: "",
};

const DEFAULT_CURRENCIES: CurrencyPreset[] = [
  { code: "USD", label: "USD — US Dollar ($)", symbol: "$", defaultLocale: "en-US", explicitSymbolPrefix: false, zeroDecimals: false, compactUnitStyle: "western" },
];

const fmtCache = new Map<string, Intl.NumberFormat>();
function getActiveCurrency(): {
  currency: string;
  locale: string;
  symbol: string;
  explicitSymbolPrefix: boolean;
  zeroDecimals: boolean;
  compactUnitStyle: "western" | "indian";
} {
  const currency = (state.data?.meta.currency || state.data?.workspace?.currency || "USD").toUpperCase();
  const preset = (state.data?.meta.supported_currencies || DEFAULT_CURRENCIES).find((c) => c.code === currency);
  const locale = state.data?.meta.locale || state.data?.workspace?.locale || preset?.defaultLocale || "en-US";
  const symbol = state.data?.meta.currency_symbol || preset?.symbol || currency;
  return {
    currency,
    locale,
    symbol,
    explicitSymbolPrefix: Boolean(preset?.explicitSymbolPrefix),
    zeroDecimals: Boolean(preset?.zeroDecimals),
    compactUnitStyle: preset?.compactUnitStyle || "western",
  };
}

const fmt = (n: number, dec = 0) => {
  const { currency, locale, symbol, explicitSymbolPrefix, zeroDecimals } = getActiveCurrency();
  const val = Number.isFinite(n) ? n : 0;
  const maxFrac = zeroDecimals ? 0 : dec;
  if (explicitSymbolPrefix) {
    const nKey = `num|${locale}|${maxFrac}`;
    let numFmt = fmtCache.get(nKey);
    if (!numFmt) {
      numFmt = new Intl.NumberFormat(locale, { minimumFractionDigits: maxFrac, maximumFractionDigits: maxFrac });
      fmtCache.set(nKey, numFmt);
    }
    return `${val < 0 ? "-" : ""}${symbol}${numFmt.format(Math.abs(val))}`;
  }
  const key = `${locale}|${currency}|${maxFrac}`;
  let nf = fmtCache.get(key);
  if (!nf) {
    try {
      nf = new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        currencyDisplay: "narrowSymbol",
        minimumFractionDigits: maxFrac,
        maximumFractionDigits: maxFrac,
      });
      fmtCache.set(key, nf);
    } catch {
      return `${val < 0 ? "-" : ""}${symbol}${Math.abs(val).toLocaleString("en-US", { minimumFractionDigits: maxFrac, maximumFractionDigits: maxFrac })}`;
    }
  }
  return nf.format(val);
};

function fmtAxisCompact(v: number): string {
  const { compactUnitStyle, symbol } = getActiveCurrency();
  const abs = Math.abs(v);
  if (compactUnitStyle === "indian") {
    if (abs >= 10000000) return `${symbol}${(v / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `${symbol}${(v / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${symbol}${Math.round(v / 1000)}k`;
    return `${symbol}${Math.round(v)}`;
  }
  if (abs >= 1000000) return `${symbol}${(v / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${symbol}${Math.round(v / 1000)}k`;
  return `${symbol}${Math.round(v)}`;
}

function getCoreTierName(d: DashboardPayload): string {
  return (
    d.meta.tiers_config?.find((t) => t.role === "core_living")?.name ||
    d.tiers[0]?.tier ||
    d.facets.tiers[0] ||
    "1. Core Household Living"
  );
}

function getAvailableTierNames(d: DashboardPayload): string[] {
  const fromCfg = (d.meta.tiers_config || []).filter((t) => t.role !== "inflow").map((t) => t.name);
  return [...new Set([...fromCfg, ...(d.facets.tiers || [])])];
}

function formatSourceSummary(bySource?: Record<string, number>, fallback?: { hsbc: number; amex: number; apple: number; hsbc_cc: number }): string {
  if (bySource && Object.keys(bySource).length > 0) {
    return Object.entries(bySource)
      .filter(([, v]) => Math.abs(v) >= 0.01)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, 5)
      .map(([k, v]) => `${esc(k)}: ${fmt(v)}`)
      .join(" • ");
  }
  if (!fallback) return "";
  const parts: string[] = [];
  if (Math.abs(fallback.hsbc) >= 0.01) parts.push(`Bank: ${fmt(fallback.hsbc)}`);
  if (Math.abs(fallback.amex) >= 0.01) parts.push(`AMEX: ${fmt(fallback.amex)}`);
  if (Math.abs(fallback.apple) >= 0.01) parts.push(`Apple: ${fmt(fallback.apple)}`);
  if (Math.abs(fallback.hsbc_cc) >= 0.01) parts.push(`Cards: ${fmt(fallback.hsbc_cc)}`);
  return parts.join(" • ") || `Total: ${fmt(0)}`;
}

const esc = (s: string) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function sortByCol<T>(rows: T[], col: string, dir: "asc" | "desc", getter: (row: T, col: string) => string | number): T[] {
  const factor = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = getter(a, col);
    const vb = getter(b, col);
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
    return String(va ?? "").localeCompare(String(vb ?? ""), undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
}

function thSort(table: string, col: string, label: string, activeCol: string, activeDir: "asc" | "desc", isNum = false): string {
  const isActive = activeCol === col;
  const arrow = isActive ? (activeDir === "asc" ? " ▲" : " ▼") : " ⇅";
  return `<th class="${isNum ? "num " : ""}th-sort${isActive ? " active" : ""}" data-sort-table="${esc(table)}" data-sort-col="${esc(col)}" title="Sort by ${esc(label)}">${esc(label)}<span class="sort-ind">${arrow}</span></th>`;
}

function thTxSort(col: string, label: string, isNum = false): string {
  const cur = state.txFilters.sort;
  const isAsc = cur === `${col}_asc`;
  const isDesc = cur === `${col}_desc`;
  const isActive = isAsc || isDesc;
  const arrow = isActive ? (isAsc ? " ▲" : " ▼") : " ⇅";
  return `<th class="${isNum ? "num " : ""}th-sort${isActive ? " active" : ""}" data-tx-sort-col="${esc(col)}" title="Sort by ${esc(label)}">${esc(label)}<span class="sort-ind">${arrow}</span></th>`;
}

function renderSimpleMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let inUl = false;
  let inOl = false;
  let inCode = false;
  let codeBuf: string[] = [];

  const closeLists = () => {
    if (inUl) { html += "</ul>"; inUl = false; }
    if (inOl) { html += "</ol>"; inOl = false; }
  };

  const inline = (s: string) => {
    const clean = s.replace(/&nbsp;/g, " ");
    let out = esc(clean);
    // Inline code first so emphasis inside backticks isn't mangled
    const codes: string[] = [];
    out = out.replace(/`([^`]+)`/g, (_m, c) => {
      codes.push(`<code class="mono">${c}</code>`);
      return `\u0000CODE${codes.length - 1}\u0000`;
    });
    // Safe external links
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, lbl, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer" data-open-url="${url}">${lbl}</a>`);
    out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codes[Number(idx)] || "");
    return out;
  };

  const parseTableRow = (row: string): string[] => {
    const trimmed = row.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map((c) => c.trim());
  };

  const isTableSeparator = (row: string): boolean => {
    const t = row.trim();
    return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(t);
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();

    if (line.startsWith("```")) {
      closeLists();
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        html += `<pre><code>${esc(codeBuf.join("\n"))}</code></pre>`;
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(raw);
      continue;
    }

    if (!line) {
      closeLists();
      continue;
    }

    // GFM Table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeLists();
      const headers = parseTableRow(line);
      const aligns = parseTableRow(lines[i + 1]).map((cell) => {
        if (cell.startsWith(":") && cell.endsWith(":")) return "center";
        if (cell.endsWith(":")) return "right";
        return "left";
      });
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        bodyRows.push(parseTableRow(lines[i]));
        i++;
      }
      i--; // step back for outer loop increment
      html += `<div class="table-wrap" style="margin:10px 0;"><table><thead><tr>${headers
        .map((h, idx) => `<th style="text-align:${aligns[idx] || "left"}">${inline(h)}</th>`)
        .join("")}</tr></thead><tbody>${bodyRows
        .map(
          (cols) =>
            `<tr>${headers
              .map((_h, idx) => `<td style="text-align:${aligns[idx] || "left"}">${inline(cols[idx] ?? "")}</td>`)
              .join("")}</tr>`
        )
        .join("")}</tbody></table></div>`;
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(line)) { closeLists(); html += "<hr />"; continue; }
    if (line.startsWith("#### ")) { closeLists(); html += `<h4>${inline(line.slice(5))}</h4>`; continue; }
    if (line.startsWith("### ")) { closeLists(); html += `<h3>${inline(line.slice(4))}</h3>`; continue; }
    if (line.startsWith("## ")) { closeLists(); html += `<h2>${inline(line.slice(3))}</h2>`; continue; }
    if (line.startsWith("# ")) { closeLists(); html += `<h1>${inline(line.slice(2))}</h1>`; continue; }
    if (line.startsWith("> ")) { closeLists(); html += `<blockquote>${inline(line.slice(2))}</blockquote>`; continue; }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      if (inOl) { html += "</ol>"; inOl = false; }
      if (!inUl) { html += "<ul>"; inUl = true; }
      html += `<li>${inline(line.slice(2))}</li>`;
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) { html += "</ul>"; inUl = false; }
      if (!inOl) { html += "<ol>"; inOl = true; }
      html += `<li>${inline(line.replace(/^\d+\.\s+/, ""))}</li>`;
    } else {
      closeLists();
      html += `<p style="margin:6px 0;">${inline(line)}</p>`;
    }
  }
  if (inCode) html += `<pre><code>${esc(codeBuf.join("\n"))}</code></pre>`;
  closeLists();
  return html;
}

let toastTimer: number | null = null;
function showToast(msg: string) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), 3600);
}

const app = new App({ name: "Household Finance Workbench", version: "2.6.0" }, {});

async function askGemini(prompt: string) {
  if (!prompt.trim()) return;
  if (state.canMessage) {
    try {
      await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
      showToast("Sent to Gemini!");
      return;
    } catch (err) {
      console.error("sendMessage failed:", err);
    }
  }
  try {
    await navigator.clipboard.writeText(prompt);
    showToast("Copied Gemini prompt to clipboard!");
  } catch {
    showToast("Prompt ready — paste in Gemini chat");
  }
}

async function attachContextToGemini(label: string, description: string, text: string) {
  if (state.canContext) {
    try {
      await app.updateModelContext({
        content: [
          {
            type: "text",
            text,
            _meta: { "com.google.antigravity/ui": { label, description } },
          } as any,
        ],
      });
      state.attachedLabel = label;
      showToast(`Attached "${label}" to next Gemini prompt!`);
      renderTopContextBadge();
      return;
    } catch (err) {
      console.error("updateModelContext failed:", err);
    }
  }
  await askGemini(`Analyze this slice (${label}):\n${text}`);
}

async function openExternalLink(url: string) {
  if (!url) return;
  if (state.canOpenLinks) {
    try {
      await app.openLink({ url });
      return;
    } catch { /* fallback */ }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

async function openFileInPane(filePath: string) {
  if (!filePath) return;
  try {
    const res = await app.request(
      { method: "com.google.antigravity/toggle-aux-pane", params: { tabType: "fileView", uri: `file://${filePath}` } },
      z.object({ isError: z.boolean().optional() }).passthrough()
    );
    if (!res?.isError) { showToast("Opened Markdown Report"); return; }
  } catch { /* ignore */ }
  showToast("Report file: " + filePath);
}

async function openAuditReport() {
  const rp = state.data?.meta.report_path;
  if (!rp) return;
  await openFileInPane(rp);
}

async function callTool<T = any>(name: string, args: Record<string, unknown>): Promise<T | null> {
  if (!state.canServerTools) {
    showToast("Server tools require opening inside Antigravity plugin pane");
    return null;
  }
  try {
    const res = await app.callServerTool({ name, arguments: args });
    if (res?.isError) {
      const errText = (res.content as any[])?.find((c) => c?.type === "text")?.text || "Server error";
      console.error(`Tool ${name} returned error:`, errText);
      showToast(`Error: ${errText.slice(0, 140)}`);
      return null;
    }
    return (res?.structuredContent ?? null) as T | null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Tool ${name} failed:`, err);
    showToast(`Failed (${name}): ${msg.slice(0, 120)}`);
    return null;
  }
}

function applyServerDashboardUpdate(dash: DashboardPayload, keepTab = true) {
  hydrate(dash, keepTab);
  if (keepTab && (state.tab === "transactions" || (state.tab === "spending" && state.spendingViewMode === "vendors"))) {
    runTxnQuery();
  }
}

async function runTxnQuery() {
  if (!state.data || !state.canServerTools) return;
  state.txLoading = true;
  renderMain();
  const res = await callTool<TxnQueryResult>("query_transactions", {
    search: state.txFilters.search || undefined,
    tier: state.txFilters.tier !== "ALL" ? state.txFilters.tier : undefined,
    category: state.txFilters.category !== "ALL" ? state.txFilters.category : undefined,
    source: state.txFilters.source !== "ALL" ? state.txFilters.source : undefined,
    who: state.txFilters.who !== "ALL" ? state.txFilters.who : undefined,
    month: state.txFilters.month !== "ALL" ? state.txFilters.month : undefined,
    flow: state.txFilters.flow !== "ALL" ? state.txFilters.flow : undefined,
    trip: state.txFilters.trip !== "ALL" ? state.txFilters.trip : undefined,
    tag: state.txFilters.tag !== "ALL" ? state.txFilters.tag : undefined,
    classification_status: state.txFilters.classification_status !== "ALL" ? state.txFilters.classification_status : undefined,
    sort: state.txFilters.sort,
    limit: state.txFilters.limit,
    offset: state.txFilters.offset,
  });
  state.txLoading = false;
  if (res) state.txResult = res;
  renderMain();
}

function drillToCategory(cat: string) {
  state.tab = "transactions";
  state.txFilters = { ...state.txFilters, search: "", tier: "ALL", category: cat, flow: "spend", trip: "ALL", tag: "ALL", classification_status: "ALL", offset: 0, sort: "amount_desc" };
  renderAll();
  runTxnQuery();
}

function drillToMerchant(pattern: string) {
  state.tab = "transactions";
  state.txFilters = { ...state.txFilters, search: pattern, tier: "ALL", category: "ALL", flow: "spend", trip: "ALL", tag: "ALL", classification_status: "ALL", offset: 0, sort: "date_desc" };
  renderAll();
  runTxnQuery();
}

function drillToTrip(tripFilter: string) {
  state.tab = "transactions";
  state.txFilters = { ...state.txFilters, search: "", tier: "ALL", category: "ALL", flow: "spend", trip: tripFilter, tag: "ALL", classification_status: "ALL", offset: 0, sort: "date_desc" };
  renderAll();
  runTxnQuery();
}

function drillToUnmapped() {
  state.tab = "transactions";
  state.txFilters = { ...state.txFilters, search: "", tier: "ALL", category: "ALL", flow: "spend", trip: "ALL", tag: "ALL", classification_status: "unmapped", offset: 0, sort: "amount_desc" };
  renderAll();
  runTxnQuery();
}

function renderTopContextBadge() {
  const el = document.getElementById("ctx-pill");
  if (!el) return;
  el.innerHTML = state.attachedLabel ? `<span class="badge badge-info">Context: ${esc(state.attachedLabel)}</span>` : "";
}

function renderMonthlySVG(): string {
  const ms = state.data!.monthly;
  if (!ms.length) return `<div class="empty-state">No monthly series available yet.</div>`;
  const W = 740, H = 220, padL = 54, padR = 14, padT = 16, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const isCF = state.chartMode === "cashflow";
  const maxVal = Math.max(...ms.map((m) => (isCF ? Math.max(m.payroll + m.equity + m.other_in, m.fixed_bank + m.amex + m.apple + m.hsbc_cc) : m.amex + m.apple + m.hsbc_cc)), 1000);
  const step = maxVal > 50000 ? 20000 : maxVal > 15000 ? 5000 : 2000;
  const ceilMax = Math.ceil(maxVal / step) * step;
  const slotW = plotW / ms.length;

  let grid = "", bars = "";
  for (let i = 0; i <= 4; i++) {
    const v = (ceilMax / 4) * i;
    const y = padT + plotH - (v / ceilMax) * plotH;
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--bd-2)" stroke-dasharray="3,3" />`;
    grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--tx-3)" font-size="11">${esc(fmtAxisCompact(v))}</text>`;
  }
  ms.forEach((m, idx) => {
    const x0 = padL + idx * slotW + 6;
    const bw = Math.max(10, Math.min(34, (slotW - 14) / (isCF ? 2 : 1)));
    if (isCF) {
      const inc = m.payroll + m.equity + m.other_in;
      const out = m.fixed_bank + m.amex + m.apple + m.hsbc_cc;
      const hIn = (inc / ceilMax) * plotH;
      const hFix = (m.fixed_bank / ceilMax) * plotH;
      const hCard = ((m.amex + m.apple + m.hsbc_cc) / ceilMax) * plotH;
      bars += `<rect x="${x0}" y="${padT + plotH - hIn}" width="${bw - 2}" height="${hIn}" rx="3" fill="var(--chart-2)"><title>${m.label} Inflows: ${fmt(inc)}</title></rect>`;
      bars += `<rect x="${x0 + bw}" y="${padT + plotH - hFix}" width="${bw - 2}" height="${hFix}" rx="2" fill="var(--chart-1)"><title>${m.label} Bank Outflows: ${fmt(m.fixed_bank)}</title></rect>`;
      bars += `<rect x="${x0 + bw}" y="${padT + plotH - (out / ceilMax) * plotH}" width="${bw - 2}" height="${hCard}" rx="2" fill="var(--chart-3)"><title>${m.label} Cards: ${fmt(m.amex + m.apple + m.hsbc_cc)}</title></rect>`;
    } else {
      const hA = (Math.max(0, m.amex) / ceilMax) * plotH;
      const hP = (Math.max(0, m.apple) / ceilMax) * plotH;
      const hH = (Math.max(0, m.hsbc_cc) / ceilMax) * plotH;
      let y = padT + plotH;
      y -= hA; bars += `<rect x="${x0 + 4}" y="${y}" width="${bw - 8}" height="${hA}" rx="2" fill="var(--chart-1)"><title>${m.label} AMEX: ${fmt(m.amex)}</title></rect>`;
      y -= hP; bars += `<rect x="${x0 + 4}" y="${y}" width="${bw - 8}" height="${hP}" rx="2" fill="var(--chart-4)"><title>${m.label} Apple: ${fmt(m.apple)}</title></rect>`;
      y -= hH; bars += `<rect x="${x0 + 4}" y="${y}" width="${bw - 8}" height="${hH}" rx="2" fill="var(--chart-3)"><title>${m.label} Other Cards: ${fmt(m.hsbc_cc)}</title></rect>`;
    }
    bars += `<text x="${x0 + (isCF ? bw : bw / 2)}" y="${H - 8}" text-anchor="middle" fill="var(--tx-2)" font-size="11">${m.label}</text>`;
  });
  const legend = isCF
    ? `<div class="legend"><span class="legend-item"><span class="swatch" style="background:var(--chart-2)"></span>Inflows (Payroll + Equity)</span><span class="legend-item"><span class="swatch" style="background:var(--chart-1)"></span>Bank Outflows</span><span class="legend-item"><span class="swatch" style="background:var(--chart-3)"></span>Credit Cards</span></div>`
    : `<div class="legend"><span class="legend-item"><span class="swatch" style="background:var(--chart-1)"></span>AMEX</span><span class="legend-item"><span class="swatch" style="background:var(--chart-4)"></span>Apple Card</span><span class="legend-item"><span class="swatch" style="background:var(--chart-3)"></span>Other Credit Cards</span></div>`;
  return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}">${grid}${bars}</svg>${legend}`;
}

function renderOverview(): string {
  const d = state.data!;
  const k = d.kpis;
  const ti = d.travel_intel;
  const cs = d.classification_stats;
  const monthsCount = Math.max(1, d.monthly.length || 12);
  const maxTier = Math.max(...d.tiers.filter((t) => t.total > 0).map((t) => t.total), 1);
  const tierColors = ["#3b82f6", "#8b5cf6", "#06b6d4", "#f59e0b", "#64748b", "#10b981"];
  const cancelledSave = d.subscriptions.filter((s) => s.status === "cancelled" || s.status === "paused").reduce((a, s) => a + s.run_rate_2027, 0);
  const plannedSave = d.subscriptions.filter((s) => ["cut", "cancel_soon", "cancel_planned", "cancel_drafted"].includes(s.status)).reduce((a, s) => a + (s.savings || s.run_rate_2027), 0);
  const detPct = cs.total_spend_txns > 0 ? Math.round(((cs.rule_count + cs.deterministic_count + cs.manual_llm_count) / cs.total_spend_txns) * 100) : 100;

  // Data-driven Homepage Category Grid powered directly by Config/categories.json!
  const coreTierName = getCoreTierName(d);
  const coreCats = d.tiers.find((t) => t.tier === coreTierName)?.categories || [];
  const catByName = new Map(coreCats.map((c) => [c.name.toLowerCase(), c]));
  const cfgCoreGroups = (d.categories_config || []).filter((g) => g.tier === coreTierName);
  const matchedCoreCatNames = new Set<string>();

  const homeCats: Array<{
    icon: string;
    label: string;
    sub: string;
    total: number;
    count: number;
    color: string;
    action: string;
    subItems?: Array<{ label: string; total: number; cat: string }>;
  }> = [];

  for (const g of cfgCoreGroups) {
    const subRows: Array<{ label: string; total: number; cat: string; count: number }> = [];
    if (g.sublevels.length === 0) {
      const hit = catByName.get(g.name.toLowerCase());
      if (hit) {
        matchedCoreCatNames.add(hit.name);
        subRows.push({ label: g.name, total: hit.total, cat: hit.name, count: hit.count || 0 });
      }
    } else {
      for (let idx = 0; idx < g.sublevels.length; idx++) {
        const s = g.sublevels[idx];
        const hit = catByName.get(s.full_name.toLowerCase()) || catByName.get(s.name.toLowerCase());
        if (hit) {
          matchedCoreCatNames.add(hit.name);
          subRows.push({ label: `${idx + 1}. ${s.name}`, total: hit.total, cat: hit.name, count: hit.count || 0 });
        }
      }
    }
    const groupTotal = subRows.reduce((a, r) => a + r.total, 0);
    const groupCount = subRows.reduce((a, r) => a + r.count, 0);
    if (Math.abs(groupTotal) <= 0.01) continue;
    const primaryAction =
      g.id === "travel"
        ? `data-jump="trips"`
        : g.id === "subscriptions"
          ? `data-jump="subscriptions"`
          : subRows.length === 1
            ? `data-drill="${esc(subRows[0].cat)}"`
            : g.tags[0]
              ? `data-drill-tag="${esc(g.tags[0])}"`
              : `data-jump="spending"`;
    homeCats.push({
      icon: g.icon || "🏷️",
      label: g.name,
      sub: g.tags.length ? g.tags.slice(0, 2).map((tg) => `#${tg}`).join(" ") : `${groupCount} txns`,
      total: groupTotal,
      count: groupCount,
      color: g.color || "#3b82f6",
      action: primaryAction,
      ...(subRows.length >= 2 ? { subItems: subRows.map((r) => ({ label: r.label, total: r.total, cat: r.cat })) } : {}),
    });
  }

  // Include any remaining core categories not yet listed in Config/categories.json
  for (const c of coreCats) {
    if (matchedCoreCatNames.has(c.name) || Math.abs(c.total) <= 0.01) continue;
    homeCats.push({
      icon: c.name.startsWith("Uncategorized") ? "🤖" : "🏷️",
      label: c.name,
      sub: c.name.startsWith("Uncategorized") ? "Click to classify with Gemini" : `${c.count || 0} txns`,
      total: c.total,
      count: c.count || 0,
      color: c.name.startsWith("Uncategorized") ? "#ef4444" : "#64748b",
      action: c.name.startsWith("Uncategorized") ? `data-drill-unmapped="1"` : `data-drill="${esc(c.name)}"`,
    });
  }
  homeCats.sort((a, b) => b.total - a.total);

  const maxHomeCat = Math.max(...homeCats.map((c) => c.total), 1);
  const coreBase = Math.max(k.core_living, 1);

  return `
    ${d.meta.is_demo ? `<div class="card" style="border-color:var(--accent);background:var(--accent-soft);">
      <div class="card-title" style="margin-bottom:4px;">
        <span>👋 Demo Mode — Viewing Synthetic Sample Data</span>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm btn-primary" data-jump="setup">Configure My Folders &amp; Statements →</button>
        </div>
      </div>
      <div class="kpi-sub">Set your local <strong>Statements Folder</strong> and <strong>Analyses Folder</strong> in <strong>⚙ Setup &amp; Data</strong>, optionally connect Gmail &amp; Google Drive backup, and click <strong>Reprocess Statements</strong>.</div>
    </div>` : ""}

    <div class="grid-kpi">
      <div class="card"><div class="kpi-label">External Inflows</div><div class="kpi-val" style="color:var(--c-success)">${fmt(k.external_inflows)}</div><div class="kpi-sub">Payroll, equity &amp; deposits</div></div>
      <div class="card"><div class="kpi-label">Total Net Outflows</div><div class="kpi-val">${fmt(k.total_economic_outflow)}</div><div class="kpi-sub">${d.facets.total_transactions.toLocaleString()} txns loaded</div></div>
      <div class="card"><div class="kpi-label">Core Household Living</div><div class="kpi-val">${fmt(k.core_living)}</div><div class="kpi-sub">Avg ${fmt(k.core_living / monthsCount)}/mo</div></div>
      <div class="card"><div class="kpi-label">Subscription Savings</div><div class="kpi-val" style="color:var(--c-success)">${fmt(cancelledSave)}</div><div class="kpi-sub">Realized • +${fmt(plannedSave)}/yr queued</div></div>
      <div class="card" style="${cs.unmapped_count > 0 ? "border-color:var(--c-warn)" : ""}">
        <div class="kpi-label">Categorization Health</div>
        <div class="kpi-val" style="color:${cs.unmapped_count > 0 ? "var(--c-warn)" : "var(--c-success)"}">${detPct}%</div>
        <div class="kpi-sub">${cs.rule_count + cs.deterministic_count} deterministic • ${cs.unmapped_count} need LLM</div>
      </div>
      <div class="card"><div class="kpi-label">Rules &amp; Reports</div><div class="kpi-val" style="color:var(--c-info)">${d.merchant_rules.length} / ${d.llm_reports.length}</div><div class="kpi-sub">Substring/Regex rules • LLM reports</div></div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Household Spend by Category (Click Any Category to Drill Down)</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${ti ? `<button id="ti-toggle-overview" class="btn btn-sm ${ti.rollup_mode ? "btn-primary" : ""}">✈ Travel Rollup: ${ti.rollup_mode ? "ON" : "OFF"}</button>` : ""}
          ${cs.unmapped_count > 0 ? `<button class="btn btn-sm btn-primary" data-ask="Call get_finance_summary(section='unmapped') to review all unmapped/ambiguous merchants. If Gmail is enabled, search for receipts for any cryptic PayPal/Check descriptors. Then save clean reusable substring or regex rules via manage_merchant_mapping(action='batch_save', rules=[...]).">🤖 Classify ${cs.unmapped_count} Unmapped</button>` : ""}
          <button class="btn btn-sm" data-jump="spending">Full Breakdowns →</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:8px;">
        ${homeCats.map((c) => `
          <div ${c.action} style="cursor:pointer;padding:9px 10px;border:1px solid var(--bd-2);border-radius:8px;background:var(--bg-1);display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">
              <span style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.icon} ${esc(c.label)}</span>
              <span class="mono" style="font-size:13px;font-weight:700;">${fmt(c.total, 0)}</span>
            </div>
            <div class="bar-track" style="height:5px;"><div class="bar-fill" style="width:${Math.max(3, Math.min(100, (c.total / maxHomeCat) * 100))}%;background:${c.color};"></div></div>
            <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--tx-3);">
              <span>${esc(c.sub)}</span>
              <span class="mono">${fmt(c.total / monthsCount, 0)}/mo • ${(c.total / coreBase * 100).toFixed(1)}%</span>
            </div>
            ${c.subItems ? `<div style="margin-top:4px;padding-top:5px;border-top:1px dashed var(--bd-2);display:flex;flex-direction:column;gap:3px;">
              ${c.subItems.map((si) => `<div data-drill="${esc(si.cat)}" style="display:flex;justify-content:space-between;font-size:11px;color:var(--tx-2);padding:2px 4px;border-radius:4px;background:var(--bg-2);"><span>${esc(si.label)}</span><span class="mono"><strong>${fmt(si.total, 0)}</strong></span></div>`).join("")}
            </div>` : ""}
          </div>`).join("")}
      </div>
      ${(k.home_build_capital || k.taxes_remittances_wealth || k.business_llc || k.other_cards_unitemized) ? `
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--bd-2);display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
        <span class="kpi-sub"><strong>Non-Living Capital &amp; Outflows:</strong></span>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${k.home_build_capital ? `<span class="badge badge-muted">🏗️ Major Capital / Build: <strong>${fmt(k.home_build_capital, 0)}</strong></span>` : ""}
          ${k.taxes_remittances_wealth ? `<span class="badge badge-muted">🏛️ Taxes, Remittances &amp; Wealth: <strong>${fmt(k.taxes_remittances_wealth, 0)}</strong></span>` : ""}
          ${k.business_llc ? `<span class="badge badge-muted">💼 Business Expenses: <strong>${fmt(k.business_llc, 0)}</strong></span>` : ""}
          ${k.other_cards_unitemized ? `<span class="badge badge-muted">💳 Other Unitemized Cards: <strong>${fmt(k.other_cards_unitemized, 0)}</strong></span>` : ""}
        </div>
      </div>` : ""}
    </div>

    <div class="card">
      <div class="card-title">
        <span>Monthly Cash Flow &amp; Card Spend Trajectory</span>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm ${state.chartMode === "cashflow" ? "btn-primary" : ""}" data-chart="cashflow">Inflows vs Outflows</button>
          <button class="btn btn-sm ${state.chartMode === "cards" ? "btn-primary" : ""}" data-chart="cards">Card Spend Breakdown</button>
        </div>
      </div>
      ${renderMonthlySVG()}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>Spend Breakdown by Tier</span>
          <button class="btn btn-sm" data-ask="Using get_finance_summary(section='tiers'), summarize my spending tiers and top 3 budget optimization opportunities, then save the summary via manage_workspace(action='save_report').">Generate LLM Summary</button>
        </div>
        ${d.tiers.map((t, i) => `
          <div class="bar-row">
            <div class="bar-head"><span><strong>${esc(t.tier)}</strong> <span style="color:var(--tx-3)">(${k.total_economic_outflow ? (t.total / k.total_economic_outflow * 100).toFixed(1) : "0.0"}%)</span></span><span class="mono"><strong>${fmt(t.total, 2)}</strong></span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.abs(t.total) / maxTier * 100)}%;background:${tierColors[i % tierColors.length]}"></div></div>
          </div>`).join("")}
      </div>
      <div class="card">
        <div class="card-title"><span>Quick Workbench Jump</span></div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div class="sim-row" data-jump="setup"><div><strong>⚙ Setup, Folders &amp; Reprocess</strong><div class="kpi-sub">${d.workspace.statements_dir ? esc(d.workspace.statements_dir) : "Configure Statements & Analyses folders + Gmail/Drive"}</div></div><span class="btn btn-sm">Open →</span></div>
          <div class="sim-row" data-jump="trips"><div><strong>✈ Trips &amp; Travel Intelligence</strong><div class="kpi-sub">${ti?.trips_count ?? 0} trips • ${fmt(ti?.in_trip_total ?? 0)} away dining/groceries/rides tagged</div></div><span class="btn btn-sm">Open →</span></div>
          <div class="sim-row" data-jump="subscriptions"><div><strong>Subscriptions &amp; Cancellations</strong><div class="kpi-sub">${d.subscriptions.length} tracked • ${fmt(plannedSave)}/yr queued to cancel/pause</div></div><span class="btn btn-sm">Open →</span></div>
          <div class="sim-row" data-jump="merchants"><div><strong>Merchant Map (Substring &amp; Regex)</strong><div class="kpi-sub">${d.merchant_rules.length} active rules • ${cs.unmapped_count} unmapped for Gemini</div></div><span class="btn btn-sm">Open →</span></div>
        </div>
      </div>
    </div>
  `;
}

function renderExpenseFilterBar(res: TxnQueryResult, showTxSort: boolean): string {
  const d = state.data!;
  const f = state.txFilters;
  const months = ["ALL", ...d.monthly.map((m) => m.ym)];
  const sources = ["ALL", ...(d.facets.sources || [])];
  const members = ["ALL", ...(d.facets.members || [])];

  return `
      <div class="filters">
        <input id="tx-search" class="input" style="min-width:190px;flex:1;" placeholder="Search vendor, category, note, TX-ID, date..." value="${esc(f.search)}" />
        <select id="tx-flow" class="select">
          <option value="spend" ${f.flow === "spend" ? "selected" : ""}>Purchases &amp; Credits</option>
          <option value="inflow" ${f.flow === "inflow" ? "selected" : ""}>Income / Inflows</option>
          <option value="credit" ${f.flow === "credit" ? "selected" : ""}>Refunds &amp; Credits Only</option>
          <option value="ALL" ${f.flow === "ALL" ? "selected" : ""}>All Cash Flows</option>
        </select>
        <select id="tx-source" class="select">${sources.map((s) => `<option value="${esc(s)}" ${f.source === s ? "selected" : ""}>${s === "ALL" ? "All Sources" : esc(s)}</option>`).join("")}</select>
        <select id="tx-who" class="select">${members.map((m) => `<option value="${esc(m)}" ${f.who === m ? "selected" : ""}>${m === "ALL" ? "All Members" : esc(m)}</option>`).join("")}</select>
        <select id="tx-month" class="select">${months.map((m) => `<option value="${m}" ${f.month === m ? "selected" : ""}>${m === "ALL" ? "All Months" : m}</option>`).join("")}</select>
        <select id="tx-cat" class="select" style="max-width:210px;">
          <option value="ALL" ${f.category === "ALL" ? "selected" : ""}>All Categories</option>
          ${d.facets.categories.map((c) => `<option value="${esc(c)}" ${f.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
        <select id="tx-trip" class="select" style="max-width:185px;">
          <option value="ALL" ${f.trip === "ALL" ? "selected" : ""}>All Trips &amp; Home</option>
          <option value="ANY_TRIP" ${f.trip === "ANY_TRIP" ? "selected" : ""}>✈ Any Trip</option>
          <option value="IN_TRIP_RECLASSIFIED" ${f.trip === "IN_TRIP_RECLASSIFIED" ? "selected" : ""}>✈ In-Trip Food/Rides</option>
          <option value="UNASSIGNED_TRAVEL" ${f.trip === "UNASSIGNED_TRAVEL" ? "selected" : ""}>⚠ Unassigned Travel</option>
          <option value="HOME_ONLY" ${f.trip === "HOME_ONLY" ? "selected" : ""}>🏠 At Home Only</option>
          ${(d.travel_intel?.trips || []).map((tr) => `<option value="${esc(tr.id)}" ${f.trip === tr.id ? "selected" : ""}>✈ ${esc(tr.name)}</option>`).join("")}
        </select>
        <select id="tx-tag" class="select" style="max-width:155px;">
          <option value="ALL" ${f.tag === "ALL" ? "selected" : ""}>All Tags</option>
          ${(d.facets.tags || []).map((tg) => `<option value="${esc(tg)}" ${f.tag === tg ? "selected" : ""}>#${esc(tg)}</option>`).join("")}
        </select>
        <select id="tx-cls" class="select">
          <option value="ALL" ${f.classification_status === "ALL" ? "selected" : ""}>All Classifiers</option>
          <option value="edited" ${f.classification_status === "edited" ? "selected" : ""}>✎ Edited (Localized)</option>
          <option value="has_note" ${f.classification_status === "has_note" ? "selected" : ""}>📝 Has Note</option>
          <option value="unmapped" ${f.classification_status === "unmapped" ? "selected" : ""}>🤖 Unmapped (Needs LLM)</option>
          <option value="rule" ${f.classification_status === "rule" ? "selected" : ""}>Merchant Rule</option>
          <option value="deterministic" ${f.classification_status === "deterministic" ? "selected" : ""}>Deterministic</option>
          <option value="manual" ${f.classification_status === "manual" ? "selected" : ""}>Manual Override</option>
        </select>
        ${showTxSort ? `<select id="tx-sort" class="select">
          <option value="date_desc" ${f.sort === "date_desc" ? "selected" : ""}>Newest First</option>
          <option value="date_asc" ${f.sort === "date_asc" ? "selected" : ""}>Oldest First</option>
          <option value="amount_desc" ${f.sort === "amount_desc" ? "selected" : ""}>Largest First</option>
          <option value="amount_asc" ${f.sort === "amount_asc" ? "selected" : ""}>Credits / Smallest</option>
          <option value="merchant_asc" ${f.sort === "merchant_asc" ? "selected" : ""}>Merchant (A–Z)</option>
          <option value="merchant_desc" ${f.sort === "merchant_desc" ? "selected" : ""}>Merchant (Z–A)</option>
          <option value="category_asc" ${f.sort === "category_asc" ? "selected" : ""}>Category (A–Z)</option>
          <option value="account_asc" ${f.sort === "account_asc" ? "selected" : ""}>Account (A–Z)</option>
        </select>` : ""}
        <button id="tx-reset" class="btn btn-sm">Reset</button>
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--bd-2);">
        <div>
          <strong>${res.total_count.toLocaleString()}</strong> txns across <strong>${(res.vendor_count ?? (res.vendors || []).length).toLocaleString()}</strong> vendors •
          ${(res.inflow_count ?? 0) > 0 && (res.outflow_count ?? 0) > 0
            ? `Spend: <strong class="mono">${fmt(res.outflow_total ?? 0, 2)}</strong> • Inflows: <strong class="mono" style="color:var(--c-success)">+${fmt(res.inflow_total ?? 0, 2)}</strong> • Net Cash Flow: <strong class="mono">${fmt(res.net_cashflow ?? 0, 2)}</strong>`
            : (res.inflow_count ?? 0) > 0
              ? `Total Inflows: <strong class="mono" style="color:var(--c-success)">+${fmt(res.inflow_total ?? res.total_amount, 2)}</strong>`
              : `Net Spend: <strong class="mono">${fmt(res.outflow_total ?? res.total_amount, 2)}</strong>`}
          ${state.txLoading ? `<span class="badge badge-info" style="margin-left:6px;">Querying...</span>` : ""}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button id="tx-attach" class="btn btn-sm">Attach Slice to Gemini</button>
          <button id="tx-ask" class="btn btn-sm btn-primary">Ask Gemini About Slice</button>
        </div>
      </div>`;
}

function renderVendorTable(res: TxnQueryResult): string {
  const vendors = res.vendors || [];
  const vs = state.tableSort.vendors;
  const sorted = sortByCol(vendors, vs.col, vs.dir, (v, c) => {
    if (c === "vendor") return v.vendor;
    if (c === "primary_category") return v.primary_category;
    if (c === "count") return v.count;
    if (c === "avg") return v.avg;
    if (c === "max_amount") return v.max_amount;
    if (c === "last_date") return v.last_date;
    return v.total;
  });

  const absTotalBase = Math.max(1, vendors.reduce((a, v) => a + Math.abs(v.total), 0));
  const maxVendorAmt = Math.max(1, ...vendors.map((v) => Math.abs(v.total)));
  const topByCost = vendors.length ? [...vendors].sort((a, b) => b.total - a.total)[0] : null;
  const topByFreq = vendors.length ? [...vendors].sort((a, b) => b.count - a.count || b.total - a.total)[0] : null;
  const overallAvg = res.total_count > 0 ? (res.outflow_total ?? res.total_amount) / res.total_count : 0;

  return `
    <div class="grid-kpi" style="margin-top:10px;">
      <div class="card" style="background:var(--bg-1);padding:10px 12px;">
        <div class="kpi-label">Unique Vendors</div>
        <div class="kpi-val" style="font-size:17px;">${(res.vendor_count ?? vendors.length).toLocaleString()}</div>
        <div class="kpi-sub">${res.total_count.toLocaleString()} total visits • Avg ${fmt(overallAvg, 2)}/visit</div>
      </div>
      ${topByCost ? `<div class="card" style="background:var(--bg-1);padding:10px 12px;">
        <div class="kpi-label">Highest Spend Vendor</div>
        <div class="kpi-val" style="font-size:17px;">${fmt(topByCost.total, 0)}</div>
        <div class="kpi-sub">${esc(topByCost.vendor)} (${topByCost.count}x)</div>
      </div>` : ""}
      ${topByFreq ? `<div class="card" style="background:var(--bg-1);padding:10px 12px;">
        <div class="kpi-label">Most Frequent Vendor</div>
        <div class="kpi-val" style="font-size:17px;color:var(--c-info)">${topByFreq.count} visits</div>
        <div class="kpi-sub">${esc(topByFreq.vendor)} (${fmt(topByFreq.total, 0)} total)</div>
      </div>` : ""}
    </div>

    <div class="table-wrap" style="margin-top:10px;max-height:540px;overflow-y:auto;">
      <table>
        <thead><tr>
          ${thSort("vendors", "vendor", "Vendor", vs.col, vs.dir)}
          ${thSort("vendors", "primary_category", "Primary Category", vs.col, vs.dir)}
          ${thSort("vendors", "count", "Visits (Freq)", vs.col, vs.dir, true)}
          ${thSort("vendors", "total", "Total Cost", vs.col, vs.dir, true)}
          ${thSort("vendors", "avg", "Avg / Visit", vs.col, vs.dir, true)}
          ${thSort("vendors", "max_amount", "Min – Max", vs.col, vs.dir, true)}
          ${thSort("vendors", "last_date", "Last Visit", vs.col, vs.dir)}
          <th>Actions</th>
        </tr></thead>
        <tbody>
          ${sorted.map((v) => {
            const sharePct = (Math.abs(v.total) / absTotalBase) * 100;
            const barPct = Math.min(100, (Math.abs(v.total) / maxVendorAmt) * 100);
            return `<tr>
              <td>
                <strong>${esc(v.vendor)}</strong>
                <div class="kpi-sub">${esc(v.accounts.join(", "))}</div>
              </td>
              <td>${esc(v.primary_category)}</td>
              <td class="num mono">
                <strong>${v.count}x</strong>
                <div class="kpi-sub">${res.total_count ? ((v.count / res.total_count) * 100).toFixed(1) : "0.0"}%</div>
              </td>
              <td class="num" style="min-width:130px;">
                <div class="mono" style="color:${v.total < 0 ? "var(--c-success)" : "var(--tx-1)"}"><strong>${fmt(v.total, 2)}</strong> <span class="kpi-sub">(${sharePct.toFixed(1)}%)</span></div>
                <div class="bar-track" style="height:4px;margin-top:4px;"><div class="bar-fill" style="width:${barPct}%;background:${v.total < 0 ? "var(--c-success)" : "var(--chart-1)"}"></div></div>
              </td>
              <td class="num mono">${fmt(v.avg, 2)}</td>
              <td class="num mono"><span class="kpi-sub">${fmt(v.min_amount, 0)} – ${fmt(v.max_amount, 0)}</span></td>
              <td class="mono" style="white-space:nowrap;">${esc(v.last_date)}<div class="kpi-sub">First: ${esc(v.first_date)}</div></td>
              <td style="white-space:nowrap;">
                <button class="btn btn-sm" data-drill-vendor="${esc(v.vendor)}">Txns</button>
                <button class="btn btn-sm" data-ask="Analyze my spending at '${v.vendor}' (${v.count} visits totaling ${fmt(v.total, 2)}, avg ${fmt(v.avg, 2)}/visit) using query_transactions(search='${v.vendor}') and suggest any optimization or subscription savings.">Ask</button>
              </td>
            </tr>`;
          }).join("") || `<tr><td colspan="8" class="empty-state">No vendors match the current filters.</td></tr>`}
        </tbody>
      </table>
    </div>
    ${(res.vendor_count ?? 0) > vendors.length ? `<div class="kpi-sub" style="margin-top:6px;">Showing top ${vendors.length} of ${res.vendor_count} matched vendors by total spend. Narrow filters to inspect long-tail vendors.</div>` : ""}
  `;
}

function renderEcommerceCard(d: DashboardPayload): string {
  const list = d.ecommerce_breakdowns || [];
  if (list.length === 0) return "";
  const activeId = state.selectedEcomId !== "ALL" && list.some((e) => e.id === state.selectedEcomId) ? state.selectedEcomId : (list.length === 1 ? list[0].id : "ALL");
  const active = activeId === "ALL" ? null : list.find((e) => e.id === activeId) || list[0];

  const totalOrders = active ? active.total_orders : list.reduce((a, e) => a + e.total_orders, 0);
  const grossSpend = active ? active.gross_spend : list.reduce((a, e) => a + e.gross_spend, 0);
  const directRefunds = active ? active.direct_refunds : list.reduce((a, e) => a + e.direct_refunds, 0);
  const netSpend = active ? active.net_spend : list.reduce((a, e) => a + e.net_spend, 0);

  const bars = active
    ? active.buckets.map((b) => ({ name: b.name, amount: b.amount, note: b.note || (b.count ? `${b.count} txns` : ""), drillVendor: active.vendor }))
    : list.map((e) => ({
        name: e.vendor,
        amount: e.net_spend,
        note: `${e.total_orders} order${e.total_orders === 1 ? "" : "s"} • Gross ${fmt(e.gross_spend, 2)}${e.direct_refunds ? ` • Refunds ${fmt(e.direct_refunds, 2)}` : ""}`,
        drillVendor: e.vendor,
      }));
  const denom = Math.max(1, Math.abs(netSpend), ...bars.map((b) => Math.abs(b.amount)));

  return `<div class="card">
    <div class="card-title" style="flex-wrap:wrap;gap:6px;">
      <span>🛍️ E-Commerce Order Breakdown${active ? ` — ${esc(active.vendor)}` : ""} (${totalOrders} Order${totalOrders === 1 ? "" : "s"})</span>
      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        ${list.length > 1 ? `
          <button class="btn btn-sm ${activeId === "ALL" ? "btn-primary" : ""}" data-ecom-vendor="ALL">All (${list.length})</button>
          ${list.slice(0, 6).map((e) => `<button class="btn btn-sm ${activeId === e.id ? "btn-primary" : ""}" data-ecom-vendor="${esc(e.id)}">${esc(e.vendor)}</button>`).join("")}
        ` : ""}
        <button class="btn btn-sm" data-ask="Analyze my e-commerce spend breakdown via get_finance_summary(section='ecommerce') and highlight refund, return, and consolidation opportunities.">Ask Gemini</button>
      </div>
    </div>
    <div class="kpi-sub" style="margin-bottom:8px;">Gross: ${fmt(grossSpend, 2)} • Direct Refunds: ${fmt(directRefunds, 2)} • Net Spend: ${fmt(netSpend, 2)} <span style="opacity:.8;">(Configured via <code>config/ecommerce.json</code>)</span></div>
    ${bars.map((b) => {
      const w = Math.min(100, (Math.abs(b.amount) / denom) * 100);
      return `<div class="bar-row">
        <div class="bar-head">
          <span><strong>${esc(b.name)}</strong></span>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="mono">${fmt(b.amount, 2)} (${w.toFixed(0)}%)</span>
            <button class="btn btn-sm" data-drill-vendor="${esc(b.drillVendor)}">Txns</button>
          </div>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:var(--chart-4)"></div></div>
        ${b.note ? `<div class="kpi-sub">${esc(b.note)}</div>` : ""}
      </div>`;
    }).join("")}
  </div>`;
}

function renderSpending(): string {
  const d = state.data!;
  const ti = d.travel_intel;
  const res = state.txResult || d.initialTransactions;
  return `
    <div class="card" style="padding:10px 14px;">
      <div class="card-title" style="margin:0;flex-wrap:wrap;">
        <span>Expense Breakdowns</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm ${state.spendingViewMode === "categories" ? "btn-primary" : ""}" data-spending-view="categories">📊 By Category &amp; Tier</button>
          <button class="btn btn-sm ${state.spendingViewMode === "vendors" ? "btn-primary" : ""}" data-spending-view="vendors">🏪 By Vendor (Frequency &amp; Cost)</button>
          <button class="btn btn-sm" id="btn-customize-cats">🗂️ Customize Categories</button>
        </div>
      </div>
    </div>

    ${state.spendingViewMode === "vendors" ? `
      <div class="card">
        ${renderExpenseFilterBar(res, false)}
        ${renderVendorTable(res)}
      </div>
    ` : `
    ${ti ? `<div class="card" style="border-color:var(--c-info);background:var(--accent-soft);">
      <div class="card-title" style="margin-bottom:4px;">
        <span>✈ Travel Intelligence: ${ti.rollup_mode ? "ON — In-Trip Dining, Groceries & Rides Rolled into Travel" : "Tag-Only Mode — In-Trip Spend Kept in Base Categories"}</span>
        <div style="display:flex;gap:6px;">
          <button id="ti-toggle-spending" class="btn btn-sm btn-primary">${ti.rollup_mode ? "Switch to Base Food View" : "Roll Trip Spend into Travel"}</button>
          <button class="btn btn-sm" data-jump="trips">Manage Trips (${ti.trips_count})</button>
        </div>
      </div>
      <div class="kpi-sub">${ti.in_trip_tx_count} away-from-home transactions (${fmt(ti.in_trip_total, 2)}: Dining ${fmt(ti.in_trip_dining_total, 0)}, Groceries ${fmt(ti.in_trip_groceries_total, 0)}, Ubers ${fmt(ti.in_trip_uber_total || 0, 0)}, Local ${fmt(ti.in_trip_local_total, 0)}) across ${ti.trips_count} trips.</div>
    </div>` : ""}
    ${renderEcommerceCard(d)}
    ${d.tiers.map((t) => {
      // Data-driven parent/sublevel grouping powered by Config/categories.json!
      const tierGroups = (d.categories_config || []).filter((g) => g.sublevels.length >= 2);
      const consumed = new Set<string>();
      const groupedParents: Array<{
        group: CategoryGroup;
        hsbc: number;
        amex: number;
        apple: number;
        hsbc_cc: number;
        by_source: Record<string, number>;
        total: number;
        count: number;
        subs: Array<{ sub: CategorySublevel; cat: (typeof t.categories)[number] }>;
      }> = [];

      for (const g of tierGroups) {
        const matchedSubs: Array<{ sub: CategorySublevel; cat: (typeof t.categories)[number] }> = [];
        for (const s of g.sublevels) {
          const hit = t.categories.find(
            (c) => !consumed.has(c.name) && (c.name.toLowerCase() === s.full_name.toLowerCase() || c.name.toLowerCase() === s.name.toLowerCase())
          );
          if (hit) {
            consumed.add(hit.name);
            matchedSubs.push({ sub: s, cat: hit });
          }
        }
        if (matchedSubs.length >= 1) {
          const mergedBySrc: Record<string, number> = {};
          for (const item of matchedSubs) {
            for (const [k, v] of Object.entries(item.cat.by_source || {})) {
              mergedBySrc[k] = (mergedBySrc[k] || 0) + v;
            }
          }
          groupedParents.push({
            group: g,
            hsbc: matchedSubs.reduce((a, x) => a + x.cat.hsbc, 0),
            amex: matchedSubs.reduce((a, x) => a + x.cat.amex, 0),
            apple: matchedSubs.reduce((a, x) => a + x.cat.apple, 0),
            hsbc_cc: matchedSubs.reduce((a, x) => a + x.cat.hsbc_cc, 0),
            by_source: mergedBySrc,
            total: matchedSubs.reduce((a, x) => a + x.cat.total, 0),
            count: matchedSubs.reduce((a, x) => a + (x.cat.count || 0), 0),
            subs: matchedSubs,
          });
        }
      }

      const otherCats = t.categories.filter((c) => !consumed.has(c.name));
      const displayRows: Array<{ kind: "single"; cat: (typeof t.categories)[number] } | { kind: "group"; parent: (typeof groupedParents)[number] }> = [
        ...otherCats.map((cat) => ({ kind: "single" as const, cat })),
        ...groupedParents.map((parent) => ({ kind: "group" as const, parent })),
      ].sort((a, b) => (b.kind === "group" ? b.parent.total : b.cat.total) - (a.kind === "group" ? a.parent.total : a.cat.total));
      const mx = Math.max(...displayRows.map((r) => Math.abs(r.kind === "group" ? r.parent.total : r.cat.total)), 1);

      return `<div class="card">
        <div class="card-title"><span>${esc(t.tier)}</span><span class="mono">${fmt(t.total, 2)}</span></div>
        ${displayRows.map((row) => {
          if (row.kind === "group") {
            const p = row.parent;
            const g = p.group;
            return `<div class="bar-row">
              <div class="bar-head">
                <span><strong>${g.icon} ${esc(g.name)}</strong> ${p.count ? `<span style="color:var(--tx-3)">(${p.count} txns)</span>` : ""} ${g.tags.slice(0, 2).map((tg) => `<span class="badge badge-muted">#${esc(tg)}</span>`).join(" ")}</span>
                <div style="display:flex;gap:5px;align-items:center;">
                  <span class="mono"><strong>${fmt(p.total, 2)}</strong></span>
                  ${g.tags[0] ? `<button class="btn btn-sm" data-drill-tag="${esc(g.tags[0])}">All ${esc(g.name)}</button>` : ""}
                  <button class="btn btn-sm" data-ask="Query my ${g.name} transactions (${fmt(p.total, 2)}) across its sublevels (${p.subs.map((x) => x.sub.name).join(", ")}), and suggest optimization opportunities.">Ask</button>
                </div>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.abs(p.total) / mx * 100)}%;background:${g.color || "var(--chart-1)"}"></div></div>
              <div class="kpi-sub">${formatSourceSummary(p.by_source, p)}</div>
              <div style="margin-top:6px;padding-left:14px;border-left:2px solid var(--bd-1);display:flex;flex-direction:column;gap:6px;">
                ${p.subs.map((item, idx) => `<div>
                    <div class="bar-head">
                      <span><strong>${idx + 1}. ${esc(item.sub.name)}</strong> ${item.cat.count ? `<span style="color:var(--tx-3)">(${item.cat.count} txns)</span>` : ""} ${item.sub.tags.slice(0, 2).map((tg) => `<span class="badge badge-muted">#${esc(tg)}</span>`).join(" ")}</span>
                      <div style="display:flex;gap:5px;align-items:center;">
                        <span class="mono">${fmt(item.cat.total, 2)}</span>
                        <button class="btn btn-sm" data-drill="${esc(item.cat.name)}">Txns</button>
                      </div>
                    </div>
                    <div class="bar-track" style="height:5px;"><div class="bar-fill" style="width:${Math.min(100, Math.abs(item.cat.total) / Math.max(1, Math.abs(p.total)) * 100)}%;background:${g.color || "var(--chart-1)"};opacity:${Math.max(0.45, 0.9 - idx * 0.15)}"></div></div>
                  </div>`).join("")}
              </div>
            </div>`;
          }
          const c = row.cat;
          return `<div class="bar-row">
            <div class="bar-head">
              <span><strong>${esc(c.name)}</strong> ${c.count ? `<span style="color:var(--tx-3)">(${c.count} txns)</span>` : ""}</span>
              <div style="display:flex;gap:5px;align-items:center;">
                <span class="mono"><strong>${fmt(c.total, 2)}</strong></span>
                <button class="btn btn-sm" data-drill="${esc(c.name)}">Txns</button>
                <button class="btn btn-sm" data-ask="Query my transactions in category '${c.name}' (${fmt(c.total, 2)}) using query_transactions, break down top merchants and monthly trend, and suggest savings.">Ask</button>
              </div>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.abs(c.total) / mx * 100)}%;background:${c.total < 0 ? "var(--c-success)" : "var(--chart-1)"}"></div></div>
            <div class="kpi-sub">${formatSourceSummary(c.by_source, c)}</div>
          </div>`;
        }).join("")}
      </div>`;
    }).join("")}
    `}
  `;
}

function renderTrips(): string {
  const d = state.data!;
  const ti = d.travel_intel;
  if (!ti) return `<div class="empty-state">Travel Intelligence data not available.</div>`;
  const et = state.editingTrip || { name: "", destination: "", start_date: "", end_date: "", location_keywords: [], booking_keywords: [], notes: "" };

  const tripForm = state.showTripForm ? `
    <div class="card" style="background:var(--bg-1);border-color:var(--accent);">
      <div class="card-title"><span>${et.id ? `Edit Trip (${esc(et.id)})` : "Add New Trip Window"}</span><button id="trip-form-close" class="btn btn-sm">Close</button></div>
      <div class="form-grid">
        <div class="field"><label>Trip Name</label><input id="tr-name" class="input" placeholder="e.g. Tokyo Spring Break" value="${esc(et.name || "")}" /></div>
        <div class="field"><label>Destination</label><input id="tr-dest" class="input" placeholder="e.g. Tokyo & Kyoto, Japan" value="${esc(et.destination || "")}" /></div>
        <div class="field"><label>Start Date (YYYY-MM-DD)</label><input id="tr-start" class="input" placeholder="2026-09-22" value="${esc(et.start_date || "")}" /></div>
        <div class="field"><label>End Date (YYYY-MM-DD)</label><input id="tr-end" class="input" placeholder="2026-10-02" value="${esc(et.end_date || "")}" /></div>
        <div class="field"><label>Location Keywords (comma-separated)</label><input id="tr-loc" class="input" placeholder="TOKYO, KYOTO, SHIBUYA" value="${esc((et.location_keywords || []).join(", "))}" /></div>
        <div class="field"><label>Pre-Trip Booking Keywords (comma-separated)</label><input id="tr-book" class="input" placeholder="UNITED, BOOKING.COM, AIRBNB" value="${esc((et.booking_keywords || []).join(", "))}" /></div>
      </div>
      <div class="field" style="margin-top:8px;"><label>Notes</label><input id="tr-notes" class="input" placeholder="Optional notes" value="${esc(et.notes || "")}" /></div>
      <div style="margin-top:10px;display:flex;justify-content:flex-end;"><button id="tr-save" class="btn btn-primary btn-sm">Save Trip &amp; Re-Run Travel Intelligence</button></div>
    </div>` : "";

  const tripSort = state.tableSort.trips;
  const sortedTrips = sortByCol(ti.trips, tripSort.col, tripSort.dir, (tr, c) => {
    if (c === "name") return tr.name;
    if (c === "start_date") return tr.start_date;
    if (c === "airfare") return tr.airfare || 0;
    if (c === "lodging") return tr.lodging || 0;
    if (c === "rental_rail_ins") return tr.rental_rail_ins || 0;
    if (c === "uber_transit") return tr.uber_transit || 0;
    if (c === "food_groc") return (tr.in_trip_dining || 0) + (tr.in_trip_groceries || 0);
    if (c === "in_trip_local") return tr.in_trip_local || 0;
    return tr.total_spend || 0;
  });

  return `
    <div class="grid-kpi">
      <div class="card"><div class="kpi-label">Trips Tracked</div><div class="kpi-val">${ti.trips_count}</div><div class="kpi-sub">Date-window + location + passenger</div></div>
      <div class="card"><div class="kpi-label">Flights, Hotels &amp; Rentals</div><div class="kpi-val">${fmt(ti.direct_travel_total)}</div><div class="kpi-sub">Airfare, lodging, rail &amp; insurance</div></div>
      <div class="card"><div class="kpi-label">In-Trip Food &amp; Groceries</div><div class="kpi-val" style="color:var(--c-info)">${fmt(ti.in_trip_dining_total + ti.in_trip_groceries_total)}</div><div class="kpi-sub">Dining ${fmt(ti.in_trip_dining_total)} • Groceries ${fmt(ti.in_trip_groceries_total)}</div></div>
      <div class="card"><div class="kpi-label">Travel Rides &amp; Local</div><div class="kpi-val" style="color:var(--c-warn)">${fmt((ti.in_trip_uber_total || 0) + ti.in_trip_local_total)}</div><div class="kpi-sub">Ubers/Transit ${fmt(ti.in_trip_uber_total || 0)} • Shops/Gas ${fmt(ti.in_trip_local_total)}</div></div>
      <div class="card" style="border-color:var(--accent)"><div class="kpi-label" style="color:var(--accent)">True Combined Travel</div><div class="kpi-val">${fmt(ti.combined_travel_total)}</div><div class="kpi-sub">Rollup: <strong>${ti.rollup_mode ? "ON" : "OFF"}</strong> • Unassigned: ${ti.unassigned_travel_count}</div></div>
    </div>

    <div class="card" style="border-color:var(--c-info);background:var(--accent-soft);">
      <div class="card-title" style="margin-bottom:4px;">
        <span>Travel Intelligence Engine</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button id="ti-toggle" class="btn btn-sm btn-primary">${ti.rollup_mode ? "Rollup: ON (Click for Tag-Only)" : "Rollup: OFF (Click to Roll into Travel)"}</button>
          <button class="btn btn-sm" data-drill-trip="IN_TRIP_RECLASSIFIED">In-Trip Food/Rides (${ti.in_trip_tx_count})</button>
          ${ti.unassigned_travel_count > 0 ? `<button class="btn btn-sm" data-drill-trip="UNASSIGNED_TRAVEL">Unassigned Travel (${ti.unassigned_travel_count})</button>` : ""}
          <button id="trip-add-open" class="btn btn-sm">+ Add Trip</button>
          <button class="btn btn-sm" data-ask="Query get_finance_summary(section='trips'), analyze my travel spending across all trips, and save a Travel Spend Audit report via manage_workspace(action='save_report').">Generate Travel Report</button>
        </div>
      </div>
      <div class="kpi-sub">Tags away-from-home restaurants, groceries, Uber/Lyft/Ola rides, and hotels while excluding home city keywords (${esc((d.workspace.home_city_keywords || []).join(", ") || "configure in Setup")}) and online orders.</div>
    </div>

    ${tripForm}

    <div class="card">
      <div class="card-title"><span>Trip-by-Trip True Cost Breakdown</span><span class="kpi-sub">Click any column header to sort</span></div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            ${thSort("trips", "start_date", "Trip & Dates", tripSort.col, tripSort.dir)}
            ${thSort("trips", "airfare", "Flights", tripSort.col, tripSort.dir, true)}
            ${thSort("trips", "lodging", "Hotels", tripSort.col, tripSort.dir, true)}
            ${thSort("trips", "rental_rail_ins", "Rental/Rail/Ins", tripSort.col, tripSort.dir, true)}
            ${thSort("trips", "uber_transit", "Rides", tripSort.col, tripSort.dir, true)}
            ${thSort("trips", "food_groc", "Food/Groc", tripSort.col, tripSort.dir, true)}
            ${thSort("trips", "in_trip_local", "Local", tripSort.col, tripSort.dir, true)}
            ${thSort("trips", "total_spend", "True Total", tripSort.col, tripSort.dir, true)}
            <th>Actions</th>
          </tr></thead>
          <tbody>
            ${sortedTrips.map((tr) => `
              <tr>
                <td>
                  <strong>✈ ${esc(tr.name)}</strong> <span class="badge badge-muted">${tr.tx_count}</span>
                  <div class="kpi-sub">${esc(tr.start_date)} → ${esc(tr.end_date)} • ${esc(tr.destination)}</div>
                  ${tr.notes ? `<div class="kpi-sub">${esc(tr.notes)}</div>` : ""}
                </td>
                <td class="num mono">${fmt(tr.airfare || 0, 0)}</td>
                <td class="num mono">${fmt(tr.lodging || 0, 0)}</td>
                <td class="num mono">${fmt(tr.rental_rail_ins || 0, 0)}</td>
                <td class="num mono" style="color:var(--c-warn)">${fmt(tr.uber_transit || 0, 0)}</td>
                <td class="num mono" style="color:var(--c-info)">${fmt((tr.in_trip_dining || 0) + (tr.in_trip_groceries || 0), 0)}</td>
                <td class="num mono">${fmt(tr.in_trip_local || 0, 0)}</td>
                <td class="num mono"><strong>${fmt(tr.total_spend, 2)}</strong></td>
                <td style="white-space:nowrap;">
                  <button class="btn btn-sm" data-drill-trip="${esc(tr.id)}">Txns</button>
                  <button class="btn btn-sm" data-edit-trip="${esc(tr.id)}">Edit</button>
                  <button class="btn btn-sm btn-danger" data-del-trip="${esc(tr.id)}">×</button>
                </td>
              </tr>`).join("") || `<tr><td colspan="9" class="empty-state">No trips detected yet — click "+ Add Trip" to define a trip window.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function subBadge(st: string): string {
  switch (st) {
    case "cancelled": return `<span class="badge badge-strike">Cancelled ✓</span>`;
    case "paused": return `<span class="badge badge-purple">Paused ✓</span>`;
    case "cancel_drafted": return `<span class="badge badge-purple">Cancel Drafted</span>`;
    case "cancel_planned": return `<span class="badge badge-danger">Cancel Planned</span>`;
    case "cut": return `<span class="badge badge-danger">Cut / Pause Now</span>`;
    case "cancel_soon": return `<span class="badge badge-warn">Cancel Soon</span>`;
    case "audit": return `<span class="badge badge-info">Audit / Review</span>`;
    default: return `<span class="badge badge-ok">Keep</span>`;
  }
}

function renderSubscriptions(): string {
  const subs = state.data!.subscriptions;
  const filtered = subs.filter((s) => {
    if (state.subFilter === "actionable" && !["cut", "cancel_soon", "cancel_planned", "cancel_drafted"].includes(s.status)) return false;
    else if (state.subFilter === "done" && !["cancelled", "paused"].includes(s.status)) return false;
    else if (!["ALL", "actionable", "done"].includes(state.subFilter) && s.status !== state.subFilter) return false;
    if (state.subSearch.trim()) {
      const q = state.subSearch.toLowerCase();
      return s.name.toLowerCase().includes(q) || s.card.toLowerCase().includes(q) || s.flag.toLowerCase().includes(q) || s.category.toLowerCase().includes(q);
    }
    return true;
  });

  const activeRun = subs.filter((s) => !["cancelled", "paused"].includes(s.status)).reduce((a, s) => a + s.run_rate_2027, 0);
  const realizedSave = subs.filter((s) => ["cancelled", "paused"].includes(s.status)).reduce((a, s) => a + s.run_rate_2027, 0);
  const queuedSave = subs.filter((s) => ["cut", "cancel_soon", "cancel_planned", "cancel_drafted"].includes(s.status)).reduce((a, s) => a + (s.savings || s.run_rate_2027), 0);

  const addForm = state.showAddSub ? `
    <div class="card" style="background:var(--bg-1);border-color:var(--accent);">
      <div class="card-title"><span>Add Tracked Subscription</span><button id="sub-add-close" class="btn btn-sm">Close</button></div>
      <div class="form-grid">
        <div class="field"><label>Name</label><input id="ns-name" class="input" placeholder="e.g. Spotify Family" /></div>
        <div class="field"><label>Card / Account</label><input id="ns-card" class="input" placeholder="e.g. AMEX Card" /></div>
        <div class="field"><label>Annual Cost (${esc(getActiveCurrency().symbol)})</label><input id="ns-cost" type="number" class="input" placeholder="180" /></div>
        <div class="field"><label>Category</label><input id="ns-cat" class="input" value="Streaming" /></div>
        <div class="field"><label>Status</label><select id="ns-status" class="select"><option value="audit">Audit</option><option value="cut">Cut Now</option><option value="keep">Keep</option></select></div>
        <div class="field"><label>Cancel Portal URL (optional)</label><input id="ns-url" class="input" placeholder="https://..." /></div>
      </div>
      <div style="margin-top:10px;display:flex;justify-content:flex-end;"><button id="ns-save" class="btn btn-primary btn-sm">Save Subscription</button></div>
    </div>` : "";

  const subSort = state.tableSort.subs;
  const sortedSubs = sortByCol(filtered, subSort.col, subSort.dir, (s, c) => {
    if (c === "name") return s.name;
    if (c === "status") return s.status;
    if (c === "flag") return s.flag || "";
    return s.run_rate_2027 || 0;
  });

  const rows = sortedSubs.map((s) => `
    <tr>
      <td>
        <strong>${esc(s.name)}</strong>
        <div class="kpi-sub">${esc(s.category)} • ${esc(s.card)} (${esc(s.freq)})</div>
        ${s.notes ? `<div class="kpi-sub" style="color:var(--c-info)">Note: ${esc(s.notes)}</div>` : ""}
      </td>
      <td>${subBadge(s.status)}</td>
      <td class="num"><strong>${fmt(s.run_rate_2027, 2)}</strong><div class="kpi-sub">YTD: ${fmt(s.actual_2026, 0)}</div></td>
      <td><div>${esc(s.flag)}</div><div class="kpi-sub">${esc(s.cancel_method || s.action)}</div></td>
      <td>
        <div class="sub-actions">
          <button class="btn btn-sm btn-danger" data-cancel-sub="${esc(s.id)}">Handle Cancel</button>
          ${s.status !== "cancelled" ? `<button class="btn btn-sm btn-success" data-sub-status="${esc(s.id)}:cancelled">Mark Cancelled</button>` : `<button class="btn btn-sm" data-sub-status="${esc(s.id)}:keep">Restore</button>`}
          ${s.cancel_url ? `<button class="btn btn-sm" data-open-url="${esc(s.cancel_url)}">Portal ↗</button>` : ""}
        </div>
      </td>
    </tr>`).join("");

  return `
    <div class="grid-kpi">
      <div class="card"><div class="kpi-label">Active Annual Run-Rate</div><div class="kpi-val">${fmt(activeRun)}</div><div class="kpi-sub">${subs.length} tracked subscriptions</div></div>
      <div class="card"><div class="kpi-label">Realized Savings</div><div class="kpi-val" style="color:var(--c-success)">${fmt(realizedSave)}/yr</div><div class="kpi-sub">Marked Cancelled or Paused</div></div>
      <div class="card"><div class="kpi-label">Queued to Cancel/Cut</div><div class="kpi-val" style="color:var(--c-warn)">${fmt(queuedSave)}/yr</div><div class="kpi-sub">Click "Handle Cancel" for portal or Gmail draft</div></div>
    </div>
    ${addForm}
    <div class="card">
      <div class="filters" style="margin-bottom:10px;">
        <input id="sub-search" class="input" style="min-width:200px;flex:1;" placeholder="Search subscriptions, cards, price hikes..." value="${esc(state.subSearch)}" />
        ${[
          ["ALL", `All (${subs.length})`],
          ["actionable", `To Cancel (${subs.filter((s) => ["cut", "cancel_soon", "cancel_planned", "cancel_drafted"].includes(s.status)).length})`],
          ["audit", `Audit (${subs.filter((s) => s.status === "audit").length})`],
          ["done", `Cancelled/Paused (${subs.filter((s) => ["cancelled", "paused"].includes(s.status)).length})`],
          ["keep", `Keep (${subs.filter((s) => s.status === "keep" || s.status === "essential").length})`],
        ].map(([k, l]) => `<button class="btn btn-sm ${state.subFilter === k ? "btn-primary" : ""}" data-subfilter="${k}">${l}</button>`).join("")}
        <button id="sub-add-open" class="btn btn-sm">+ Add Sub</button>
        <button class="btn btn-sm btn-primary" data-ask="Review all subscriptions marked 'cut', 'cancel_soon', or 'cancel_planned' via get_finance_summary(section='subscriptions'), draft any cancellation emails or call scripts, and save a Cancellation Playbook using manage_workspace(action='save_report').">Gemini Cancel Batch</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            ${thSort("subs", "name", "Subscription", subSort.col, subSort.dir)}
            ${thSort("subs", "status", "Status", subSort.col, subSort.dir)}
            ${thSort("subs", "run_rate_2027", "Annual/yr", subSort.col, subSort.dir, true)}
            ${thSort("subs", "flag", "Audit Finding & Cancellation Info", subSort.col, subSort.dir)}
            <th>Cancellation Workflow</th>
          </tr></thead>
          <tbody>${rows || `<tr><td colspan="5" class="empty-state">No matching subscriptions</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  `;
}

function renderTransactions(): string {
  const d = state.data!;
  const f = state.txFilters;
  const res = state.txResult || d.initialTransactions;
  const topM = (res.top_merchants || []).slice(0, 6).map((m) => `<span class="badge badge-muted">${esc(m.merchant.slice(0, 26))} (${m.count}x: ${fmt(m.total, 0)})</span>`).join(" ");

  const rows = (res.transactions || []).map((t) => `
    <tr>
      <td class="mono" style="white-space:nowrap">
        <div>${esc(t.date)}</div>
        <div class="kpi-sub" style="font-size:10px;opacity:0.75;">${esc(t.id)}</div>
      </td>
      <td>
        <strong>${esc(t.canonical_merchant)}</strong>
        ${t.trip_name ? ` <span class="badge badge-info">✈ ${esc(t.trip_name)}</span>` : ""}
        ${t.classification_source === "unmapped" ? ` <span class="badge badge-danger">Needs LLM</span>` : t.classification_source === "rule" ? ` <span class="badge badge-ok">Rule</span>` : ""}
        ${t.notes ? ` <span class="badge badge-info" title="${esc(t.notes)}">📝 Note</span>` : ""}
        ${(t.tags || []).filter((tg) => tg !== "travel-trip" && tg !== "needs-llm-review").slice(0, 2).map((tg) => ` <span class="badge badge-muted">#${esc(tg)}</span>`).join("")}
        ${t.notes ? `<div class="kpi-sub" style="color:var(--c-info);margin-top:2px;">📝 ${esc(t.notes)}</div>` : ""}
        ${t.canonical_merchant !== t.raw_merchant ? `<div class="kpi-sub">Raw: ${esc(t.raw_merchant)}</div>` : ""}
        ${t.passenger ? `<div class="kpi-sub">Passenger: <strong>${esc(t.passenger)}</strong></div>` : ""}
        ${t.foreign_spend ? `<div class="kpi-sub">FX: ${esc(t.foreign_spend)}</div>` : ""}
        ${t.uber_zip ? `<div class="kpi-sub">Ride ZIP: ${esc(t.uber_zip)}</div>` : ""}
      </td>
      <td>${esc(t.account)}<div class="kpi-sub">${esc(t.who)}</div></td>
      <td>
        <div>${esc(t.category)} ${t.overridden ? `<span class="badge badge-purple" title="${t.original_category ? `Original: ${esc(t.original_category)}` : "Localized override"}">Edited</span>` : ""}</div>
        <div class="kpi-sub">${t.reclassified_to_travel && t.base_category ? `Base: ${esc(t.base_category)}` : t.overridden && t.original_category && t.original_category !== t.category ? `Was: ${esc(t.original_category)}` : esc(t.tier)}</div>
      </td>
      <td class="num mono" style="color:${t.flow === "inflow" || t.amount < 0 ? "var(--c-success)" : "var(--tx-1)"}"><strong>${t.flow === "inflow" ? "+" : ""}${fmt(t.amount, 2)}</strong>${t.flow === "inflow" ? `<div class="kpi-sub" style="color:var(--c-success)">Inflow</div>` : ""}</td>
      <td><button class="btn btn-sm" data-recat-id="${esc(t.id)}">${t.overridden || t.notes ? "Edit ✎" : "Edit"}</button></td>
    </tr>`).join("");

  const hasPrev = f.offset > 0;
  const hasNext = f.offset + res.returned_count < res.total_count;

  return `
    <div class="card">
      <div class="card-title" style="flex-wrap:wrap;margin-bottom:10px;">
        <span>Expenses &amp; Vendor Frequency</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm ${state.txViewMode === "list" ? "btn-primary" : ""}" data-tx-view="list">📋 Transactions (${res.total_count.toLocaleString()})</button>
          <button class="btn btn-sm ${state.txViewMode === "vendors" ? "btn-primary" : ""}" data-tx-view="vendors">🏪 By Vendor (${(res.vendor_count ?? (res.vendors || []).length).toLocaleString()})</button>
        </div>
      </div>

      ${renderExpenseFilterBar(res, state.txViewMode === "list")}

      ${state.txViewMode === "vendors"
        ? renderVendorTable(res)
        : `
          ${topM ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:5px;align-items:center;"><span class="kpi-sub">Top in slice:</span> ${topM}</div>` : ""}

          <div class="table-wrap" style="margin-top:10px;max-height:480px;overflow-y:auto;">
            <table>
              <thead><tr>
                ${thTxSort("date", "Date")}
                ${thTxSort("merchant", "Merchant")}
                ${thTxSort("account", "Account")}
                ${thTxSort("category", "Category & Tier")}
                ${thTxSort("amount", "Amount", true)}
                <th>Edit</th>
              </tr></thead>
              <tbody>${rows || `<tr><td colspan="6" class="empty-state">No matching transactions</td></tr>`}</tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;">
            <span class="kpi-sub">Showing ${res.total_count === 0 ? 0 : f.offset + 1}–${f.offset + res.returned_count} of ${res.total_count}</span>
            <div style="display:flex;gap:6px;">
              <button id="tx-prev" class="btn btn-sm" ${hasPrev ? "" : "disabled"}>Prev</button>
              <button id="tx-next" class="btn btn-sm" ${hasNext ? "" : "disabled"}>Next</button>
            </div>
          </div>
        `}
    </div>
  `;
}

function renderCategoriesEditor(): string {
  const d = state.data!;
  const cats = d.categories_config || [];
  const defaultTier = getCoreTierName(d);
  const availTiers = getAvailableTierNames(d);
  const ec = state.editingCategory || {
    name: "",
    tier: defaultTier,
    icon: "🏷️",
    color: "#3b82f6",
    tags: [],
    sublevels: [],
  };
  const subText = (ec.sublevels || [])
    .map((s) => `${s.name}${s.tags?.length ? ` | ${s.tags.join(", ")}` : ""}`)
    .join("\n");

  return `
    <div class="card">
      <div class="card-title">
        <span>${ec.id ? `Edit Breakdown Category (${esc(ec.name || "")})` : "Add Custom Breakdown Category & Sublevels"}</span>
        ${ec.id ? `<button id="cat-clear" class="btn btn-sm">New Category</button>` : ""}
      </div>
      <div class="form-grid">
        <div class="field"><label>Parent Category Name</label><input id="cat-name" class="input" placeholder="e.g. Dining, Kids, Home Improvement" value="${esc(ec.name || "")}" /></div>
        <div class="field"><label>Tier</label>
          <select id="cat-tier" class="select">
            ${availTiers.map((t) => `<option value="${esc(t)}" ${(ec.tier || defaultTier) === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>Icon (Emoji)</label><input id="cat-icon" class="input" style="max-width:90px;" value="${esc(ec.icon || "🏷️")}" /></div>
        <div class="field"><label>Accent Color</label><input id="cat-color" type="color" class="input" style="height:34px;padding:2px;max-width:90px;" value="${esc(ec.color || "#3b82f6")}" /></div>
        <div class="field"><label>Parent Default Tags (comma-separated)</label><input id="cat-tags" class="input mono" placeholder="e.g. dining, food" value="${esc((ec.tags || []).join(", "))}" /></div>
      </div>
      <div class="field" style="margin-top:8px;">
        <label>Sublevels — one per line (optional <code>| tag1, tag2</code> after each sublevel name, e.g. <code>Restaurants &amp; Dining | restaurant, cafe</code>)</label>
        <textarea id="cat-subs" class="input mono" rows="4" style="resize:vertical;" placeholder="Restaurants &amp; Dining | restaurant&#10;Food Delivery | food-delivery">${esc(subText)}</textarea>
      </div>
      <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="kpi-sub">Saved to <code>Config/categories.json</code> — powers Overview, Breakdowns, Rule Tags &amp; Statement Reprocessing across all years.</span>
        <button id="cat-save" class="btn btn-primary btn-sm">Save Category to Config/</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><span>Configured Breakdown Categories (${cats.length})</span><span class="kpi-sub">${esc(d.meta.config_dir ? `${d.meta.config_dir}/categories.json` : "Default Taxonomy")}</span></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Parent Category &amp; Tier</th><th>Sublevels (in order)</th><th>Default Tags</th><th>Actions</th></tr></thead>
          <tbody>
            ${cats.map((g) => `<tr>
              <td>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${esc(g.color || "#3b82f6")};"></span>
                  <strong>${g.icon} ${esc(g.name)}</strong>
                </div>
                <div class="kpi-sub">${esc(g.tier)}</div>
              </td>
              <td>
                ${g.sublevels.length
                  ? g.sublevels.map((s, i) => `<div style="font-size:12px;">${i + 1}. <strong>${esc(s.name)}</strong> ${s.tags.map((tg) => `<span class="badge badge-muted">#${esc(tg)}</span>`).join(" ")}</div>`).join("")
                  : `<span class="kpi-sub">(No sublevels — flat category)</span>`}
              </td>
              <td>${g.tags.map((tg) => `<span class="badge badge-info">#${esc(tg)}</span>`).join(" ")}</td>
              <td style="white-space:nowrap;">
                <button class="btn btn-sm" data-edit-cat="${esc(g.id)}">Edit</button>
                <button class="btn btn-sm btn-danger" data-del-cat="${esc(g.id)}">×</button>
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderMerchants(): string {
  const d = state.data!;
  const q = state.merchantSearch.trim().toLowerCase();
  const rules = d.merchant_rules;
  const unmapped = d.unmapped_merchants || [];
  const rawList = d.top_merchants.filter((m) => !q || m.raw_merchant.toLowerCase().includes(q) || m.canonical_merchant.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  const unmappedList = unmapped.filter((m) => !q || m.raw_merchant.toLowerCase().includes(q) || m.unmasked_merchant.toLowerCase().includes(q));
  const er = state.editingRule || { pattern: "", match_mode: "substring", canonical_name: "", tier: getCoreTierName(d), category: d.facets.categories[0] || "", tags: [], is_subscription: false, notes: "" };
  const ruleSort = state.tableSort.rules;
  const sortedRules = sortByCol(rules, ruleSort.col, ruleSort.dir, (r, c) => {
    if (c === "canonical_name") return r.canonical_name;
    if (c === "category") return r.category || "";
    return r.match_total || 0;
  });
  const rmSort = state.tableSort.rawMerchants;
  const sortedRawList = sortByCol(rawList, rmSort.col, rmSort.dir, (m, c) => {
    if (c === "raw_merchant") return m.raw_merchant;
    if (c === "category") return m.category || "";
    return m.total || 0;
  });
  const sortedUnmappedList = sortByCol(unmappedList, rmSort.col, rmSort.dir, (m, c) => {
    if (c === "raw_merchant") return m.raw_merchant;
    if (c === "category") return m.unmasked_merchant || "";
    return m.total || 0;
  });

  return `
    <div class="card" style="padding:10px 14px;border-color:var(--c-info);background:var(--accent-soft);">
      <div class="card-title" style="margin:0;flex-wrap:wrap;">
        <div>
          <strong>Shared Cross-Year Config/</strong>
          <div class="kpi-sub">${d.meta.config_dir ? `📂 <code class="mono">${esc(d.meta.config_dir)}</code> (used across all annual reports &amp; during statement processing)` : "Demo Config (configure folders in Setup to persist to Config/)"}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm ${state.merchantSubTab === "rules" ? "btn-primary" : ""}" data-mr-subtab="rules">🏷️ Merchant Rules (${rules.length})</button>
          <button class="btn btn-sm ${state.merchantSubTab === "categories" ? "btn-primary" : ""}" data-mr-subtab="categories">🗂️ Categories &amp; Sublevels (${(d.categories_config || []).length})</button>
        </div>
      </div>
    </div>

    ${state.merchantSubTab === "categories" ? renderCategoriesEditor() : `
    <div class="card">
      <div class="card-title">
        <span>${er.id ? `Edit Merchant Rule (${esc(er.id)})` : "Create Merchant Mapping Rule (Substring or Regex + Tags)"}</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm btn-primary" data-ask="Call get_finance_summary(section='unmapped') to review all unmapped/ambiguous merchants. Use regex rules (match_mode='regex') whenever raw strings contain rotating transaction IDs (e.g. 'ACH PAYMENT TO PACIFIC CREDIT U-[A-Z0-9]+'), attach helpful tags, and save them in batch to Config/merchant_rules.json using manage_merchant_mapping(action='batch_save', rules=[...]).">🤖 Auto-Classify Unmapped (${unmapped.length}) with Gemini</button>
          ${er.id ? `<button id="mr-clear" class="btn btn-sm">New Rule</button>` : ""}
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label>Match Mode</label>
          <select id="mr-mode" class="select">
            <option value="substring" ${(er.match_mode || "substring") === "substring" ? "selected" : ""}>Substring (Case-Insensitive)</option>
            <option value="regex" ${er.match_mode === "regex" ? "selected" : ""}>Regex (Regular Expression)</option>
          </select>
        </div>
        <div class="field">
          <label>Pattern (e.g. <code>ACH PAYMENT TO PACIFIC CREDIT U-[A-Z0-9]+</code>)</label>
          <input id="mr-pat" class="input mono" placeholder="Substring or Regex pattern..." value="${esc(er.pattern || "")}" />
        </div>
        <div class="field"><label>Clean Canonical Name</label><input id="mr-name" class="input" placeholder="e.g. Pacific Credit Union" value="${esc(er.canonical_name || "")}" /></div>
        <div class="field"><label>Target Tier (optional)</label>
          <select id="mr-tier" class="select">
            <option value="">(Auto from Category)</option>
            ${getAvailableTierNames(d).map((t) => `<option value="${esc(t)}" ${er.tier === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>Target Category / Sublevel</label>
          <select id="mr-cat" class="select">
            <option value="">(Keep Existing Category)</option>
            ${d.facets.categories.map((c) => `<option value="${esc(c)}" ${er.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>🏷️ Custom Tags (comma-separated)</label><input id="mr-tags" class="input mono" placeholder="e.g. mortgage, fixed-cost, tax-deductible" value="${esc((er.tags || []).join(", "))}" /></div>
        <div class="field"><label>Notes</label><input id="mr-notes" class="input" placeholder="e.g. Mortgage payment with rotating ref ID" value="${esc(er.notes || "")}" /></div>
      </div>
      <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;"><input id="mr-sub" type="checkbox" ${er.is_subscription ? "checked" : ""} /> Recurring Subscription</label>
        <button id="mr-save" class="btn btn-primary btn-sm">Save Rule to Config/ &amp; Recompute</button>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title"><span>Active Rules (${rules.length})</span><span class="kpi-sub">Cross-Year Stage 1 (<code>Config/merchant_rules.json</code>)</span></div>
        <div class="table-wrap" style="max-height:420px;overflow-y:auto;">
          <table>
            <thead><tr>
              ${thSort("rules", "canonical_name", "Pattern → Canonical", ruleSort.col, ruleSort.dir)}
              ${thSort("rules", "category", "Assigned Category & Tags", ruleSort.col, ruleSort.dir)}
              ${thSort("rules", "match_total", "Matches", ruleSort.col, ruleSort.dir, true)}
              <th>Actions</th>
            </tr></thead>
            <tbody>
              ${sortedRules.map((r) => `<tr>
                <td>
                  <span class="badge ${r.match_mode === "regex" ? "badge-purple" : "badge-muted"}">${r.match_mode === "regex" ? "REGEX" : "SUBSTR"}</span>
                  <strong class="mono">${esc(r.pattern)}</strong> → <strong>${esc(r.canonical_name)}</strong>
                  ${r.notes ? `<div class="kpi-sub">${esc(r.notes)}</div>` : ""}
                </td>
                <td>
                  <div>${esc(r.category || "(Keep existing)")}</div>
                  <div class="kpi-sub">${esc(r.tier || "")} ${(r.tags || []).map((tg) => `<span class="badge badge-info">#${esc(tg)}</span>`).join(" ")}</div>
                </td>
                <td class="num mono">${r.match_count}x<div class="kpi-sub">${fmt(r.match_total, 0)}</div></td>
                <td style="white-space:nowrap;">
                  <button class="btn btn-sm" data-edit-rule="${esc(r.id)}">Edit</button>
                  <button class="btn btn-sm btn-danger" data-del-rule="${esc(r.id)}">×</button>
                </td>
              </tr>`).join("") || `<tr><td colspan="4" class="empty-state">No custom rules yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <div style="display:flex;gap:6px;align-items:center;">
            <button class="btn btn-sm ${state.merchantListMode === "unmapped" ? "btn-primary" : ""}" data-mlist="unmapped">🤖 Unmapped Queue (${unmapped.length})</button>
            <button class="btn btn-sm ${state.merchantListMode === "all" ? "btn-primary" : ""}" data-mlist="all">Top Raw (${rawList.length})</button>
          </div>
          <input id="mr-search" class="input" style="width:160px;" placeholder="Filter..." value="${esc(state.merchantSearch)}" />
        </div>
        <div class="table-wrap" style="max-height:420px;overflow-y:auto;">
          <table>
            <thead><tr>
              ${thSort("rawMerchants", "raw_merchant", "Raw Statement String", rmSort.col, rmSort.dir)}
              ${thSort("rawMerchants", "category", "Status / Category", rmSort.col, rmSort.dir)}
              ${thSort("rawMerchants", "total", "Total", rmSort.col, rmSort.dir, true)}
              <th>Map</th>
            </tr></thead>
            <tbody>
              ${state.merchantListMode === "unmapped"
                ? (sortedUnmappedList.map((m) => `<tr>
                    <td><div class="mono" style="font-size:11px;">${esc(m.raw_merchant)}</div><div class="kpi-sub">Unmasked: ${esc(m.unmasked_merchant)} • ${m.accounts.join(", ")}</div></td>
                    <td><span class="badge badge-danger">Needs LLM / Rule</span><div class="kpi-sub">${m.sample_dates.join(", ")}</div></td>
                    <td class="num mono">${fmt(m.total, 0)}<div class="kpi-sub">${m.count}x</div></td>
                    <td><button class="btn btn-sm" data-prefill-unmapped="${esc(m.raw_merchant)}">Map</button></td>
                  </tr>`).join("") || `<tr><td colspan="4" class="empty-state">🎉 Zero unmapped merchants — 100% categorized!</td></tr>`)
                : sortedRawList.map((m) => `<tr>
                    <td><div class="mono" style="font-size:11px;">${esc(m.raw_merchant)}</div><div class="kpi-sub">${m.mapped_by_rule ? `<span class="badge badge-ok">→ ${esc(m.canonical_merchant)}</span>` : m.classification_source || "deterministic"} • ${m.sources.join(", ")}</div></td>
                    <td>${esc(m.category)}</td>
                    <td class="num mono">${fmt(m.total, 0)}<div class="kpi-sub">${m.count}x</div></td>
                    <td><button class="btn btn-sm" data-prefill-raw="${esc(m.raw_merchant)}">Map</button></td>
                  </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
    `}
  `;
}

function renderReports(): string {
  const d = state.data!;
  const allReports = d.llm_reports;
  const q = state.reportSearch.trim().toLowerCase();
  const reports = allReports.filter(
    (r) =>
      !q ||
      r.title.toLowerCase().includes(q) ||
      (r.file_name || "").toLowerCase().includes(q) ||
      r.report_type.toLowerCase().includes(q) ||
      r.summary.toLowerCase().includes(q)
  );
  if (!reports.some((r) => r.id === state.selectedReportId) && reports.length) {
    state.selectedReportId = reports[0].id;
  }
  const active = reports.find((r) => r.id === state.selectedReportId) || reports[0];
  const analDir = d.workspace.analyses_dir || d.meta.analyses_dir || "";
  const fileCount = allReports.filter((r) => r.source === "file").length;

  const templates = [
    ["Monthly Spend Deep-Dive", "Using get_finance_summary(section='monthly') and query_transactions, write a concise Monthly Spend Deep-Dive explaining our highest-spend months and save it via manage_workspace(action='save_report')."],
    ["Annual Household Budget", "Create a realistic monthly & annual household budget based on my core living categories via get_finance_summary(section='tiers') and save it via manage_workspace(action='save_report')."],
    ["Travel Spend Audit", "Analyze all detected trips via get_finance_summary(section='trips'), comparing flights, hotels, travel rides, and in-trip dining/groceries, and save a Travel Audit via manage_workspace(action='save_report')."],
    ["Subscription Optimization", "Review all tracked subscriptions via get_finance_summary(section='subscriptions'), flag price hikes and idle services, and save an actionable Cancellation Playbook via manage_workspace(action='save_report')."],
  ];

  return `
    <div class="card" style="border-color:var(--c-info);background:var(--accent-soft);">
      <div class="card-title" style="margin-bottom:4px;">
        <span>📁 Analyses Directory Reports (${fileCount} Markdown file${fileCount === 1 ? "" : "s"} found)</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button id="rpt-rescan" class="btn btn-sm btn-primary">🔄 Rescan Folder</button>
          <button class="btn btn-sm" data-jump="setup">⚙ Change Folder</button>
        </div>
      </div>
      <div class="kpi-sub">
        ${analDir
          ? `Rendering <code>.md</code> reports live from <code class="mono">${esc(analDir)}</code> and <code class="mono">${esc(analDir)}/reports</code>. Any Markdown report dropped into your Analyses directory or saved by Gemini appears here automatically.`
          : `No Analyses directory configured yet. Open <strong>⚙ Setup &amp; Data</strong> to set your <strong>Analyses Folder</strong> path so reports are loaded and saved directly on disk.`}
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Generate New Report with Gemini</span>
        <span class="kpi-sub">Written directly as Markdown into your Analyses folder</span>
      </div>
      <div class="chips">${templates.map(([lbl, prm]) => `<button class="btn btn-sm" data-ask="${esc(prm)}">✨ ${esc(lbl)}</button>`).join("")}</div>
    </div>

    <div class="reports-layout">
      <div class="card">
        <div class="card-title">
          <span>Reports (${reports.length})</span>
          <input id="rpt-search" class="input" style="width:140px;" placeholder="Filter reports..." value="${esc(state.reportSearch)}" />
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;">
          ${reports.map((r) => `
            <div class="sim-row" style="flex-direction:column;align-items:flex-start;gap:4px;${active?.id === r.id ? "border-color:var(--accent);background:var(--accent-soft);" : ""}" data-select-rpt="${esc(r.id)}">
              <div style="display:flex;width:100%;justify-content:space-between;gap:6px;align-items:flex-start;">
                <strong style="line-height:1.3;">${esc(r.title)}</strong>
                <span class="badge ${r.source === "file" ? "badge-ok" : "badge-muted"}">${esc(r.report_type)}</span>
              </div>
              <div class="kpi-sub">
                ${r.file_name ? `📄 <span class="mono">${esc(r.file_name)}</span> • ` : ""}
                ${esc(r.created_at)}${r.size_bytes ? ` • ${(r.size_bytes / 1024).toFixed(1)} KB` : ""}
              </div>
              <div class="kpi-sub">${esc(r.summary.slice(0, 120))}${r.summary.length > 120 ? "..." : ""}</div>
            </div>`).join("") || `<div class="empty-state">No Markdown reports found in your Analyses directory yet.</div>`}
        </div>
      </div>
      <div class="card">
        ${active ? `
          <div class="card-title" style="flex-wrap:wrap;">
            <div style="min-width:0;flex:1;">
              <div style="font-size:15px;font-weight:700;">${esc(active.title)}</div>
              <div class="kpi-sub">
                ${active.file_name ? `📄 <span class="mono">${esc(active.file_name)}</span> • ` : ""}
                ${esc(active.report_type)} • ${esc(active.created_at)} • ${active.tags.map((tg) => `#${esc(tg)}`).join(" ")}
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${active.file_path ? `<button class="btn btn-sm" data-open-file="${esc(active.file_path)}">Open File ↗</button>` : ""}
              <button class="btn btn-sm btn-primary" data-ask="Based on the report '${active.title}'${active.file_path ? ` (${active.file_path})` : ""}, help me execute the highest-impact action item first.">Discuss with Gemini</button>
            </div>
          </div>
          <div class="report-body" style="padding-top:10px;border-top:1px solid var(--bd-2);max-height:720px;overflow-y:auto;">${renderSimpleMarkdown(active.markdown)}</div>
        ` : `<div class="empty-state">Select a report to view or drop a <code>.md</code> report into your Analyses folder.</div>`}
      </div>
    </div>
  `;
}

function renderOptimizer(): string {
  const d = state.data!;
  let minSave = 0, maxSave = 0;
  for (const l of d.levers) {
    if (state.leverState[l.id]) { minSave += l.min; maxSave += l.max; }
  }
  const baseBurn = d.kpis.core_living;
  return `
    <div class="grid-kpi">
      <div class="card"><div class="kpi-label">Selected Annual Savings</div><div class="kpi-val" style="color:var(--c-success)">${fmt(minSave)} – ${fmt(maxSave)}</div><div class="kpi-sub">Projected annualized savings</div></div>
      <div class="card"><div class="kpi-label">Projected Core Living</div><div class="kpi-val">${fmt(Math.max(0, baseBurn - maxSave))} – ${fmt(Math.max(0, baseBurn - minSave))}</div><div class="kpi-sub">Down from ${fmt(baseBurn)}/yr</div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-title"><span>Savings Simulator</span><button id="sim-ask" class="btn btn-sm btn-primary">Save Plan via Gemini</button></div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${d.levers.map((l) => `<label class="sim-row"><div style="display:flex;align-items:center;gap:8px;"><input type="checkbox" data-lever="${l.id}" ${state.leverState[l.id] ? "checked" : ""} /><span><strong>${esc(l.name)}</strong> <span class="badge badge-muted">${esc(l.group)}</span></span></div><span class="mono" style="color:var(--c-success);font-weight:700;white-space:nowrap;">${l.min === l.max ? fmt(l.min) : `${fmt(l.min)}–${fmt(l.max)}`}</span></label>`).join("") || `<div class="empty-state">No savings levers yet — ask Gemini to generate optimization opportunities.</div>`}
        </div>
      </div>
      ${(d.card_perks || d.amex_perks)?.length ? `<div class="card">
        <div class="card-title"><span>Card Perks Audit</span></div>
        ${(d.card_perks || d.amex_perks).map((p) => {
          const pct = Math.min(100, (p.claimed / Math.max(1, p.allowance)) * 100);
          const col = p.status === "maximized" ? "var(--c-success)" : p.status === "leak" ? "var(--c-danger)" : "var(--c-warn)";
          return `<div class="bar-row"><div class="bar-head"><span><strong>${esc(p.perk)}</strong></span><span class="mono">${fmt(p.claimed, 2)} / ${fmt(p.allowance, 2)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${col}"></div></div><div class="kpi-sub">${esc(p.note)}</div></div>`;
        }).join("")}
      </div>` : `<div class="card"><div class="card-title"><span>AI Optimization Suggestions</span></div><p class="kpi-sub">Click <strong>Save Plan via Gemini</strong> or ask Gemini to audit your card perks, high-fee cards, and duplicate subscriptions.</p></div>`}
    </div>
  `;
}

function renderAlerts(): string {
  const alerts = state.data!.alerts;
  return `<div class="card"><div class="card-title"><span>Action Checklist (${alerts.length} Items — Persisted)</span></div><div style="display:flex;flex-direction:column;gap:9px;">
    ${alerts.map((a) => {
      const done = Boolean(state.doneAlerts[a.id]);
      const sevBadge = a.severity === "critical" ? `<span class="badge badge-danger">CRITICAL • ${esc(a.deadline)}</span>` : a.severity === "high" ? `<span class="badge badge-warn">HIGH • ${esc(a.deadline)}</span>` : `<span class="badge badge-info">ACTION • ${esc(a.deadline)}</span>`;
      return `<div class="alert-card ${a.severity} ${done ? "done" : ""}">
        <input type="checkbox" data-alert="${a.id}" ${done ? "checked" : ""} style="margin-top:3px;" />
        <div style="flex:1;min-width:0;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;align-items:center;"><strong>${esc(a.title)}</strong><div style="display:flex;gap:6px;align-items:center;">${sevBadge}${a.amount ? `<span class="mono"><strong>${fmt(a.amount, 0)}</strong></span>` : ""}</div></div>
          <div class="kpi-sub" style="margin-top:4px;font-size:12px;color:var(--tx-2);">${esc(a.detail)}</div>
          <div style="margin-top:8px;"><button class="btn btn-sm" data-ask="Help me resolve this item: '${a.title}'. ${a.detail}">Ask Gemini</button></div>
        </div>
      </div>`;
    }).join("") || `<div class="empty-state">No open alerts!</div>`}
  </div></div>`;
}

function renderSetup(): string {
  const d = state.data!;
  const w = d.workspace;
  const cs = d.classification_stats;
  const repoUrl = d.meta.github_repo_url || "https://github.com/anujjamwal/household-finance-workbench";
  const issuesUrl = d.meta.github_issues_url || `${repoUrl}/issues/new`;

  return `
    <div class="card" style="border-color:var(--accent);">
      <div class="card-title">
        <span>⚙ Workspace Folders &amp; Statement Reprocessing</span>
        <span class="badge ${d.meta.is_demo ? "badge-warn" : "badge-ok"}">${d.meta.is_demo ? "Demo Dataset Active" : "Local Statements Active"}</span>
      </div>
      <div class="form-grid">
        <div class="field">
          <label>Report Name / Year (stored in <code>Analyses/&lt;name&gt;/</code>)</label>
          <input id="ws-report-name" class="input mono" placeholder="e.g. 2026, 2025, 2026-Annual-Audit" value="${esc(w.active_report_name || d.meta.active_report_name || "")}" />
        </div>
        <div class="field">
          <label>Statements Year Subfolder (under Statements Folder)</label>
          <select id="ws-stmt-year" class="select">
            <option value="" ${!w.statements_year ? "selected" : ""}>Auto-match Report Year${d.meta.effective_statements_year ? ` (${esc(d.meta.effective_statements_year)})` : ""}</option>
            <option value="__root__" ${w.statements_year === "__root__" ? "selected" : ""}>(Use Root Statements Folder Directly)</option>
            ${(d.meta.available_statement_years || []).map((yr) => `<option value="${esc(yr)}" ${w.statements_year === yr ? "selected" : ""}>📅 ${esc(yr)}/</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Statements Root Folder (contains per-year folders like <code>2025/</code>, <code>2026/</code> or CSVs)</label>
          <input id="ws-stmt" class="input mono" placeholder="/Users/you/Documents/Finance/Statements" value="${esc(w.statements_dir || "")}" />
        </div>
        <div class="field">
          <label>Analyses Root Folder (contains one subfolder per annual/named report)</label>
          <input id="ws-anal" class="input mono" placeholder="/Users/you/Documents/Finance/Analyses" value="${esc(w.analyses_dir || "")}" />
        </div>
        <div class="field">
          <label>Config Folder — Shared Cross-Year (optional; defaults to sibling <code>Config/</code>)</label>
          <input id="ws-config" class="input mono" placeholder="/Users/you/Documents/Finance/Config" value="${esc(w.config_dir || "")}" />
        </div>
        <div class="field">
          <label>Display Currency (USD, INR, CAD, EUR, GBP, ...)</label>
          <select id="ws-currency" class="select">
            ${(d.meta.supported_currencies || DEFAULT_CURRENCIES).map((c) => `<option value="${esc(c.code)}" ${(w.currency || d.meta.currency || "USD") === c.code ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Number &amp; Date Locale (e.g. <code>en-IN</code> uses ₹1,25,000 lakhs/crores &amp; DD/MM/YYYY)</label>
          <select id="ws-locale" class="select">
            <option value="" ${!w.locale ? "selected" : ""}>Auto from Currency (${esc(d.meta.locale || "en-US")})</option>
            <option value="en-US" ${w.locale === "en-US" ? "selected" : ""}>en-US — United States ($1,234.56, MM/DD/YYYY)</option>
            <option value="en-IN" ${w.locale === "en-IN" ? "selected" : ""}>en-IN — India (₹1,23,456.78, DD/MM/YYYY)</option>
            <option value="en-CA" ${w.locale === "en-CA" ? "selected" : ""}>en-CA — Canada (CA$1,234.56)</option>
            <option value="fr-CA" ${w.locale === "fr-CA" ? "selected" : ""}>fr-CA — Canada (French)</option>
            <option value="en-GB" ${w.locale === "en-GB" ? "selected" : ""}>en-GB — United Kingdom (£1,234.56, DD/MM/YYYY)</option>
            <option value="de-DE" ${w.locale === "de-DE" ? "selected" : ""}>de-DE — Europe (1.234,56 €)</option>
            <option value="en-AU" ${w.locale === "en-AU" ? "selected" : ""}>en-AU — Australia (A$1,234.56, DD/MM/YYYY)</option>
            <option value="en-SG" ${w.locale === "en-SG" ? "selected" : ""}>en-SG — Singapore (S$1,234.56)</option>
          </select>
        </div>
        <div class="field">
          <label>Home City / Region Keywords (comma-separated, excluded from away-from-home travel)</label>
          <input id="ws-home" class="input" placeholder="SEATTLE, BELLEVUE, WA" value="${esc((w.home_city_keywords || []).join(", "))}" />
        </div>
        <div class="field">
          <label>Home ZIP Codes (comma-separated, keeps local Uber/Lyft rides out of Travel)</label>
          <input id="ws-zips" class="input mono" placeholder="98101, 98102, 98004" value="${esc((w.home_zips || []).join(", "))}" />
        </div>
      </div>
      ${(d.meta.effective_statements_dir || d.meta.analyses_dir || d.meta.config_dir) ? `
      <div style="margin-top:8px;padding:8px 10px;border-radius:7px;background:var(--bg-1);border:1px solid var(--bd-2);font-size:11.5px;color:var(--tx-2);display:flex;flex-wrap:wrap;gap:12px;">
        <span>📂 <strong>Statements:</strong> <code class="mono">${esc(d.meta.effective_statements_dir || w.statements_dir || "(unset)")}</code></span>
        <span>📊 <strong>Report Output:</strong> <code class="mono">${esc(d.meta.analyses_dir || w.analyses_dir || "(unset)")}</code></span>
        <span>🗂️ <strong>Shared Config/:</strong> <code class="mono">${esc(d.meta.config_dir || "(auto sibling Config/)")}</code></span>
      </div>` : ""}
      <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="ws-save" class="btn btn-sm btn-primary">Save Workspace Settings</button>
          <button id="ws-reprocess" class="btn btn-sm btn-success" ${state.reprocessing ? "disabled" : ""}>${state.reprocessing ? "Reprocessing..." : "🔄 Reprocess Statements Now"}</button>
          <button id="ws-toggle-demo" class="btn btn-sm">${w.use_demo_data ? "Switch to Local Dataset" : "Load Synthetic Demo Data"}</button>
        </div>
        ${w.last_reprocessed_at ? `<span class="kpi-sub">Last reprocessed: ${esc(w.last_reprocessed_at.slice(0, 19).replace("T", " "))} (${(w.last_reprocess_files || []).length} CSVs)</span>` : ""}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title"><span>🔌 Connected Plugins (Gmail &amp; Google Drive Backup)</span></div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="padding:10px;border:1px solid var(--bd-2);border-radius:8px;background:var(--bg-1);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;font-size:13px;">
                <input id="ws-gmail" type="checkbox" ${w.enable_gmail ? "checked" : ""} />
                <span>✉️ Gmail Plugin Integration</span>
              </label>
              <button class="btn btn-sm" data-ask="Check list_plugin_accounts to verify if my Gmail plugin is connected. If not, show me how to sign in or add the official Gmail plugin (antigravity-plugins-official/plugin/gmail) so Household Finance can verify receipts, travel bookings, and draft cancellation emails.">Check / Connect Gmail</button>
            </div>
            <div class="kpi-sub" style="margin-top:6px;">Uses the existing Antigravity <strong>Gmail</strong> plugin (read-only search + draft-only cancellations) to unmask cryptic PayPal/Amazon charges, confirm hotel/flight dates, and draft cancellation emails.</div>
          </div>

          <div style="padding:10px;border:1px solid var(--bd-2);border-radius:8px;background:var(--bg-1);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;font-size:13px;">
                <input id="ws-gdrive" type="checkbox" ${w.enable_gdrive_backup ? "checked" : ""} />
                <span>☁️ Google Drive Backup (Optional)</span>
              </label>
              <button class="btn btn-sm btn-primary" data-ask="I want to back up my Household Finance analyses and merchant rules to Google Drive folder '${w.gdrive_backup_folder || "Household Finance Backups"}'. First check if the official Google Drive plugin (antigravity-plugins-official/plugin/gdrive) is installed & signed in; if not, show me its marketplace card so I can add it, otherwise upload my processed dataset, overrides, and Markdown reports from my Analyses folder ('${w.analyses_dir || "plugin data"}').">Backup to Drive</button>
            </div>
            <div class="field" style="margin-top:8px;">
              <label>Google Drive Backup Folder Name</label>
              <input id="ws-gdrive-folder" class="input" value="${esc(w.gdrive_backup_folder || "Household Finance Backups")}" />
            </div>
            <div class="kpi-sub" style="margin-top:4px;">When allowed, backs up your processed <code>audit_dataset.json</code>, <code>user_overrides.json</code>, and saved Markdown reports via the official Google Drive plugin.</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>⚡ Two-Stage Categorization Pipeline</span></div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div class="sim-row" style="cursor:default;">
            <div><strong>Stage 1 — Deterministic Engine &amp; Rules (0 Tokens)</strong><div class="kpi-sub">Vendor unmasking, Regex/Substring merchant rules, card categories &amp; travel clustering</div></div>
            <span class="badge badge-ok">${cs.rule_count + cs.deterministic_count} txns</span>
          </div>
          <div class="sim-row" style="cursor:default;">
            <div><strong>Stage 2 — LLM / Manual Classification Queue</strong><div class="kpi-sub">Cryptic PayPal, checks, and obscure local vendors not matched deterministically</div></div>
            <span class="badge ${cs.unmapped_count > 0 ? "badge-danger" : "badge-ok"}">${cs.unmapped_count} unmapped (${fmt(cs.unmapped_total, 0)})</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
            <button class="btn btn-sm btn-primary" data-ask="Call get_finance_summary(section='unmapped') to inspect all unmapped merchants. ${w.enable_gmail ? "If any merchant is cryptic (like PayPal or Check #), search Gmail receipts to identify it. " : ""}Then save reusable Substring or Regex rules via manage_merchant_mapping(action='batch_save', rules=[...]) so future reprocesses classify them deterministically.">🤖 Classify Unmapped with Gemini</button>
            <button class="btn btn-sm" data-drill-unmapped="1">View Unmapped Txns</button>
          </div>
          ${(d.meta.pending_statement_docs || []).length > 0 ? `
          <div style="margin-top:8px;padding:10px;border-radius:8px;border:1px solid var(--c-warn);background:var(--bg-warn);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>📄 ${(d.meta.pending_statement_docs || []).length} Statement Doc(s) Need Gemini Extraction (PDF / Excel / Unknown Bank)</strong>
              <button class="btn btn-sm btn-primary" data-ask="Call get_finance_summary(section='setup') to inspect pending_statement_docs. For each PDF, Excel, or unknown-format bank statement file, read it directly using read_file, extract every transaction (verifying dates, signs, and statement totals), and save it using manage_workspace(action='import_extracted', source_file=..., account=..., source=..., transactions=[...]).">🤖 Extract Docs with Gemini</button>
            </div>
            <div class="kpi-sub" style="margin-top:4px;color:var(--tx-1);">
              ${(d.meta.pending_statement_docs || []).map((pd) => `<div>• <code class="mono">${esc(pd.file_name)}</code> — ${esc(pd.reason)}</div>`).join("")}
            </div>
          </div>` : `<div class="kpi-sub" style="margin-top:4px;">📄 <strong>Multi-Format LLM Fallback:</strong> Drop any bank <code>.pdf</code>, <code>.xlsx</code>, <code>.ofx</code>/<code>.qfx</code>, or unknown bank <code>.csv</code> into your Statements folder — if deterministic readers cannot parse it, Gemini extracts it once via <code>read_file</code> and caches it for future reprocesses.</div>`}
        </div>

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--bd-2);">
          <div class="card-title" style="margin-bottom:6px;"><span>🐙 Open Source &amp; GitHub Issues</span></div>
          <div class="kpi-sub" style="margin-bottom:8px;">Found a bug, a missing bank CSV parser, or want to suggest a feature? Submit an issue directly on GitHub:</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm" data-open-url="${esc(repoUrl)}">GitHub Repository ↗</button>
            <button class="btn btn-sm btn-danger" data-open-url="${esc(issuesUrl)}">Submit Issue on GitHub ↗</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderModals(): string {
  if (state.cancelModalSub) {
    const s = state.cancelModalSub;
    return `<div class="modal-backdrop" id="modal-bg"><div class="modal-card">
      <div class="card-title" style="margin:0;"><span>Handle Cancellation: ${esc(s.name)}</span><button id="modal-close" class="btn btn-sm">×</button></div>
      <div class="kpi-sub">${esc(s.card)} • <strong>${fmt(s.run_rate_2027, 2)}/yr</strong> • Current: ${subBadge(s.status)}</div>
      <div style="padding:10px;border-radius:8px;background:var(--bg-2);font-size:12px;">
        <div><strong>Audit Flag:</strong> ${esc(s.flag)}</div>
        <div style="margin-top:4px;"><strong>How to Cancel / Pause:</strong> ${esc(s.cancel_method || s.action)}</div>
      </div>
      <div class="field"><label>Cancellation Workflow Status</label>
        <select id="cm-status" class="select">
          ${[
            ["cancel_planned", "Cancel Planned"],
            ["cancel_drafted", "Cancellation Email / Script Drafted"],
            ["paused", "Paused (Preserve Credits)"],
            ["cancelled", "Cancelled ✓ (Savings Realized)"],
            ["audit", "Needs Audit"],
            ["keep", "Keep Active"],
          ].map(([v, l]) => `<option value="${v}" ${s.status === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </div>
      <div class="field"><label>Notes / Confirmation #</label><input id="cm-notes" class="input" placeholder="e.g. Confirmation #12345" value="${esc(s.notes || "")}" /></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;margin-top:4px;">
        <div style="display:flex;gap:6px;">
          ${s.cancel_url ? `<button id="cm-portal" class="btn btn-sm">Open Cancel Portal ↗</button>` : ""}
          <button id="cm-gmail" class="btn btn-sm btn-primary">Draft Cancel Email / Script on Gemini</button>
        </div>
        <button id="cm-save" class="btn btn-sm btn-success">Save Status</button>
      </div>
    </div></div>`;
  }

  if (state.recatModalTxn) {
    const t = state.recatModalTxn;
    const d = state.data!;
    return `<div class="modal-backdrop" id="modal-bg"><div class="modal-card">
      <div class="card-title" style="margin:0;"><span>Edit Expense (<span class="mono">${esc(t.id)}</span>)</span><button id="modal-close" class="btn btn-sm">×</button></div>
      <div style="padding:10px;border-radius:8px;background:var(--bg-2);font-size:12px;">
        <div><strong>${esc(t.canonical_merchant)}</strong> (${fmt(t.amount, 2)} on ${esc(t.date)})</div>
        <div class="kpi-sub">Raw Statement: <span class="mono">${esc(t.raw_merchant)}</span> • ${esc(t.account)}</div>
        ${t.overridden && t.original_category ? `<div class="kpi-sub">Original Auto Category: <strong>${esc(t.original_category)}</strong></div>` : ""}
      </div>
      <div class="field"><label>Clean Merchant Name (for this expense)</label><input id="rc-name" class="input" value="${esc(t.canonical_merchant)}" /></div>
      <div class="field"><label>Tier</label>
        <select id="rc-tier" class="select">${d.facets.tiers.filter((x) => !x.startsWith("0.")).map((x) => `<option value="${esc(x)}" ${t.tier === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
      </div>
      <div class="field"><label>Category (pick existing or type custom below)</label>
        <select id="rc-cat" class="select">${d.facets.categories.map((x) => `<option value="${esc(x)}" ${t.category === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
      </div>
      <div class="field"><label>Or Custom New Category Name</label><input id="rc-custom" class="input" placeholder="Leave blank to use dropdown above" /></div>
      <div class="field"><label>📝 Localized Expense Note (saved in Analyses folder — survives reprocess)</label>
        <textarea id="rc-notes" class="input" rows="2" style="resize:vertical;font-family:inherit;" placeholder="e.g. Work reimbursable, birthday gift, Amazon order item details, split 50/50...">${esc(t.notes || "")}</textarea>
      </div>
      <div class="field"><label>🏷️ Custom Tags (comma-separated, e.g. <code>reimbursable, gift, tax-deductible</code>)</label>
        <input id="rc-tags" class="input mono" placeholder="reimbursable, gift..." value="${esc((t.tags || []).join(", "))}" />
      </div>
      <div class="field"><label>✈ Trip / Travel Intelligence Tag</label>
        <select id="rc-trip" class="select">
          <option value="AUTO">Auto-Detect (${t.trip_name ? `Matched: ${esc(t.trip_name)}` : "At Home"})</option>
          <option value="NONE">🏠 Force At Home (Exclude from Travel)</option>
          ${(d.travel_intel?.trips || []).map((tr) => `<option value="${esc(tr.id)}" ${t.trip_id === tr.id ? "selected" : ""}>✈ ${esc(tr.name)} (${tr.start_date})</option>`).join("")}
        </select>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
        <input id="rc-all" type="checkbox" />
        <span>Also apply category to <strong>ALL</strong> purchases matching "${esc(t.raw_merchant)}" (creates Merchant Rule)</span>
      </label>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        ${t.overridden || t.notes ? `<button id="rc-reset" class="btn btn-danger btn-sm">Reset Override</button>` : `<span></span>`}
        <button id="rc-save" class="btn btn-primary btn-sm">Save Expense &amp; Recalculate</button>
      </div>
    </div></div>`;
  }
  return "";
}

function renderMain() {
  const main = document.getElementById("main-content");
  const modalRoot = document.getElementById("modal-root");
  if (!main || !state.data) return;
  if (state.tab === "overview") main.innerHTML = renderOverview();
  else if (state.tab === "spending") main.innerHTML = renderSpending();
  else if (state.tab === "trips") main.innerHTML = renderTrips();
  else if (state.tab === "subscriptions") main.innerHTML = renderSubscriptions();
  else if (state.tab === "transactions") main.innerHTML = renderTransactions();
  else if (state.tab === "merchants") main.innerHTML = renderMerchants();
  else if (state.tab === "reports") main.innerHTML = renderReports();
  else if (state.tab === "optimizer") main.innerHTML = renderOptimizer();
  else if (state.tab === "alerts") main.innerHTML = renderAlerts();
  else if (state.tab === "setup") main.innerHTML = renderSetup();
  if (modalRoot) modalRoot.innerHTML = renderModals();
  bindMainEvents();
}

function renderAll() {
  const root = document.getElementById("root");
  if (!root) return;
  if (!state.data) { root.innerHTML = `<div class="empty-state">Loading Household Finance Workbench...</div>`; return; }
  const d = state.data;
  const issuesUrl = d.meta.github_issues_url || "https://github.com/anujjamwal/household-finance-workbench/issues/new";
  const tabDefs = [
    ["overview", "Overview"],
    ["spending", "Breakdowns"],
    ["trips", `✈ Trips (${d.travel_intel?.trips_count ?? 0})`],
    ["subscriptions", `Subscriptions (${d.subscriptions.length})`],
    ["transactions", `Purchases (${d.facets.total_transactions.toLocaleString()})`],
    ["merchants", `Rules & Categories (${d.merchant_rules.length})`],
    ["reports", `Reports (${d.llm_reports.length})`],
    ["optimizer", "Optimizer"],
    ["alerts", `Alerts (${d.alerts.length})`],
    ["setup", "⚙ Setup & Data"],
  ];

  root.innerHTML = `
    <div class="app-shell">
      <div class="topbar">
        <div class="brand">
          <div class="brand-icon">${esc(getActiveCurrency().symbol.slice(0, 3))}</div>
          <div>
            <h1>Household Finance Workbench</h1>
            <div class="brand-sub">
              <span>${esc(d.meta.household)} • ${esc(d.meta.period)}</span>
              <span class="badge ${d.meta.is_demo ? "badge-warn" : "badge-ok"}">${d.meta.is_demo ? "Demo Mode" : `${d.meta.itemized_coverage_pct}% Itemized`}</span>
              <span id="ctx-pill"></span>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select id="topbar-currency-select" class="select" title="Display Currency & Locale" style="max-width:110px;">
            ${(d.meta.supported_currencies || DEFAULT_CURRENCIES).map((c) => `<option value="${esc(c.code)}" ${(d.meta.currency || "USD") === c.code ? "selected" : ""}>${esc(c.code)} (${esc(c.symbol)})</option>`).join("")}
          </select>
          ${(d.meta.available_reports || []).length > 0 ? `
            <select id="topbar-report-select" class="select" title="Switch Annual / Named Report Directory">
              ${(d.meta.available_reports || []).map((r) => `<option value="${esc(r.name)}" ${(d.meta.active_report_name || "") === r.name ? "selected" : ""}>📁 ${esc(r.label)}${r.updated_at ? ` (${r.updated_at})` : ""}</option>`).join("")}
              <option value="__new__">+ New Annual Report...</option>
            </select>
          ` : ""}
          <button id="btn-top-reprocess" class="btn btn-sm">🔄 Reprocess</button>
          ${d.meta.report_path ? `<button id="btn-open-report" class="btn btn-sm">Open Report</button>` : ""}
          <button id="btn-github-issue" class="btn btn-sm" data-open-url="${esc(issuesUrl)}">Report Issue ↗</button>
        </div>
      </div>

      <div class="gemini-bar">
        <div class="gemini-input-row">
          <input id="gemini-q" class="gemini-input" placeholder="Q&A with Gemini: ask anything, classify unmapped merchants, create regex rules, draft cancellations, or generate reports..." />
          <button id="gemini-send" class="btn btn-primary">${state.canMessage ? "Ask Gemini" : "Copy Prompt"}</button>
        </div>
        <div class="chips">
          <button class="chip" data-ask="Help me configure Household Finance Workbench: ask for my Statements folder, Analyses folder, home city for Travel Intelligence, and whether to connect Gmail and Google Drive backup.">⚙ Guided Setup</button>
          <button class="chip" data-ask="Call get_finance_summary(section='unmapped') and classify my unmapped/ambiguous merchants using clean Substring or Regex rules via manage_merchant_mapping(action='batch_save').">🤖 Classify Unmapped</button>
          <button class="chip" data-ask="Review all subscriptions queued to cut/cancel via get_finance_summary(section='subscriptions') and save a Cancellation Playbook via manage_workspace(action='save_report').">Cancel Subscriptions</button>
          <button class="chip" data-ask="Build a monthly household budget from get_finance_summary(section='tiers') and save it via manage_workspace(action='save_report').">Build Budget Report</button>
          <button class="chip" data-ask="Analyze my detected trips via get_finance_summary(section='trips') and summarize true trip costs including flights, hotels, rides, and dining.">Analyze Trips</button>
        </div>
      </div>

      <div class="tabs">
        ${tabDefs.map(([k, lbl]) => `<button class="tab ${state.tab === k ? "active" : ""}" data-tab="${k}">${lbl}</button>`).join("")}
      </div>

      <div id="main-content" class="section"></div>
    </div>
    <div id="modal-root"></div>
    <div id="toast" class="toast"></div>
  `;

  document.getElementById("btn-open-report")?.addEventListener("click", openAuditReport);
  document.getElementById("btn-github-issue")?.addEventListener("click", () => openExternalLink(issuesUrl));
  document.getElementById("topbar-currency-select")?.addEventListener("change", async (e) => {
    const currency = (e.target as HTMLSelectElement).value;
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_workspace", {
      action: "configure",
      currency,
      locale: "",
    });
    if (res?.dashboard) {
      showToast(`Switched display currency → ${currency} (${res.dashboard.meta.locale})`);
      applyServerDashboardUpdate(res.dashboard, true);
    }
  });
  document.getElementById("topbar-report-select")?.addEventListener("change", async (e) => {
    const val = (e.target as HTMLSelectElement).value;
    if (val === "__new__") {
      state.tab = "setup";
      renderAll();
      showToast("Enter a new Report Name / Year (e.g. 2027) and click Reprocess");
      return;
    }
    showToast(`Switching report → ${val === "__root__" ? "Root Folder" : val}...`);
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_workspace", {
      action: "configure",
      active_report_name: val,
      use_demo_data: false,
    });
    if (res?.dashboard) {
      state.selectedReportId = "";
      showToast(`Loaded report: ${val === "__root__" ? "Root Folder" : val}`);
      applyServerDashboardUpdate(res.dashboard, false);
    }
  });
  document.getElementById("btn-top-reprocess")?.addEventListener("click", async () => {
    if (!d.workspace.statements_dir) {
      state.tab = "setup";
      renderAll();
      showToast("Set your Statements Folder in Setup first");
      return;
    }
    showToast("Reprocessing statements...");
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_workspace", { action: "reprocess" });
    if (res?.dashboard) { showToast("Statements reprocessed!"); applyServerDashboardUpdate(res.dashboard); }
  });

  const gIn = document.getElementById("gemini-q") as HTMLInputElement | null;
  document.getElementById("gemini-send")?.addEventListener("click", () => {
    if (gIn?.value.trim()) { askGemini(gIn.value.trim()); gIn.value = ""; }
  });
  gIn?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && gIn.value.trim()) { askGemini(gIn.value.trim()); gIn.value = ""; }
  });
  root.querySelectorAll<HTMLElement>("[data-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      state.tab = el.dataset.tab!;
      root.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === el));
      renderMain();
      if (state.tab === "transactions" && !state.txResult) runTxnQuery();
    });
  });
  root.querySelectorAll<HTMLElement>(".chip[data-ask]").forEach((el) => {
    el.addEventListener("click", () => askGemini(el.dataset.ask!));
  });
  renderTopContextBadge();
  renderMain();
}

let searchDebounce: number | null = null;
function bindMainEvents() {
  const main = document.getElementById("main-content");
  if (!main || !state.data) return;

  main.querySelectorAll<HTMLElement>("[data-ask]").forEach((el) => el.addEventListener("click", () => askGemini(el.dataset.ask!)));
  main.querySelectorAll<HTMLElement>("[data-drill]").forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); drillToCategory(el.dataset.drill!); }));
  main.querySelectorAll<HTMLElement>("[data-drill-tag]").forEach((el) => {
    el.addEventListener("click", () => {
      state.tab = "transactions";
      state.txFilters = { ...state.txFilters, search: "", tier: "ALL", category: "ALL", flow: "spend", trip: "ALL", tag: el.dataset.drillTag!, classification_status: "ALL", offset: 0, sort: "amount_desc" };
      renderAll();
      runTxnQuery();
    });
  });
  main.querySelectorAll<HTMLElement>("[data-drill-prefix]").forEach((el) => {
    el.addEventListener("click", () => {
      const pref = el.dataset.drillPrefix!;
      const match = state.data!.facets.categories.find((c) => c.startsWith(pref));
      if (match) drillToCategory(match);
      else { state.tab = "spending"; renderAll(); }
    });
  });
  main.querySelectorAll<HTMLElement>("[data-drill-unmapped]").forEach((el) => el.addEventListener("click", drillToUnmapped));
  main.querySelectorAll<HTMLElement>("[data-drill-m]").forEach((el) => el.addEventListener("click", () => drillToMerchant(el.dataset.drillM!)));
  main.querySelectorAll<HTMLElement>("[data-drill-trip]").forEach((el) => el.addEventListener("click", () => drillToTrip(el.dataset.drillTrip!)));
  main.querySelectorAll<HTMLElement>("[data-jump]").forEach((el) => el.addEventListener("click", () => { state.tab = el.dataset.jump!; renderAll(); }));
  main.querySelectorAll<HTMLElement>("[data-chart]").forEach((el) => el.addEventListener("click", () => { state.chartMode = el.dataset.chart as any; renderMain(); }));
  main.querySelectorAll<HTMLElement>("[data-open-url]").forEach((el) => el.addEventListener("click", () => openExternalLink(el.dataset.openUrl!)));

  // Column Sorting Handlers (all workbench tables + server-side Purchases table + Markdown report tables)
  main.querySelectorAll<HTMLElement>("[data-sort-table]").forEach((th) => {
    th.addEventListener("click", () => {
      const tbl = th.dataset.sortTable as keyof typeof state.tableSort;
      const col = th.dataset.sortCol!;
      const cur = state.tableSort[tbl];
      if (!cur) return;
      if (cur.col === col) cur.dir = cur.dir === "asc" ? "desc" : "asc";
      else {
        cur.col = col;
        cur.dir = ["name", "start_date", "status", "flag", "canonical_name", "category", "raw_merchant", "vendor", "primary_category"].includes(col) ? "asc" : "desc";
      }
      renderMain();
    });
  });

  // View toggles for Expenses (Transactions vs By Vendor) & Breakdowns (Categories vs By Vendor)
  main.querySelectorAll<HTMLElement>("[data-tx-view]").forEach((el) => {
    el.addEventListener("click", () => {
      state.txViewMode = el.dataset.txView as "list" | "vendors";
      renderMain();
      if (!state.txResult) runTxnQuery();
    });
  });
  main.querySelectorAll<HTMLElement>("[data-spending-view]").forEach((el) => {
    el.addEventListener("click", () => {
      state.spendingViewMode = el.dataset.spendingView as "categories" | "vendors";
      renderMain();
      if (state.spendingViewMode === "vendors" && !state.txResult) runTxnQuery();
    });
  });
  main.querySelectorAll<HTMLElement>("[data-ecom-vendor]").forEach((el) => {
    el.addEventListener("click", () => {
      state.selectedEcomId = el.dataset.ecomVendor || "ALL";
      renderMain();
    });
  });
  main.querySelectorAll<HTMLElement>("[data-drill-vendor]").forEach((el) => {
    el.addEventListener("click", () => {
      state.tab = "transactions";
      state.txViewMode = "list";
      state.txFilters = { ...state.txFilters, search: el.dataset.drillVendor!, offset: 0 };
      renderAll();
      runTxnQuery();
    });
  });

  main.querySelectorAll<HTMLElement>("[data-tx-sort-col]").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.txSortCol!;
      const cur = state.txFilters.sort;
      const defaultDir = col === "date" || col === "amount" ? "desc" : "asc";
      if (cur === `${col}_desc`) state.txFilters.sort = `${col}_asc`;
      else if (cur === `${col}_asc`) state.txFilters.sort = `${col}_desc`;
      else state.txFilters.sort = `${col}_${defaultDir}`;
      state.txFilters.offset = 0;
      runTxnQuery();
    });
  });

  // Enable click-to-sort on Markdown report tables too
  main.querySelectorAll<HTMLTableElement>(".report-body table").forEach((tbl) => {
    const ths = Array.from(tbl.querySelectorAll("thead th"));
    ths.forEach((th, colIdx) => {
      th.classList.add("th-sort");
      th.title = "Click to sort column";
      th.addEventListener("click", () => {
        const tbody = tbl.querySelector("tbody");
        if (!tbody) return;
        const nextDir = th.dataset.dir === "asc" ? "desc" : "asc";
        ths.forEach((h) => { h.removeAttribute("data-dir"); h.classList.remove("active"); });
        th.dataset.dir = nextDir;
        th.classList.add("active");
        const rows = Array.from(tbody.querySelectorAll("tr"));
        const parseCell = (td: Element | undefined) => {
          const txt = (td?.textContent || "").trim();
          const numStr = txt
            .replace(/^(CA\$|C\$|US\$|A\$|S\$|Rs\.?|INR|CAD|USD|EUR|GBP|AED)\s*/i, "")
            .replace(/[₹$€£¥,%+\s]/g, "")
            .replace(/^\((.+)\)$/, "-$1");
          if (/^-?\d+(\.\d+)?$/.test(numStr)) return Number(numStr);
          return txt.toLowerCase();
        };
        const factor = nextDir === "asc" ? 1 : -1;
        rows.sort((a, b) => {
          const va = parseCell(a.children[colIdx]);
          const vb = parseCell(b.children[colIdx]);
          if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
          return String(va).localeCompare(String(vb), undefined, { numeric: true }) * factor;
        });
        rows.forEach((r) => tbody.appendChild(r));
      });
    });
  });

  // Travel Intelligence events
  const handleToggleRollup = async () => {
    const res = await callTool<{ rollup_mode: boolean; dashboard: DashboardPayload }>("manage_trips", { action: "toggle_rollup" });
    if (res?.dashboard) {
      showToast(res.rollup_mode ? "Travel Rollup ON: In-trip food & rides moved to Travel" : "Travel Rollup OFF: Base categories restored (Trip tags kept)");
      applyServerDashboardUpdate(res.dashboard);
    }
  };
  document.getElementById("ti-toggle")?.addEventListener("click", handleToggleRollup);
  document.getElementById("ti-toggle-spending")?.addEventListener("click", handleToggleRollup);
  document.getElementById("ti-toggle-overview")?.addEventListener("click", handleToggleRollup);
  document.getElementById("trip-add-open")?.addEventListener("click", () => { state.editingTrip = null; state.showTripForm = !state.showTripForm; renderMain(); });
  document.getElementById("trip-form-close")?.addEventListener("click", () => { state.showTripForm = false; state.editingTrip = null; renderMain(); });
  document.getElementById("tr-save")?.addEventListener("click", async () => {
    const name = (document.getElementById("tr-name") as HTMLInputElement)?.value.trim();
    const destination = (document.getElementById("tr-dest") as HTMLInputElement)?.value.trim();
    const start_date = (document.getElementById("tr-start") as HTMLInputElement)?.value.trim();
    const end_date = (document.getElementById("tr-end") as HTMLInputElement)?.value.trim();
    const locRaw = (document.getElementById("tr-loc") as HTMLInputElement)?.value || "";
    const bookRaw = (document.getElementById("tr-book") as HTMLInputElement)?.value || "";
    const notes = (document.getElementById("tr-notes") as HTMLInputElement)?.value.trim() || "";
    if (!name || !start_date || !end_date) { showToast("Enter trip name, start date, and end date"); return; }
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_trips", {
      action: "save_trip",
      id: state.editingTrip?.id,
      name,
      destination,
      start_date,
      end_date,
      location_keywords: locRaw.split(",").map((x) => x.trim()).filter(Boolean),
      booking_keywords: bookRaw.split(",").map((x) => x.trim()).filter(Boolean),
      notes,
    });
    if (res?.dashboard) { state.showTripForm = false; state.editingTrip = null; showToast(`Saved trip "${name}"`); applyServerDashboardUpdate(res.dashboard); }
  });
  main.querySelectorAll<HTMLElement>("[data-edit-trip]").forEach((el) => {
    el.addEventListener("click", () => {
      state.editingTrip = state.data!.travel_intel?.trips.find((t) => t.id === el.dataset.editTrip) || null;
      state.showTripForm = true;
      renderMain();
    });
  });
  main.querySelectorAll<HTMLElement>("[data-del-trip]").forEach((el) => {
    el.addEventListener("click", async () => {
      const res = await callTool<{ dashboard: DashboardPayload }>("manage_trips", { action: "delete_trip", id: el.dataset.delTrip! });
      if (res?.dashboard) { showToast("Deleted trip"); applyServerDashboardUpdate(res.dashboard); }
    });
  });

  document.getElementById("btn-customize-cats")?.addEventListener("click", () => {
    state.tab = "merchants";
    state.merchantSubTab = "categories";
    renderAll();
  });

  // Setup & Reprocess events
  document.getElementById("ws-save")?.addEventListener("click", async () => {
    const statements_dir = (document.getElementById("ws-stmt") as HTMLInputElement)?.value.trim() || "";
    const analyses_dir = (document.getElementById("ws-anal") as HTMLInputElement)?.value.trim() || "";
    const config_dir = (document.getElementById("ws-config") as HTMLInputElement)?.value.trim() || "";
    const active_report_name = (document.getElementById("ws-report-name") as HTMLInputElement)?.value.trim() || "";
    const statements_year = (document.getElementById("ws-stmt-year") as HTMLSelectElement)?.value || "";
    const currency = (document.getElementById("ws-currency") as HTMLSelectElement)?.value || "USD";
    const locale = (document.getElementById("ws-locale") as HTMLSelectElement)?.value ?? "";
    const home_city_keywords = ((document.getElementById("ws-home") as HTMLInputElement)?.value || "").split(",").map((x) => x.trim()).filter(Boolean);
    const home_zips = ((document.getElementById("ws-zips") as HTMLInputElement)?.value || "").split(",").map((x) => x.trim()).filter(Boolean);
    const enable_gmail = Boolean((document.getElementById("ws-gmail") as HTMLInputElement)?.checked);
    const enable_gdrive_backup = Boolean((document.getElementById("ws-gdrive") as HTMLInputElement)?.checked);
    const gdrive_backup_folder = (document.getElementById("ws-gdrive-folder") as HTMLInputElement)?.value.trim() || "Household Finance Backups";
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_workspace", {
      action: "configure", statements_dir, analyses_dir, config_dir, active_report_name, statements_year, currency, locale, home_city_keywords, home_zips, enable_gmail, enable_gdrive_backup, gdrive_backup_folder,
    });
    if (res?.dashboard) { showToast(`Workspace settings saved (${currency})!`); applyServerDashboardUpdate(res.dashboard); }
  });
  document.getElementById("ws-reprocess")?.addEventListener("click", async () => {
    const statements_dir = (document.getElementById("ws-stmt") as HTMLInputElement)?.value.trim() || "";
    const analyses_dir = (document.getElementById("ws-anal") as HTMLInputElement)?.value.trim() || "";
    const config_dir = (document.getElementById("ws-config") as HTMLInputElement)?.value.trim() || "";
    const active_report_name = (document.getElementById("ws-report-name") as HTMLInputElement)?.value.trim() || "";
    const statements_year = (document.getElementById("ws-stmt-year") as HTMLSelectElement)?.value || "";
    const currency = (document.getElementById("ws-currency") as HTMLSelectElement)?.value || "USD";
    const locale = (document.getElementById("ws-locale") as HTMLSelectElement)?.value ?? "";
    if (!statements_dir) { showToast("Enter your Statements Folder path first"); return; }
    state.reprocessing = true;
    renderMain();
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_workspace", { action: "reprocess", statements_dir, analyses_dir, config_dir, active_report_name, statements_year, currency, locale });
    state.reprocessing = false;
    if (res?.dashboard) { showToast(`Reprocessed${active_report_name ? ` (${active_report_name})` : ""} using Config/ rules!`); applyServerDashboardUpdate(res.dashboard, false); }
    else renderMain();
  });
  document.getElementById("ws-toggle-demo")?.addEventListener("click", async () => {
    const nextDemo = !state.data!.workspace.use_demo_data;
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_workspace", { action: "configure", use_demo_data: nextDemo });
    if (res?.dashboard) { showToast(nextDemo ? "Switched to Synthetic Demo Data" : "Switched to Local Dataset"); applyServerDashboardUpdate(res.dashboard); }
  });

  // Subscriptions events
  main.querySelectorAll<HTMLElement>("[data-subfilter]").forEach((el) => el.addEventListener("click", () => { state.subFilter = el.dataset.subfilter!; renderMain(); }));
  const subSearch = document.getElementById("sub-search") as HTMLInputElement | null;
  subSearch?.addEventListener("input", () => {
    state.subSearch = subSearch.value;
    renderMain();
    const again = document.getElementById("sub-search") as HTMLInputElement | null;
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });
  document.getElementById("sub-add-open")?.addEventListener("click", () => { state.showAddSub = !state.showAddSub; renderMain(); });
  document.getElementById("sub-add-close")?.addEventListener("click", () => { state.showAddSub = false; renderMain(); });
  document.getElementById("ns-save")?.addEventListener("click", async () => {
    const name = (document.getElementById("ns-name") as HTMLInputElement)?.value.trim();
    const card = (document.getElementById("ns-card") as HTMLInputElement)?.value.trim() || "Unknown Card";
    const cost = Number((document.getElementById("ns-cost") as HTMLInputElement)?.value || 0);
    const cat = (document.getElementById("ns-cat") as HTMLInputElement)?.value.trim() || "Subscriptions";
    const status = (document.getElementById("ns-status") as HTMLSelectElement)?.value || "audit";
    const url = (document.getElementById("ns-url") as HTMLInputElement)?.value.trim() || "";
    if (!name) { showToast("Enter a subscription name"); return; }
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_subscription", { action: "add", name, card, run_rate_2027: cost, category: cat, status, cancel_url: url });
    if (res?.dashboard) { state.showAddSub = false; showToast(`Added ${name}`); applyServerDashboardUpdate(res.dashboard); }
  });
  main.querySelectorAll<HTMLElement>("[data-cancel-sub]").forEach((el) => {
    el.addEventListener("click", () => { state.cancelModalSub = state.data!.subscriptions.find((s) => s.id === el.dataset.cancelSub) || null; renderMain(); });
  });
  main.querySelectorAll<HTMLElement>("[data-sub-status]").forEach((el) => {
    el.addEventListener("click", async () => {
      const [sub_id, status] = el.dataset.subStatus!.split(":");
      const res = await callTool<{ dashboard: DashboardPayload }>("manage_subscription", { action: "update_status", sub_id, status });
      if (res?.dashboard) { showToast(`Updated → ${status}`); applyServerDashboardUpdate(res.dashboard); }
    });
  });

  // Transactions events
  const txSearch = document.getElementById("tx-search") as HTMLInputElement | null;
  txSearch?.addEventListener("input", () => {
    state.txFilters.search = txSearch.value;
    state.txFilters.offset = 0;
    if (searchDebounce) window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => runTxnQuery(), 180);
  });
  const bindSel = (id: string, key: keyof typeof state.txFilters) => {
    const el = document.getElementById(id) as HTMLSelectElement | null;
    el?.addEventListener("change", () => { (state.txFilters as any)[key] = el.value; state.txFilters.offset = 0; runTxnQuery(); });
  };
  bindSel("tx-flow", "flow"); bindSel("tx-source", "source"); bindSel("tx-who", "who"); bindSel("tx-month", "month");
  bindSel("tx-cat", "category"); bindSel("tx-trip", "trip"); bindSel("tx-tag", "tag"); bindSel("tx-cls", "classification_status"); bindSel("tx-sort", "sort");
  document.getElementById("tx-reset")?.addEventListener("click", () => {
    state.txFilters = { search: "", tier: "ALL", category: "ALL", source: "ALL", who: "ALL", month: "ALL", flow: "spend", trip: "ALL", tag: "ALL", classification_status: "ALL", sort: "date_desc", offset: 0, limit: 80 };
    runTxnQuery();
  });
  document.getElementById("tx-prev")?.addEventListener("click", () => { state.txFilters.offset = Math.max(0, state.txFilters.offset - state.txFilters.limit); runTxnQuery(); });
  document.getElementById("tx-next")?.addEventListener("click", () => { state.txFilters.offset += state.txFilters.limit; runTxnQuery(); });
  document.getElementById("tx-attach")?.addEventListener("click", () => {
    const res = state.txResult || state.data!.initialTransactions;
    const f = state.txFilters;
    const desc = `search="${f.search}", cat="${f.category}", source="${f.source}", month="${f.month}", trip="${f.trip}", tag="${f.tag}"`;
    const body = [`Filtered Transactions (${res.total_count} rows, Net ${fmt(res.total_amount, 2)}):`, desc, ...res.transactions.slice(0, 20).map((t) => `${t.date} | ${t.account} | ${t.canonical_merchant} | ${t.category} | ${fmt(t.amount, 2)}`)].join("\n");
    attachContextToGemini(`Finance Slice (${res.total_count} txns, ${fmt(res.total_amount, 0)})`, desc, body);
  });
  document.getElementById("tx-ask")?.addEventListener("click", () => {
    const res = state.txResult || state.data!.initialTransactions;
    const f = state.txFilters;
    askGemini(`Analyze these ${res.total_count} filtered transactions totaling ${fmt(res.total_amount, 2)} (filters: search="${f.search}", category="${f.category}", trip="${f.trip}", tag="${f.tag}"). Top merchants: ${res.top_merchants.slice(0, 6).map((m) => `${m.merchant} (${m.count}x, ${fmt(m.total, 2)})`).join(", ")}.`);
  });
  main.querySelectorAll<HTMLElement>("[data-recat-id]").forEach((el) => {
    el.addEventListener("click", () => {
      const list = (state.txResult || state.data!.initialTransactions).transactions;
      state.recatModalTxn = list.find((t) => t.id === el.dataset.recatId) || null;
      renderMain();
    });
  });

  // Merchant Mapping & Categories Config events (Config/merchant_rules.json + Config/categories.json)
  main.querySelectorAll<HTMLElement>("[data-mr-subtab]").forEach((el) => {
    el.addEventListener("click", () => { state.merchantSubTab = el.dataset.mrSubtab as "rules" | "categories"; renderMain(); });
  });
  document.getElementById("cat-clear")?.addEventListener("click", () => { state.editingCategory = null; renderMain(); });
  document.getElementById("cat-save")?.addEventListener("click", async () => {
    const name = (document.getElementById("cat-name") as HTMLInputElement)?.value.trim();
    const tier = (document.getElementById("cat-tier") as HTMLSelectElement)?.value || getCoreTierName(state.data!);
    const icon = (document.getElementById("cat-icon") as HTMLInputElement)?.value.trim() || "🏷️";
    const color = (document.getElementById("cat-color") as HTMLInputElement)?.value.trim() || "#3b82f6";
    const tags = ((document.getElementById("cat-tags") as HTMLInputElement)?.value || "").split(",").map((x) => x.trim()).filter(Boolean);
    const subsRaw = ((document.getElementById("cat-subs") as HTMLTextAreaElement)?.value || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const sublevels = subsRaw.map((line) => {
      const [sName, sTagsRaw] = line.split("|");
      const sTags = (sTagsRaw || "").split(",").map((x) => x.trim()).filter(Boolean);
      const existingSub = state.editingCategory?.sublevels?.find((x) => x.name.toLowerCase() === (sName || "").trim().toLowerCase());
      return {
        id: existingSub?.id,
        name: (sName || "").trim(),
        full_name: existingSub?.full_name,
        tags: sTags,
        aliases: existingSub?.aliases,
      };
    }).filter((s) => s.name);
    if (!name) { showToast("Enter a parent category name"); return; }
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_merchant_mapping", {
      action: "save_category",
      category_id: state.editingCategory?.id,
      name,
      tier,
      icon,
      color,
      tags,
      sublevels,
    });
    if (res?.dashboard) { state.editingCategory = null; showToast(`Saved category "${name}" to Config/categories.json`); applyServerDashboardUpdate(res.dashboard); }
  });
  main.querySelectorAll<HTMLElement>("[data-edit-cat]").forEach((el) => {
    el.addEventListener("click", () => {
      state.editingCategory = (state.data!.categories_config || []).find((c) => c.id === el.dataset.editCat) || null;
      renderMain();
    });
  });
  main.querySelectorAll<HTMLElement>("[data-del-cat]").forEach((el) => {
    el.addEventListener("click", async () => {
      const res = await callTool<{ dashboard: DashboardPayload }>("manage_merchant_mapping", { action: "delete_category", category_id: el.dataset.delCat! });
      if (res?.dashboard) { showToast("Deleted category from Config/categories.json"); applyServerDashboardUpdate(res.dashboard); }
    });
  });

  main.querySelectorAll<HTMLElement>("[data-mlist]").forEach((el) => el.addEventListener("click", () => { state.merchantListMode = el.dataset.mlist as any; renderMain(); }));
  const mrSearch = document.getElementById("mr-search") as HTMLInputElement | null;
  mrSearch?.addEventListener("input", () => {
    state.merchantSearch = mrSearch.value;
    renderMain();
    const again = document.getElementById("mr-search") as HTMLInputElement | null;
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });
  document.getElementById("mr-clear")?.addEventListener("click", () => { state.editingRule = null; renderMain(); });
  document.getElementById("mr-save")?.addEventListener("click", async () => {
    const match_mode = ((document.getElementById("mr-mode") as HTMLSelectElement)?.value || "substring") as "substring" | "regex";
    const pattern = (document.getElementById("mr-pat") as HTMLInputElement)?.value.trim();
    const canonical_name = (document.getElementById("mr-name") as HTMLInputElement)?.value.trim();
    const tier = (document.getElementById("mr-tier") as HTMLSelectElement)?.value || "";
    const category = (document.getElementById("mr-cat") as HTMLSelectElement)?.value || "";
    const tags = ((document.getElementById("mr-tags") as HTMLInputElement)?.value || "").split(",").map((x) => x.trim()).filter(Boolean);
    const notes = (document.getElementById("mr-notes") as HTMLInputElement)?.value.trim() || "";
    const is_subscription = Boolean((document.getElementById("mr-sub") as HTMLInputElement)?.checked);
    if (!pattern || !canonical_name) { showToast("Enter both pattern and clean merchant name"); return; }
    const res = await callTool<{ dashboard: DashboardPayload }>("manage_merchant_mapping", { action: "save", id: state.editingRule?.id, match_mode, pattern, canonical_name, tier, category, tags, notes, is_subscription });
    if (res?.dashboard) { state.editingRule = null; showToast(`Saved ${match_mode} rule → ${canonical_name} in Config/`); applyServerDashboardUpdate(res.dashboard); }
  });
  main.querySelectorAll<HTMLElement>("[data-edit-rule]").forEach((el) => {
    el.addEventListener("click", () => { state.editingRule = state.data!.merchant_rules.find((r) => r.id === el.dataset.editRule) || null; renderMain(); });
  });
  main.querySelectorAll<HTMLElement>("[data-del-rule]").forEach((el) => {
    el.addEventListener("click", async () => {
      const res = await callTool<{ dashboard: DashboardPayload }>("manage_merchant_mapping", { action: "delete", id: el.dataset.delRule! });
      if (res?.dashboard) { showToast("Deleted merchant rule"); applyServerDashboardUpdate(res.dashboard); }
    });
  });
  main.querySelectorAll<HTMLElement>("[data-prefill-raw]").forEach((el) => {
    el.addEventListener("click", () => {
      const raw = state.data!.top_merchants.find((m) => m.raw_merchant === el.dataset.prefillRaw);
      if (raw) { state.editingRule = { pattern: raw.raw_merchant, match_mode: "substring", canonical_name: raw.canonical_merchant, tier: raw.tier, category: raw.category, is_subscription: false, notes: "" }; renderMain(); }
    });
  });
  main.querySelectorAll<HTMLElement>("[data-prefill-unmapped]").forEach((el) => {
    el.addEventListener("click", () => {
      const u = state.data!.unmapped_merchants.find((m) => m.raw_merchant === el.dataset.prefillUnmapped);
      if (u) {
        state.editingRule = {
          pattern: u.raw_merchant,
          match_mode: "substring",
          canonical_name: u.unmasked_merchant,
          tier: getCoreTierName(state.data!),
          category: state.data!.facets.categories[0] || "",
          is_subscription: false,
          notes: "",
        };
        renderMain();
      }
    });
  });

  // Reports, Optimizer, Alerts
  main.querySelectorAll<HTMLElement>("[data-select-rpt]").forEach((el) => el.addEventListener("click", () => { state.selectedReportId = el.dataset.selectRpt!; renderMain(); }));
  const rptSearch = document.getElementById("rpt-search") as HTMLInputElement | null;
  rptSearch?.addEventListener("input", () => {
    state.reportSearch = rptSearch.value;
    renderMain();
    const again = document.getElementById("rpt-search") as HTMLInputElement | null;
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });
  document.getElementById("rpt-rescan")?.addEventListener("click", async () => {
    const res = await callTool<DashboardPayload>("open_finance_dashboard", { tab: "reports" });
    if (res?.kpis) { showToast(`Rescanned Analyses directory (${res.llm_reports.length} reports)`); applyServerDashboardUpdate(res); }
  });
  main.querySelectorAll<HTMLElement>("[data-open-file]").forEach((el) => {
    el.addEventListener("click", () => openFileInPane(el.dataset.openFile!));
  });
  main.querySelectorAll<HTMLInputElement>("[data-lever]").forEach((el) => el.addEventListener("change", () => { state.leverState[el.dataset.lever!] = el.checked; renderMain(); }));
  document.getElementById("sim-ask")?.addEventListener("click", () => {
    const picked = state.data!.levers.filter((l) => state.leverState[l.id]);
    const minS = picked.reduce((a, l) => a + l.min, 0);
    const maxS = picked.reduce((a, l) => a + l.max, 0);
    askGemini(`Create an execution plan for these ${picked.length} savings levers (${fmt(minS)}–${fmt(maxS)}/yr): ${picked.map((l) => l.name).join("; ")}. Save it via manage_workspace(action='save_report').`);
  });
  main.querySelectorAll<HTMLInputElement>("[data-alert]").forEach((el) => {
    el.addEventListener("change", async () => {
      state.doneAlerts[el.dataset.alert!] = el.checked;
      renderMain();
      await callTool("manage_subscription", { action: "toggle_alert", alert_id: el.dataset.alert!, done: el.checked });
    });
  });

  // Modals
  const modalBg = document.getElementById("modal-bg");
  document.getElementById("modal-close")?.addEventListener("click", () => { state.cancelModalSub = null; state.recatModalTxn = null; renderMain(); });
  modalBg?.addEventListener("click", (e) => { if (e.target === modalBg) { state.cancelModalSub = null; state.recatModalTxn = null; renderMain(); } });

  if (state.cancelModalSub) {
    const s = state.cancelModalSub;
    document.getElementById("cm-portal")?.addEventListener("click", () => openExternalLink(s.cancel_url || ""));
    document.getElementById("cm-gmail")?.addEventListener("click", async () => {
      const res = await callTool<{ dashboard: DashboardPayload }>("manage_subscription", { action: "update_status", sub_id: s.id, status: "cancel_drafted" });
      state.cancelModalSub = null;
      if (res?.dashboard) applyServerDashboardUpdate(res.dashboard);
      else renderMain();
      askGemini(`Help me cancel or pause '${s.name}' (${s.card}, ${fmt(s.run_rate_2027, 2)}/yr). Method: ${s.cancel_method}. If it can be cancelled by email and Gmail is connected, draft the cancellation email (do not send without my review); otherwise give me the exact portal/call script.`);
    });
    document.getElementById("cm-save")?.addEventListener("click", async () => {
      const status = (document.getElementById("cm-status") as HTMLSelectElement).value;
      const notes = (document.getElementById("cm-notes") as HTMLInputElement).value.trim();
      const res = await callTool<{ dashboard: DashboardPayload }>("manage_subscription", { action: "update_status", sub_id: s.id, status, notes });
      state.cancelModalSub = null;
      if (res?.dashboard) { showToast(`Saved ${s.name} → ${status}`); applyServerDashboardUpdate(res.dashboard); }
      else renderMain();
    });
  }

  if (state.recatModalTxn) {
    const t = state.recatModalTxn;
    document.getElementById("rc-reset")?.addEventListener("click", async () => {
      const res = await callTool<{ dashboard: DashboardPayload }>("recategorize_transaction", { tx_id: t.id, reset: true });
      state.recatModalTxn = null;
      if (res?.dashboard) { showToast(`Reset ${t.id} to automatic classification`); applyServerDashboardUpdate(res.dashboard); }
      else renderMain();
    });
    document.getElementById("rc-save")?.addEventListener("click", async () => {
      const canonical_merchant = (document.getElementById("rc-name") as HTMLInputElement).value.trim();
      const tier = (document.getElementById("rc-tier") as HTMLSelectElement).value;
      const customCat = (document.getElementById("rc-custom") as HTMLInputElement).value.trim();
      const category = customCat || (document.getElementById("rc-cat") as HTMLSelectElement).value;
      const notes = (document.getElementById("rc-notes") as HTMLTextAreaElement)?.value ?? "";
      const tags = ((document.getElementById("rc-tags") as HTMLInputElement)?.value || "").split(",").map((x) => x.trim()).filter(Boolean);
      const trip_id = (document.getElementById("rc-trip") as HTMLSelectElement)?.value;
      const apply_to_merchant = Boolean((document.getElementById("rc-all") as HTMLInputElement).checked);
      const res = await callTool<{ dashboard: DashboardPayload }>("recategorize_transaction", {
        tx_id: t.id,
        tier,
        category,
        canonical_merchant,
        notes,
        tags,
        apply_to_merchant,
        trip_id,
      });
      state.recatModalTxn = null;
      if (res?.dashboard) { showToast(`Saved ${t.id} → ${category}`); applyServerDashboardUpdate(res.dashboard); }
      else renderMain();
    });
  }
}

function hydrate(payload: DashboardPayload, keepView = false) {
  state.data = payload;
  if (!keepView) {
    if (payload.initialView?.tab) state.tab = payload.initialView.tab;
    if (payload.initialView?.search) state.txFilters.search = payload.initialView.search;
    if (payload.initialView?.category) state.txFilters.category = payload.initialView.category;
    if (payload.initialView?.month) state.txFilters.month = payload.initialView.month;
    if (payload.initialView?.trip) state.txFilters.trip = payload.initialView.trip;
    state.txResult = payload.initialTransactions;
  }
  if (payload.done_alerts) state.doneAlerts = { ...payload.done_alerts };
  for (const l of payload.levers) {
    if (typeof state.leverState[l.id] === "undefined") state.leverState[l.id] = l.default_on;
  }
  renderAll();
}

async function boot() {
  if ((window as any).__DEMO_PREVIEW_PAYLOAD__) {
    state.canMessage = true;
    hydrate((window as any).__DEMO_PREVIEW_PAYLOAD__ as DashboardPayload);
    return;
  }
  app.ontoolresult = (result: any) => {
    if (result?.structuredContent?.kpis) hydrate(result.structuredContent as DashboardPayload);
  };
  app.onhostcontextchanged = (ctx: any) => {
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  };

  await app.connect();
  const caps = app.getHostCapabilities() as any;
  state.canMessage = Boolean(caps?.message);
  state.canContext = Boolean(caps?.updateModelContext);
  state.canServerTools = Boolean(caps?.serverTools);
  state.canOpenLinks = Boolean(caps?.openLinks);

  const ctx = app.getHostContext() as any;
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  window.setTimeout(async () => {
    if (!state.data && state.canServerTools) {
      const res = await callTool<DashboardPayload>("open_finance_dashboard", {});
      if (res?.kpis) hydrate(res);
    }
  }, 350);
}

boot();
