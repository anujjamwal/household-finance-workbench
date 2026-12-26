// Deterministic Vendor Unmasking, Categorization & Semantic Tagging Engine
// All patterns, processor prefixes, inflow/credit rules, and cancellation guides are loaded
// dynamically from bundled config/*.json (and optional workspace Config/*.json overrides).
// Tiers and canonical category names are resolved dynamically from categories.json — never hard-bound!

import {
  buildCategoryLookup,
  CancelGuideEntry,
  CategoryLookup,
  loadCategoriesBundle,
  loadClassifierRulesConfig,
  loadSubscriptionsConfig,
  normalizeTagList,
} from "./config_store.js";

export type ClassificationSource = "rule" | "deterministic" | "llm" | "manual" | "unmapped";

export interface DeterministicResult {
  unmasked_merchant: string;
  was_unmasked: boolean;
  tier: string;
  category: string;
  tags: string[];
  classification_source: ClassificationSource;
  confidence: "high" | "medium" | "low";
}

interface CompiledPattern {
  id: string;
  sublevel_id?: string;
  category: string;
  tier?: string;
  tags: string[];
  rx: RegExp;
  amexCats: string[];
  appleCats: string[];
}

export interface CompiledClassifier {
  processorPrefixes: RegExp[];
  payrollRx: RegExp;
  equityRx: RegExp;
  cardCreditRx: RegExp;
  patterns: CompiledPattern[];
  catLookup: CategoryLookup;
}

export interface CompiledCancelGuide {
  id?: string;
  pattern: RegExp;
  url: string;
  method: string;
}

function safeRegex(source: string, flags = "i"): RegExp | null {
  try {
    return new RegExp(source, flags);
  } catch (err) {
    console.error(`Skipping invalid regex "${source}":`, err);
    return null;
  }
}

export function createClassifier(configDir = "", existingLookup?: CategoryLookup): CompiledClassifier {
  const catLookup = existingLookup || buildCategoryLookup(loadCategoriesBundle(configDir));
  const rulesCfg = loadClassifierRulesConfig(configDir);

  const processorPrefixes = rulesCfg.processor_prefixes
    .map((p) => safeRegex(p, "i"))
    .filter((rx): rx is RegExp => rx !== null);

  const payrollRx = safeRegex(rulesCfg.inflow_patterns.payroll, "i") || /PAYROLL|SALARY/i;
  const equityRx = safeRegex(rulesCfg.inflow_patterns.equity, "i") || /WIRE/i;
  const cardCreditRx = safeRegex(rulesCfg.card_credit_pattern, "i") || /STATEMENT CREDIT|CASHBACK/i;

  const patterns: CompiledPattern[] = [];
  for (const p of rulesCfg.patterns) {
    const rx = safeRegex(p.pattern, "i");
    if (!rx) continue;
    const tagList = normalizeTagList([...(p.tags || []), ...(p.tag ? [p.tag] : [])]);
    patterns.push({
      id: p.id,
      sublevel_id: p.sublevel_id,
      category: p.category,
      tier: p.tier,
      tags: tagList,
      rx,
      amexCats: p.amex_categories || [],
      appleCats: p.apple_categories || [],
    });
  }

  return {
    processorPrefixes,
    payrollRx,
    equityRx,
    cardCreditRx,
    patterns,
    catLookup,
  };
}

export function compileCancelGuides(configDir = ""): CompiledCancelGuide[] {
  const cfg = loadSubscriptionsConfig(configDir);
  const out: CompiledCancelGuide[] = [];
  for (const g of cfg.cancellation_guides as CancelGuideEntry[]) {
    const rx = safeRegex(g.pattern, "i");
    if (!rx) continue;
    out.push({ id: g.id, pattern: rx, url: g.url, method: g.method });
  }
  return out;
}

export function findCancellationGuide(
  merchant: string,
  guides: CompiledCancelGuide[],
  unmaskedMerchant?: string
): CompiledCancelGuide | undefined {
  return guides.find(
    (g) => g.pattern.test(merchant) || (unmaskedMerchant ? g.pattern.test(unmaskedMerchant) : false)
  );
}

export function unmaskVendor(
  raw: string,
  classifierOrPrefixes?: CompiledClassifier | RegExp[]
): { clean: string; wasUnmasked: boolean } {
  const prefixes = Array.isArray(classifierOrPrefixes)
    ? classifierOrPrefixes
    : classifierOrPrefixes
      ? classifierOrPrefixes.processorPrefixes
      : createClassifier("").processorPrefixes;

  let s = (raw || "").trim();
  // Strip trailing MM/DD/YYYY date appended by some bank statements
  s = s.replace(/\s+\d{2}\/\d{2}\/\d{4}$/, "").trim();
  let wasUnmasked = false;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const rx of prefixes) {
      const next = s.replace(rx, "").trim();
      if (next !== s && next.length > 0) {
        s = next;
        wasUnmasked = true;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return { clean: s || raw, wasUnmasked };
}

function resolvePatternTarget(
  p: CompiledPattern,
  catLookup: CategoryLookup
): { tier: string; category: string; catTags: string[] } {
  const target =
    (p.sublevel_id ? catLookup.resolveTarget(p.sublevel_id) : undefined) ||
    catLookup.resolveTarget(p.category);
  if (target) {
    return {
      tier: p.tier || target.tier,
      category: target.category,
      catTags: target.tags,
    };
  }
  const normCat = catLookup.normalizeCategory(p.category);
  return {
    tier: p.tier || catLookup.getTierForCategory(normCat) || catLookup.getTierByRole("core_living"),
    category: normCat,
    catTags: catLookup.getTagsForCategory(normCat),
  };
}

export function classifyDeterministic(
  input: {
    raw_merchant: string;
    amex_category?: string;
    apple_category?: string;
    flow?: string;
    foreign_spend?: string;
    uber_zip?: string;
    passenger?: string;
  },
  classifier?: CompiledClassifier
): DeterministicResult {
  const clf = classifier || createClassifier("");
  const { catLookup } = clf;
  const { clean, wasUnmasked } = unmaskVendor(input.raw_merchant, clf);
  const hay = `${input.raw_merchant} ${clean}`.toUpperCase();
  const tags = new Set<string>();
  if (wasUnmasked) tags.add("unmasked-processor");
  if (input.foreign_spend) tags.add("foreign-currency");

  // Inflows (resolved from categories.json system_categories)
  if (input.flow === "inflow") {
    const sys = clf.payrollRx.test(hay)
      ? catLookup.getSystemCategory("inflow_payroll")
      : clf.equityRx.test(hay)
        ? catLookup.getSystemCategory("inflow_equity")
        : catLookup.getSystemCategory("inflow_other");
    for (const tg of sys.tags) tags.add(tg);
    return {
      unmasked_merchant: clean,
      was_unmasked: wasUnmasked,
      tier: sys.tier,
      category: sys.category,
      tags: [...tags].sort(),
      classification_source: "deterministic",
      confidence: "high",
    };
  }

  // Statement credits / card perks (resolved from categories.json system_categories)
  if (clf.cardCreditRx.test(hay)) {
    const sys = catLookup.getSystemCategory("card_credits");
    for (const tg of sys.tags) tags.add(tg);
    return {
      unmasked_merchant: clean,
      was_unmasked: wasUnmasked,
      tier: sys.tier,
      category: sys.category,
      tags: [...tags].sort(),
      classification_source: "deterministic",
      confidence: "high",
    };
  }

  // Pass 1: Explicit keyword regex match (high confidence; tier & canonical name resolved dynamically from categories.json!)
  for (const p of clf.patterns) {
    if (p.rx.test(hay)) {
      const resolved = resolvePatternTarget(p, catLookup);
      for (const tg of p.tags) tags.add(tg);
      for (const tg of resolved.catTags) tags.add(tg);
      return {
        unmasked_merchant: clean,
        was_unmasked: wasUnmasked,
        tier: resolved.tier,
        category: resolved.category,
        tags: [...tags].sort(),
        classification_source: "deterministic",
        confidence: "high",
      };
    }
  }

  // Pass 2: Native card category match (AMEX / Apple Card)
  const amx = (input.amex_category || "").trim();
  const apl = (input.apple_category || "").trim();
  for (const p of clf.patterns) {
    if ((amx && p.amexCats.includes(amx)) || (apl && p.appleCats.includes(apl))) {
      const resolved = resolvePatternTarget(p, catLookup);
      for (const tg of p.tags) tags.add(tg);
      for (const tg of resolved.catTags) tags.add(tg);
      return {
        unmasked_merchant: clean,
        was_unmasked: wasUnmasked,
        tier: resolved.tier,
        category: resolved.category,
        tags: [...tags].sort(),
        classification_source: "deterministic",
        confidence: "medium",
      };
    }
  }

  // Pass 3: Unmapped / Ambiguous -> Queued cleanly for Stage 2 LLM Review!
  const unmappedSys = catLookup.getSystemCategory("unmapped");
  for (const tg of unmappedSys.tags) tags.add(tg);
  return {
    unmasked_merchant: clean,
    was_unmasked: wasUnmasked,
    tier: unmappedSys.tier,
    category: unmappedSys.category,
    tags: [...tags].sort(),
    classification_source: "unmapped",
    confidence: "low",
  };
}
