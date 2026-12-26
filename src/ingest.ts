// Deterministic Multi-Bank Statement Ingestion & Reprocessing Engine
// All bank formats, internal payment filters, categories, classifier rules, and subscription
// heuristics are loaded dynamically from config/*.json (overridable in Config/*.json).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  classifyDeterministic,
  compileCancelGuides,
  createClassifier,
  findCancellationGuide,
  unmaskVendor,
} from "./classifier.js";
import {
  buildCategoryLookup,
  formatMoney,
  loadBankFormatsConfig,
  loadCategoriesBundle,
  loadCurrenciesConfig,
  loadMerchantRulesConfig,
  loadSubscriptionsConfig,
  matchesMerchantRule,
  normalizeTagList,
  resolveCurrencyLocale,
} from "./config_store.js";

export interface LocalizedTxOverride {
  tx_id: string;
  tier?: string;
  category?: string;
  canonical_merchant?: string;
  notes?: string;
  tags?: string[];
  trip_id?: string;
  source?: "manual" | "llm";
  updated_at?: string;
}

export function computeStableTxId(input: {
  source: string;
  account: string;
  date: string;
  amount: number;
  merchant: string;
  refId?: string;
  occurrence?: number;
}): string {
  const cents = Math.round((Number(input.amount) || 0) * 100);
  const key = [
    (input.source || "").trim().toUpperCase(),
    (input.account || "").trim().toUpperCase(),
    (input.date || "").trim(),
    String(cents),
    (input.merchant || "").trim().toUpperCase().replace(/\s+/g, " "),
    input.refId ? `REF:${input.refId.trim()}` : `OCC:${input.occurrence ?? 1}`,
  ].join("|");
  const digest = crypto.createHash("sha256").update(key).digest("hex").slice(0, 12);
  return `TX-${digest}`;
}

export interface IngestedTxn {
  id: string;
  ref_id?: string;
  date: string;
  ym: string;
  account: string;
  source: string;
  who: string;
  merchant: string;
  unmasked_merchant: string;
  amex_category?: string;
  passenger?: string;
  uber_zip?: string;
  foreign_spend?: string;
  city_state?: string;
  tags: string[];
  tier: string;
  category: string;
  subcategory: string;
  amount: number;
  flow: "outflow" | "inflow" | "credit";
  classification_source: "rule" | "deterministic" | "llm" | "manual" | "unmapped";
  confidence: "high" | "medium" | "low";
  notes?: string;
  user_override?: {
    tier?: string;
    category?: string;
    canonical_merchant?: string;
    notes?: string;
    trip_id?: string;
    updated_at?: string;
  };
}

// RFC-4180 compliant CSV parser (handles quoted commas & embedded newlines)
export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        // skip
      } else if (ch === "\n") {
        row.push(field);
        if (row.some((c) => c.trim().length > 0)) rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }
  row.push(field);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

const MONTH_ABBR: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeDate(raw: string, locale = "en-US", dayFirstPrefixes: string[] = []): string | null {
  const s = (raw || "").trim();
  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  // DD-Mon-YYYY / DD Mon YYYY (common in Indian & Canadian bank CSVs e.g. 25-Dec-2026)
  m = s.match(/^(\d{1,2})[-\s\/]([A-Za-z]{3,4})[-\s\/](\d{2,4})/);
  if (m && MONTH_ABBR[m[2].toLowerCase()]) {
    const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yr}-${MONTH_ABBR[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`;
  }
  // Numeric slash or hyphen date: MM/DD/YYYY vs DD/MM/YYYY
  m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
    const locLower = locale.toLowerCase();
    const dayFirstLocale = dayFirstPrefixes.some((p) => locLower.startsWith(p.toLowerCase()));
    let mo = a, dy = b;
    if (a > 12 && b <= 12) { dy = a; mo = b; }
    else if (b > 12 && a <= 12) { mo = a; dy = b; }
    else if (dayFirstLocale) { dy = a; mo = b; }
    return `${yr}-${String(mo).padStart(2, "0")}-${String(dy).padStart(2, "0")}`;
  }
  return null;
}

function parseAmount(raw: string, currencyPrefixRx: RegExp): number {
  if (!raw) return 0;
  let s = raw.trim();
  let sign = 1;
  if (/\bDR\b$/i.test(s)) { sign = -1; s = s.replace(/\bDR\b$/i, "").trim(); }
  else if (/\bCR\b$/i.test(s)) { sign = 1; s = s.replace(/\bCR\b$/i, "").trim(); }
  if (s.startsWith("(") && s.endsWith(")")) { sign = -1; s = s.slice(1, -1).trim(); }
  if (s.startsWith("-")) { sign = -1; s = s.slice(1).trim(); }
  else if (s.startsWith("+")) { s = s.slice(1).trim(); }
  s = s.replace(currencyPrefixRx, "").replace(/[₹$€£¥,\s]/g, "");
  if (s.startsWith("-")) { sign = -sign; s = s.slice(1); }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * sign * 100) / 100 : 0;
}

export interface PendingStatementDoc {
  file_path: string;
  file_name: string;
  ext: string;
  reason: string;
  size_bytes: number;
}

export interface LlmExtractedTxnInput {
  date: string;
  merchant: string;
  amount: number;
  flow?: "outflow" | "inflow" | "credit";
  category?: string;
  ref_id?: string;
  notes?: string;
}

export interface LlmExtractedStatement {
  file_name: string;
  file_path?: string;
  account: string;
  source: string;
  who: string;
  extracted_at: string;
  transactions: LlmExtractedTxnInput[];
}

export function loadLlmExtractedStatements(analysesDir?: string): Record<string, LlmExtractedStatement> {
  if (!analysesDir) return {};
  const filePath = path.join(analysesDir, "llm_extracted_statements.json");
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      return parsed?.statements && typeof parsed.statements === "object" ? parsed.statements : {};
    }
  } catch { /* ignore */ }
  return {};
}

export function saveLlmExtractedStatement(analysesDir: string, entry: LlmExtractedStatement): string {
  fs.mkdirSync(analysesDir, { recursive: true });
  const all = loadLlmExtractedStatements(analysesDir);
  all[entry.file_name] = entry;
  const filePath = path.join(analysesDir, "llm_extracted_statements.json");
  fs.writeFileSync(
    filePath,
    JSON.stringify({ schema_version: 1, updated_at: new Date().toISOString(), statements: all }, null, 2),
    "utf8"
  );
  return filePath;
}

export function findStatementFiles(dir: string, configDir = ""): string[] {
  const bankFmt = loadBankFormatsConfig(configDir);
  const allowedExts = new Set(bankFmt.supported_extensions.map((e) => e.toLowerCase()));
  const out: string[] = [];
  if (!dir || !fs.existsSync(dir)) return out;
  const walk = (d: string, depth: number) => {
    if (depth > 3) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name.startsWith(".")) continue;
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full, depth + 1);
      else if (ent.isFile() && allowedExts.has(path.extname(ent.name).toLowerCase())) out.push(full);
    }
  };
  walk(dir, 0);
  return out.sort();
}

function parseOFX(content: string, currencyPrefixRx: RegExp): Array<{ date: string; merchant: string; amount: number; refId: string; isBank: boolean }> {
  const out: Array<{ date: string; merchant: string; amount: number; refId: string; isBank: boolean }> = [];
  const isBank = /<BANKMSGSRSV1>|<STMTRS>/i.test(content);
  const blocks = content.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || content.split(/<STMTTRN>/i).slice(1);
  for (const blk of blocks) {
    const dtMatch = blk.match(/<DTPOSTED>\s*(\d{4})(\d{2})(\d{2})/i);
    const amtMatch = blk.match(/<TRNAMT>\s*([-+]?[0-9.,]+)/i);
    const nameMatch = blk.match(/<NAME>\s*([^<\r\n]+)/i);
    const memoMatch = blk.match(/<MEMO>\s*([^<\r\n]+)/i);
    const fitMatch = blk.match(/<FITID>\s*([^<\r\n]+)/i);
    if (!dtMatch || !amtMatch) continue;
    const date = `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}`;
    const amount = parseAmount(amtMatch[1], currencyPrefixRx);
    const merchant = [nameMatch?.[1]?.trim(), memoMatch?.[1]?.trim()].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    if (!merchant || amount === 0) continue;
    out.push({ date, merchant, amount, refId: (fitMatch?.[1] || "").trim(), isBank });
  }
  return out;
}

export interface IngestSummary {
  files_processed: string[];
  llm_cached_files: string[];
  needs_llm_extraction: PendingStatementDoc[];
  total_transactions: number;
  deterministic_count: number;
  unmapped_count: number;
  trips_detected: number;
  subscriptions_detected: number;
  dataset: any;
}

export function ingestStatementsFolder(
  statementsDir: string,
  analysesDir?: string,
  homeKeywords: string[] = [],
  reportName?: string,
  configDir?: string,
  currency = "USD",
  locale = ""
): IngestSummary {
  const cfgDir = configDir || "";
  const currenciesList = loadCurrenciesConfig(cfgDir);
  const bankFmt = loadBankFormatsConfig(cfgDir);
  const subsCfg = loadSubscriptionsConfig(cfgDir);
  const catsBundle = loadCategoriesBundle(cfgDir);
  const catLookup = buildCategoryLookup(catsBundle);
  const classifier = createClassifier(cfgDir, catLookup);
  const cancelGuides = compileCancelGuides(cfgDir);
  const merchantRules = loadMerchantRulesConfig(cfgDir) || [];

  const { currency: resolvedCur, locale: resolvedLoc } = resolveCurrencyLocale(currency, locale, currenciesList);
  const fmtCur = (n: number) => formatMoney(n, resolvedCur, resolvedLoc, 2, currenciesList);

  // Build compiled config-driven regexes
  const internalPaymentRx = bankFmt.internal_payment_patterns.length
    ? new RegExp(`(${bankFmt.internal_payment_patterns.join("|")})`, "i")
    : /(?!)/;
  const checkingNameRx = bankFmt.checking_filename_patterns.length
    ? new RegExp(bankFmt.checking_filename_patterns.map(escapeRegexLiteral).join("|"), "i")
    : /(?!)/;
  const negPurchaseBankRx = bankFmt.negative_purchase_bank_patterns.length
    ? new RegExp(bankFmt.negative_purchase_bank_patterns.map(escapeRegexLiteral).join("|"), "i")
    : /(?!)/;
  const currencyPrefixRx = bankFmt.currency_strip_prefixes.length
    ? new RegExp(`^(${bankFmt.currency_strip_prefixes.map(escapeRegexLiteral).join("|")})\\s*`, "i")
    : /(?!)/;
  const llmOnlyExts = new Set(bankFmt.llm_only_extensions.map((e) => e.toLowerCase()));
  const annualHintRx = new RegExp(subsCfg.annual_hint_pattern || "ANNUAL|YEARLY|PRIME|FEE", "i");
  const cutHintRx = new RegExp(subsCfg.cut_hint_pattern || "ANNUAL FEE", "i");

  const files = findStatementFiles(statementsDir, cfgDir);
  const llmExtractedCache = loadLlmExtractedStatements(analysesDir);
  if (files.length === 0 && Object.keys(llmExtractedCache).length === 0) {
    throw new Error(
      `No statement files (${bankFmt.supported_extensions.join(", ")}) found in "${statementsDir}". Drop bank or credit card statements into that folder and reprocess.`
    );
  }

  const dedup = new Set<string>();
  const occCounts = new Map<string, number>();
  const txns: IngestedTxn[] = [];
  const filesProcessed: string[] = [];
  const llmCachedFiles: string[] = [];
  const needsLlmExtraction: PendingStatementDoc[] = [];
  let rulesMatchedCount = 0;

  // Preserve any localized category overrides & notes saved in analyses_dir/transaction_overrides.json
  let localizedOverrides: Record<string, LocalizedTxOverride> = {};
  if (analysesDir) {
    const ovFile = path.join(analysesDir, "transaction_overrides.json");
    try {
      if (fs.existsSync(ovFile)) {
        const parsed = JSON.parse(fs.readFileSync(ovFile, "utf8"));
        localizedOverrides = parsed?.overrides || parsed || {};
      }
    } catch { /* ignore unreadable overrides */ }
  }

  const pushProcessedTxn = (item: {
    dateIso: string;
    merchant: string;
    amount: number;
    source: string;
    account: string;
    who: string;
    flow: "outflow" | "inflow" | "credit";
    refId?: string;
    amexCat?: string;
    appleCat?: string;
    passenger?: string;
    uberZip?: string;
    foreignSpend?: string;
    cityState?: string;
    llmCategory?: string;
    llmNotes?: string;
    isLlmExtracted?: boolean;
  }) => {
    const occKey = `${item.source}|${item.account}|${item.dateIso}|${Math.round(item.amount * 100)}|${item.merchant.toUpperCase()}`;
    const occ = (occCounts.get(occKey) || 0) + 1;
    occCounts.set(occKey, occ);
    const stableId = computeStableTxId({
      source: item.source,
      account: item.account,
      date: item.dateIso,
      amount: item.amount,
      merchant: item.merchant,
      refId: item.refId || undefined,
      occurrence: occ,
    });

    const cls = classifyDeterministic(
      {
        raw_merchant: item.merchant,
        amex_category: item.amexCat,
        apple_category: item.appleCat,
        flow: item.flow,
        foreign_spend: item.foreignSpend || undefined,
        uber_zip: item.uberZip || undefined,
        passenger: item.passenger || undefined,
      },
      classifier
    );

    let tier = cls.tier;
    let category = catLookup.normalizeCategory(cls.category);
    let unmaskedName = cls.unmasked_merchant;
    let clsSource: IngestedTxn["classification_source"] = cls.classification_source;
    let confidence: IngestedTxn["confidence"] = cls.confidence;
    const tagSet = new Set<string>(cls.tags);
    if (item.isLlmExtracted) tagSet.add("llm-extracted-doc");

    // If deterministic classifier left it unmapped and LLM extraction provided a category, use it!
    if (clsSource === "unmapped" && item.llmCategory) {
      category = catLookup.normalizeCategory(item.llmCategory);
      tier = catLookup.getTierForCategory(category) || tier;
      clsSource = "llm";
      confidence = "medium";
      tagSet.delete("needs-llm-review");
    }

    // Apply cross-year Config/merchant_rules.json during processing!
    for (const r of merchantRules) {
      if (matchesMerchantRule(r, item.merchant, cls.unmasked_merchant)) {
        if (r.canonical_name) unmaskedName = r.canonical_name;
        if (r.tier) tier = r.tier;
        if (r.category) {
          category = catLookup.normalizeCategory(r.category);
          if (!r.tier) tier = catLookup.getTierForCategory(category) || tier;
          clsSource = "rule";
          confidence = "high";
          tagSet.delete("needs-llm-review");
        }
        for (const rt of normalizeTagList(r.tags)) tagSet.add(rt);
        rulesMatchedCount += 1;
        break;
      }
    }

    // Attach default category + sublevel tags from Config/categories.json
    for (const ct of catLookup.getTagsForCategory(category)) tagSet.add(ct);

    // Apply report-local transaction override & notes if present
    const existingOv = localizedOverrides[stableId];
    if (existingOv?.category) {
      category = catLookup.normalizeCategory(existingOv.category);
      tier = existingOv.tier || catLookup.getTierForCategory(category) || tier;
      clsSource = existingOv.source || "manual";
      confidence = "high";
      tagSet.delete("needs-llm-review");
      for (const ct of catLookup.getTagsForCategory(category)) tagSet.add(ct);
    } else if (existingOv?.tier) {
      tier = existingOv.tier;
    }
    if (existingOv?.tags?.length) {
      for (const lt of normalizeTagList(existingOv.tags)) tagSet.add(lt);
    }

    const noteText = existingOv?.notes || item.llmNotes || "";
    txns.push({
      id: stableId,
      ...(item.refId ? { ref_id: item.refId } : {}),
      date: item.dateIso,
      ym: item.dateIso.slice(0, 7),
      account: item.account,
      source: item.source,
      who: item.who,
      merchant: item.merchant,
      unmasked_merchant: existingOv?.canonical_merchant || unmaskedName,
      ...(item.amexCat ? { amex_category: item.amexCat } : {}),
      ...(item.passenger ? { passenger: item.passenger } : {}),
      ...(item.uberZip ? { uber_zip: item.uberZip } : {}),
      ...(item.foreignSpend ? { foreign_spend: item.foreignSpend } : {}),
      ...(item.cityState ? { city_state: item.cityState } : {}),
      tags: [...tagSet].sort(),
      tier,
      category,
      subcategory: item.amexCat || item.appleCat || category,
      amount: item.amount,
      flow: item.flow,
      classification_source: clsSource,
      confidence,
      ...(noteText ? { notes: noteText } : {}),
      ...(existingOv ? { user_override: { ...existingOv } } : {}),
    });
  };

  const consumedCacheKeys = new Set<string>();
  const ingestCachedLlmEntry = (entry: LlmExtractedStatement) => {
    consumedCacheKeys.add(entry.file_name);
    let added = 0;
    for (const r of entry.transactions || []) {
      const dateIso = normalizeDate(r.date, resolvedLoc, bankFmt.day_first_locale_prefixes);
      const merchant = (r.merchant || "").replace(/\s+/g, " ").trim();
      const amount =
        typeof r.amount === "number"
          ? Math.round(r.amount * 100) / 100
          : parseAmount(String(r.amount || "0"), currencyPrefixRx);
      if (!dateIso || !merchant || amount === 0 || internalPaymentRx.test(merchant)) continue;
      const flow: "outflow" | "inflow" | "credit" = r.flow || (amount < 0 ? "credit" : "outflow");
      const dKey = `LLM|${entry.account}|${dateIso}|${merchant}|${amount}|${r.ref_id || added}`;
      if (dedup.has(dKey)) continue;
      dedup.add(dKey);
      pushProcessedTxn({
        dateIso,
        merchant,
        amount,
        source: entry.source || "CARD",
        account: entry.account || entry.file_name.replace(/\.[^.]+$/, ""),
        who: entry.who || "Household",
        flow,
        refId: r.ref_id,
        llmCategory: r.category,
        llmNotes: r.notes,
        isLlmExtracted: true,
      });
      added++;
    }
    if (added > 0) {
      llmCachedFiles.push(entry.file_name);
      filesProcessed.push(entry.file_name);
    }
    return added;
  };

  for (const filePath of files) {
    const baseName = path.basename(filePath);
    const ext = path.extname(baseName).toLowerCase();
    const sizeBytes = (() => { try { return fs.statSync(filePath).size; } catch { return 0; } })();

    // LLM-only formats (.pdf, .xlsx, .xls, .txt — configurable in config/bank_formats.json)
    if (llmOnlyExts.has(ext)) {
      if (llmExtractedCache[baseName]?.transactions?.length) {
        ingestCachedLlmEntry(llmExtractedCache[baseName]);
      } else {
        needsLlmExtraction.push({
          file_path: filePath,
          file_name: baseName,
          ext,
          size_bytes: sizeBytes,
          reason:
            ext === ".pdf"
              ? "PDF statement — needs Gemini multimodal extraction via read_file + import_extracted"
              : ext === ".xlsx" || ext === ".xls"
                ? "Excel statement — needs Gemini spreadsheet extraction via read_file + import_extracted"
                : "Text/document statement — needs Gemini extraction via read_file + import_extracted",
        });
      }
      continue;
    }

    // Deterministic OFX / QFX / QBO bank statement reader
    if (ext === ".ofx" || ext === ".qfx" || ext === ".qbo") {
      const content = fs.readFileSync(filePath, "utf8");
      const ofxTxns = parseOFX(content, currencyPrefixRx);
      if (ofxTxns.length === 0) {
        if (llmExtractedCache[baseName]?.transactions?.length) ingestCachedLlmEntry(llmExtractedCache[baseName]);
        else
          needsLlmExtraction.push({
            file_path: filePath,
            file_name: baseName,
            ext,
            size_bytes: sizeBytes,
            reason: "OFX/QFX file could not be parsed deterministically — needs Gemini extraction",
          });
        continue;
      }
      for (const ot of ofxTxns) {
        if (internalPaymentRx.test(ot.merchant)) continue;
        const flow: "outflow" | "inflow" | "credit" = ot.isBank
          ? ot.amount >= 0
            ? "inflow"
            : "outflow"
          : ot.amount < 0
            ? "outflow"
            : "credit";
        const normAmt = ot.isBank ? Math.abs(ot.amount) : ot.amount < 0 ? Math.abs(ot.amount) : -ot.amount;
        const dKey = `OFX|${baseName}|${ot.date}|${ot.merchant}|${normAmt}|${ot.refId}`;
        if (dedup.has(dKey)) continue;
        dedup.add(dKey);
        pushProcessedTxn({
          dateIso: ot.date,
          merchant: ot.merchant,
          amount: normAmt,
          source: ot.isBank ? "BANK" : "CARD",
          account: baseName.replace(/\.[^.]+$/, ""),
          who: "Household",
          flow,
          refId: ot.refId || undefined,
        });
      }
      filesProcessed.push(baseName);
      continue;
    }

    // CSV / TSV deterministic readers
    const rawContent = fs.readFileSync(filePath, "utf8");
    const content = ext === ".tsv" ? rawContent.replace(/\t/g, ",") : rawContent;
    const rows = parseCSV(content);
    let parsedFromFile = 0;
    if (rows.length < 2) {
      if (llmExtractedCache[baseName]?.transactions?.length) ingestCachedLlmEntry(llmExtractedCache[baseName]);
      else
        needsLlmExtraction.push({
          file_path: filePath,
          file_name: baseName,
          ext,
          size_bytes: sizeBytes,
          reason: "Unrecognized or empty CSV/TSV format — needs Gemini extraction",
        });
      continue;
    }

    const header = rows[0].map((h) => h.trim());
    const headerLower = header.map((h) => h.toLowerCase());
    const idxOf = (...names: string[]) => {
      for (const n of names) {
        const i = headerLower.indexOf(n.toLowerCase());
        if (i >= 0) return i;
      }
      return -1;
    };

    const isAmex = idxOf("Extended Details") >= 0 && idxOf("Appears On Your Statement As") >= 0;
    const isApple = idxOf("Transaction Date") >= 0 && idxOf("Clearing Date") >= 0 && idxOf("Purchased By") >= 0;
    const isHeaderless3Col = !normalizeDate(rows[0][0], resolvedLoc, bankFmt.day_first_locale_prefixes)
      ? false
      : rows[0].length >= 3 && !isNaN(parseAmount(rows[0][2], currencyPrefixRx));
    const isChecking =
      idxOf(...bankFmt.checking_header_columns) >= 0 || checkingNameRx.test(baseName);

    const startRow = isHeaderless3Col ? 0 : 1;

    // Auto-detect card CSV sign convention when not explicitly listed in negative_purchase_bank_patterns
    let fileUsesNegPurchases = negPurchaseBankRx.test(baseName);
    if (!isAmex && !isApple && !isHeaderless3Col && !isChecking && !fileUsesNegPurchases) {
      const aProbe = idxOf(...bankFmt.column_aliases.amount);
      if (aProbe >= 0) {
        let negCnt = 0, posCnt = 0;
        for (let j = startRow; j < Math.min(rows.length, startRow + 50); j++) {
          const v = parseAmount(rows[j]?.[aProbe] || "0", currencyPrefixRx);
          if (v < 0) negCnt++;
          else if (v > 0) posCnt++;
        }
        if (negCnt > posCnt) fileUsesNegPurchases = true;
      }
    }

    for (let i = startRow; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 2) continue;

      let dateIso: string | null = null;
      let merchant = "";
      let amount = 0;
      let source = "CARD";
      let account = baseName.replace(/\.[^.]+$/, "");
      let who = "Household";
      let amexCat = "";
      let appleCat = "";
      let passenger = "";
      let uberZip = "";
      let foreignSpend = "";
      let cityState = "";
      let refId = "";
      let flow: "outflow" | "inflow" | "credit" = "outflow";

      if (isAmex) {
        source = "AMEX";
        account = "AMEX Card";
        dateIso = normalizeDate(r[idxOf("Date")] || "", resolvedLoc, bankFmt.day_first_locale_prefixes);
        merchant = (r[idxOf("Description")] || "").replace(/\s+/g, " ").trim();
        amount = parseAmount(r[idxOf("Amount")] || "0", currencyPrefixRx);
        who = (r[idxOf("Card Member")] || "Household").trim().split(/\s+/)[0] || "Household";
        amexCat = (r[idxOf("Category")] || "").trim();
        cityState = (r[idxOf("City/State")] || "").replace(/\s+/g, " ").trim();
        const extCol = (r[idxOf("Extended Details")] || "").replace(/\s+/g, " ").trim();
        const ref = (r[idxOf("Reference")] || "").trim();
        refId = ref;

        if (!dateIso || !merchant || internalPaymentRx.test(merchant)) continue;
        const dKey = `AMEX|${dateIso}|${merchant}|${amount}|${ref}`;
        if (dedup.has(dKey)) continue;
        dedup.add(dKey);

        const mp = extCol.match(/Passenger Name\s*:\s*([^|]+?)(?:\s+Ticket|\s+Departure|\s+Additional|$)/i);
        if (mp) passenger = mp[1].trim();
        if (merchant.toUpperCase().includes("UBER")) {
          const mz = extCol.match(/\b(\d{5})\b/);
          if (mz) uberZip = mz[1];
        }
        const mf = extCol.match(/Foreign Spend Amount:\s*([0-9.,]+\s+[A-Z ]+?)(?:\s+Commission|$)/i);
        if (mf) foreignSpend = mf[1].trim();
        flow = amount < 0 ? "credit" : "outflow";
      } else if (isApple) {
        source = "APPLE";
        account = "Apple Card";
        dateIso = normalizeDate(r[idxOf("Transaction Date")] || "", resolvedLoc, bankFmt.day_first_locale_prefixes);
        const typ = (r[idxOf("Type")] || "").trim();
        if (/^Payment$/i.test(typ)) continue;
        merchant = (r[idxOf("Merchant")] || r[idxOf("Description")] || "").replace(/\s+/g, " ").trim();
        amount = parseAmount(r[idxOf("Amount (USD)")] || "0", currencyPrefixRx);
        appleCat = (r[idxOf("Category")] || "").trim();
        who = (r[idxOf("Purchased By")] || "Household").trim().split(/\s+/)[0] || "Household";
        if (!dateIso || !merchant) continue;
        const dKey = `APPLE|${dateIso}|${merchant}|${amount}|${who}|${i}`;
        if (dedup.has(dKey)) continue;
        dedup.add(dKey);
        flow = amount < 0 ? "credit" : "outflow";
      } else if (isHeaderless3Col) {
        source = /hsbc/i.test(baseName) ? "HSBC_CC" : "CARD";
        account = baseName.replace(/\.[^.]+$/, "");
        dateIso = normalizeDate(r[0] || "", resolvedLoc, bankFmt.day_first_locale_prefixes);
        merchant = (r[1] || "").replace(/\s+/g, " ").trim();
        const rawAmt = parseAmount(r[2] || "0", currencyPrefixRx);
        if (!dateIso || !merchant || internalPaymentRx.test(merchant)) continue;
        amount = Math.round(-rawAmt * 100) / 100;
        const dKey = `${account}|${dateIso}|${merchant}|${amount}|${i}`;
        if (dedup.has(dKey)) continue;
        dedup.add(dKey);
        flow = amount < 0 ? "credit" : "outflow";
      } else {
        const dIdx = idxOf(...bankFmt.column_aliases.date);
        const mIdx = idxOf(...bankFmt.column_aliases.merchant);
        const aIdx = idxOf(...bankFmt.column_aliases.amount);
        const debIdx = idxOf(...bankFmt.column_aliases.debit);
        const crdIdx = idxOf(...bankFmt.column_aliases.credit);
        const cIdx = idxOf(...bankFmt.column_aliases.category);
        if (dIdx < 0 || mIdx < 0) continue;

        dateIso = normalizeDate(r[dIdx] || "", resolvedLoc, bankFmt.day_first_locale_prefixes);
        merchant = (r[mIdx] || "").replace(/\s+/g, " ").trim();
        if (!dateIso || !merchant) continue;

        let rawAmt = 0;
        if (aIdx >= 0) rawAmt = parseAmount(r[aIdx] || "0", currencyPrefixRx);
        else {
          const deb = debIdx >= 0 ? Math.abs(parseAmount(r[debIdx] || "0", currencyPrefixRx)) : 0;
          const crd = crdIdx >= 0 ? Math.abs(parseAmount(r[crdIdx] || "0", currencyPrefixRx)) : 0;
          rawAmt = crd - deb;
        }
        if (rawAmt === 0) continue;
        if (internalPaymentRx.test(merchant)) continue;

        amexCat = cIdx >= 0 ? (r[cIdx] || "").trim() : "";
        if (isChecking) {
          source = /hsbc/i.test(baseName) ? "HSBC" : "BANK";
          account = /hsbc/i.test(baseName) ? "HSBC Checking" : baseName.replace(/\.[^.]+$/, "");
          if (rawAmt > 0) {
            flow = "inflow";
            amount = rawAmt;
          } else {
            flow = "outflow";
            amount = Math.abs(rawAmt);
          }
        } else {
          source = "CARD";
          account = baseName.replace(/\.[^.]+$/, "");
          amount = fileUsesNegPurchases ? Math.round(-rawAmt * 100) / 100 : rawAmt;
          flow = amount < 0 ? "credit" : "outflow";
        }

        const dKey = `${account}|${dateIso}|${merchant}|${amount}|${flow}|${i}`;
        if (dedup.has(dKey)) continue;
        dedup.add(dKey);
      }

      pushProcessedTxn({
        dateIso,
        merchant,
        amount,
        source,
        account,
        who,
        flow,
        refId: refId || undefined,
        amexCat: amexCat || undefined,
        appleCat: appleCat || undefined,
        passenger: passenger || undefined,
        uberZip: uberZip || undefined,
        foreignSpend: foreignSpend || undefined,
        cityState: cityState || undefined,
      });
      parsedFromFile++;
    }

    if (parsedFromFile > 0) {
      filesProcessed.push(baseName);
    } else if (llmExtractedCache[baseName]?.transactions?.length) {
      ingestCachedLlmEntry(llmExtractedCache[baseName]);
    } else {
      needsLlmExtraction.push({
        file_path: filePath,
        file_name: baseName,
        ext,
        size_bytes: sizeBytes,
        reason: "Unknown bank CSV layout (0 transactions matched standard columns) — needs Gemini extraction",
      });
    }
  }

  for (const [k, entry] of Object.entries(llmExtractedCache)) {
    if (!consumedCacheKeys.has(k) && entry?.transactions?.length) {
      ingestCachedLlmEntry(entry);
    }
  }

  txns.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const externalInflows = r2(txns.filter((t) => t.flow === "inflow").reduce((a, t) => a + t.amount, 0));
  const totalOutflow = r2(txns.filter((t) => t.flow !== "inflow").reduce((a, t) => a + t.amount, 0));
  const coreLiving = r2(
    txns.filter((t) => t.flow !== "inflow" && catLookup.hasTierRole(t.tier, "core_living")).reduce((a, t) => a + t.amount, 0)
  );
  const taxesWealth = r2(
    txns.filter((t) => t.flow !== "inflow" && catLookup.hasTierRole(t.tier, "taxes_wealth")).reduce((a, t) => a + t.amount, 0)
  );

  // Monthly cashflow series (using system_categories names from categories.json)
  const payrollCat = catLookup.getSystemCategory("inflow_payroll").category;
  const equityCat = catLookup.getSystemCategory("inflow_equity").category;
  const otherInCat = catLookup.getSystemCategory("inflow_other").category;
  const monthsSet = [...new Set(txns.map((t) => t.ym))].sort();
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthly = monthsSet.map((ym) => {
    const mTxns = txns.filter((t) => t.ym === ym);
    const moIdx = Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1));
    return {
      ym,
      label: `${monthNames[moIdx]} '${ym.slice(2, 4)}`,
      payroll: r2(mTxns.filter((t) => t.flow === "inflow" && t.category === payrollCat).reduce((a, t) => a + t.amount, 0)),
      equity: r2(mTxns.filter((t) => t.flow === "inflow" && t.category === equityCat).reduce((a, t) => a + t.amount, 0)),
      other_in: r2(mTxns.filter((t) => t.flow === "inflow" && t.category === otherInCat).reduce((a, t) => a + t.amount, 0)),
      net_sav: 0,
      fixed_bank: r2(mTxns.filter((t) => t.flow !== "inflow" && (t.source === "HSBC" || t.source === "BANK")).reduce((a, t) => a + t.amount, 0)),
      amex: r2(mTxns.filter((t) => t.flow !== "inflow" && t.source === "AMEX").reduce((a, t) => a + t.amount, 0)),
      apple: r2(mTxns.filter((t) => t.flow !== "inflow" && t.source === "APPLE").reduce((a, t) => a + t.amount, 0)),
      hsbc_cc: r2(mTxns.filter((t) => t.flow !== "inflow" && (t.source === "HSBC_CC" || t.source === "CARD")).reduce((a, t) => a + t.amount, 0)),
    };
  });

  // Config-driven Recurring Subscription Detection (uses category role "recurring_candidate" + config/subscriptions.json)
  const subGroups = new Map<string, IngestedTxn[]>();
  for (const t of txns) {
    if (t.flow !== "outflow" || t.amount <= 0) continue;
    if (!catLookup.hasRole(t.category, "recurring_candidate")) continue;
    const key = unmaskVendor(t.merchant, classifier).clean.toUpperCase().slice(0, 24);
    const arr = subGroups.get(key) || [];
    arr.push(t);
    subGroups.set(key, arr);
  }
  const subscriptions: any[] = [];
  for (const [, arr] of subGroups.entries()) {
    const months = new Set(arr.map((x) => x.ym));
    const totalPeriod = r2(arr.reduce((a, x) => a + x.amount, 0));
    const latest = arr.sort((a, b) => b.date.localeCompare(a.date))[0];
    const earliest = arr[arr.length - 1];
    const isAnnual = months.size === 1 && (totalPeriod >= subsCfg.min_annual_amount || annualHintRx.test(latest.merchant));
    if (months.size < 2 && !isAnnual) continue;
    const runRate = isAnnual ? totalPeriod : r2(latest.amount * 12);
    const hiked = months.size >= 2 && earliest.amount > 0 && latest.amount > earliest.amount * subsCfg.price_hike_threshold;
    const meta = findCancellationGuide(latest.merchant, cancelGuides, latest.unmasked_merchant);
    const isCutCandidate = cutHintRx.test(latest.merchant) || cutHintRx.test(latest.unmasked_merchant);
    subscriptions.push({
      name: latest.unmasked_merchant,
      card: latest.account,
      freq: isAnnual ? "Annual" : "Monthly",
      actual_2026: totalPeriod,
      run_rate_2027: runRate,
      net_2027: runRate,
      status: hiked ? "audit" : isCutCandidate ? "cut" : "keep",
      flag: hiked
        ? `Price increased from ${fmtCur(earliest.amount)} → ${fmtCur(latest.amount)}`
        : `${months.size} billing cycle${months.size > 1 ? "s" : ""} detected`,
      action: meta?.method || "Review usage before next billing cycle",
      savings: hiked || isCutCandidate ? runRate : 0,
      category: latest.category.split("—")[0].trim(),
      cancel_url: meta?.url || "",
      cancel_method: meta?.method || "Check billing portal to cancel or pause.",
    });
  }
  subscriptions.sort((a, b) => b.run_rate_2027 - a.run_rate_2027);

  // Config-driven Trip Auto-Detection (uses category role "travel" instead of hardcoded prefix)
  const homeUpper = homeKeywords.map((h) => h.toUpperCase()).filter(Boolean);
  const travelAnchors = txns
    .filter((t) => {
      if (t.flow !== "outflow") return false;
      const isTravel = catLookup.hasRole(t.category, "travel") || Boolean(t.foreign_spend);
      if (!isTravel) return false;
      if (homeUpper.length && homeUpper.some((hk) => t.merchant.toUpperCase().includes(hk))) return false;
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const detectedTrips: any[] = [];
  let curCluster: IngestedTxn[] = [];
  const flushCluster = () => {
    if (!curCluster.length) return;
    const start = curCluster[0].date;
    const end = curCluster[curCluster.length - 1].date;
    const cities = [...new Set(curCluster.map((t) => t.city_state || t.unmasked_merchant.split(/\s+/).slice(-2).join(" ")).filter(Boolean))];
    const label = cities[0] ? `Trip — ${cities[0]}` : `Trip (${start})`;
    const kwSet = new Set<string>();
    for (const t of curCluster) {
      if (t.city_state) kwSet.add(t.city_state.toUpperCase());
      const words = t.unmasked_merchant.toUpperCase().split(/\s+/).filter((w) => w.length >= 4);
      if (words[0]) kwSet.add(words.slice(0, 2).join(" "));
    }
    detectedTrips.push({
      id: `TRIP-${String(detectedTrips.length + 1).padStart(2, "0")}`,
      name: label.slice(0, 42),
      destination: cities.slice(0, 2).join(", ") || "Detected Travel",
      start_date: start,
      end_date: end,
      location_keywords: [...kwSet].slice(0, 12),
      booking_keywords: [...kwSet].slice(0, 8),
      match_date_window: true,
      notes: `Auto-detected from ${curCluster.length} travel anchor(s)`,
    });
    curCluster = [];
  };
  for (const anc of travelAnchors) {
    if (!curCluster.length) {
      curCluster.push(anc);
    } else {
      const prevDt = new Date(curCluster[curCluster.length - 1].date + "T12:00:00Z").getTime();
      const curDt = new Date(anc.date + "T12:00:00Z").getTime();
      if ((curDt - prevDt) / 86400000 <= 5) curCluster.push(anc);
      else {
        flushCluster();
        curCluster.push(anc);
      }
    }
  }
  flushCluster();

  const detCount = txns.filter((t) => t.classification_source === "deterministic").length;
  const unmappedCount = txns.filter((t) => t.classification_source === "unmapped").length;
  const minDate = txns.length ? txns[txns.length - 1].date : "";
  const maxDate = txns.length ? txns[0].date : "";

  const alerts: any[] = [];
  if (needsLlmExtraction.length > 0) {
    alerts.push({
      id: "A-LLM-DOCS",
      severity: "critical",
      deadline: "LLM Extraction Queue",
      title: `${needsLlmExtraction.length} Statement File${needsLlmExtraction.length === 1 ? "" : "s"} Need Gemini Extraction (PDF / Unknown Format)`,
      amount: 0,
      detail: `Deterministic readers could not parse: ${needsLlmExtraction.map((d) => d.file_name).join(", ")}. Click "Extract Unparsed Docs with Gemini" in Setup so Gemini reads each PDF/Excel/unknown CSV via read_file and imports it with manage_workspace(action='import_extracted').`,
    });
  }
  if (unmappedCount > 0) {
    alerts.push({
      id: "A-UNMAPPED",
      severity: "high",
      deadline: "Review Queue",
      title: `${unmappedCount} Unmapped / Ambiguous Transactions Ready for Gemini`,
      amount: r2(txns.filter((t) => t.classification_source === "unmapped").reduce((a, t) => a + t.amount, 0)),
      detail: "Stage 1 deterministic rules left these merchants uncategorized. Click 'Classify Unmapped with Gemini' in Setup or Merchant Map to build reusable rules.",
    });
  }
  const hikedSubs = subscriptions.filter((s) => s.flag.startsWith("Price increased"));
  for (let i = 0; i < hikedSubs.length; i++) {
    const s = hikedSubs[i];
    alerts.push({
      id: `A-HIKE-${i + 1}`,
      severity: "high",
      deadline: "Recurring",
      title: `Subscription Price Hike: ${s.name}`,
      amount: s.run_rate_2027,
      detail: `${s.flag} on ${s.card}. Review in Subscriptions tab to keep, pause, or cancel.`,
    });
  }

  const dataset = {
    meta: {
      household: "Household Finance Workbench",
      report_name: reportName || "",
      config_dir: cfgDir,
      rules_applied_at_ingest: rulesMatchedCount,
      period: minDate && maxDate ? `${minDate} – ${maxDate}` : reportName || "Loaded Statements",
      generated: new Date().toISOString().slice(0, 10),
      verified_checks: `Deterministic + LLM Reprocess (${filesProcessed.length} file${filesProcessed.length === 1 ? "" : "s"}, ${merchantRules.length} Config rules${needsLlmExtraction.length ? `, ${needsLlmExtraction.length} pending LLM doc(s)` : ""})`,
      itemized_coverage_pct: 100,
      report_path: analysesDir ? path.join(analysesDir, "Household_Financial_Summary.md") : "",
      is_demo: false,
      files_processed: filesProcessed,
      llm_cached_files: llmCachedFiles,
      needs_llm_extraction: needsLlmExtraction,
    },
    kpis: {
      external_inflows: externalInflows,
      total_economic_outflow: totalOutflow,
      core_living: coreLiving,
      core_living_normalized: coreLiving,
      home_build_capital: 0,
      business_llc: 0,
      taxes_remittances_wealth: taxesWealth,
      other_cards_unitemized: 0,
      hsbc_close_bal: 0,
      due_next_21_days: 0,
      travel_total: r2(
        txns.filter((t) => t.flow !== "inflow" && catLookup.hasRole(t.category, "travel")).reduce((a, t) => a + t.amount, 0)
      ),
    },
    tiers: [],
    monthly,
    subscriptions,
    alerts,
    levers: subscriptions
      .filter((s) => s.savings > 0)
      .slice(0, 10)
      .map((s, i) => ({
        id: `L${i + 1}`,
        group: "Subscriptions",
        name: `Cancel/Optimize ${s.name}`,
        min: Math.round(s.savings),
        max: Math.round(s.savings),
        default_on: s.status === "cut",
      })),
    card_perks: [],
    ecommerce_breakdowns: [],
    detected_trips: detectedTrips,
    transactions: txns,
  };

  if (analysesDir) {
    fs.mkdirSync(analysesDir, { recursive: true });
    fs.writeFileSync(path.join(analysesDir, "audit_dataset.json"), JSON.stringify(dataset, null, 2), "utf8");
    const md = [
      `# ${reportName ? `${reportName} ` : ""}Household Financial Summary (${dataset.meta.period})`,
      ``,
      `- **Currency / Locale:** \`${resolvedCur}\` (\`${resolvedLoc}\`)`,
      `- **Statements Processed:** ${filesProcessed.length} file(s) from \`${statementsDir}\``,
      `- **Total Transactions:** ${txns.length} (${detCount} deterministic, ${unmappedCount} unmapped/needs LLM review)`,
      `- **External Inflows:** ${fmtCur(externalInflows)}`,
      `- **Total Net Spend / Outflows:** ${fmtCur(totalOutflow)}`,
      `- **Subscriptions Auto-Detected:** ${subscriptions.length}`,
      `- **Trips Auto-Detected:** ${detectedTrips.length}`,
    ].join("\n");
    fs.writeFileSync(path.join(analysesDir, "Household_Financial_Summary.md"), md, "utf8");
  }

  return {
    files_processed: filesProcessed,
    llm_cached_files: llmCachedFiles,
    needs_llm_extraction: needsLlmExtraction,
    total_transactions: txns.length,
    deterministic_count: detCount,
    unmapped_count: unmappedCount,
    trips_detected: detectedTrips.length,
    subscriptions_detected: subscriptions.length,
    dataset,
  };
}
