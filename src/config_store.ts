// Shared Config Loader & Cross-Year Config/ Store (parallel to Statements/ and Analyses/)
// Loads open-source bundled defaults from <plugin_root>/config/*.json and merges optional
// workspace overrides from <Config/>/*.json:
//   - categories.json        (tiers, system categories, breakdown parent categories, sublevels, tags, aliases & semantic roles)
//   - classifier_rules.json  (processor prefixes, inflow/credit rules, deterministic merchant patterns decoupled from tiers)
//   - travel_rules.json      (e-commerce/online exclusions, rideshare & booking anchor heuristics)
//   - subscriptions.json     (cancellation URLs/methods & recurring/hike heuristics)
//   - bank_formats.json      (supported extensions, internal transfer filters, bank column aliases & checking heuristics)
//   - currencies.json        (supported display currencies, symbols, locales & compact unit styles)
//   - merchant_rules.json    (cross-year user Substring & Regex merchant mapping + taggable rules)

import fs from "node:fs";
import path from "node:path";

export interface TierDef {
  id: string;
  name: string;
  role?: string;
}

export interface SystemCategoryDef {
  tier_role: string;
  category: string;
  tags?: string[];
}

export interface SystemCategoriesConfig {
  inflow_payroll: SystemCategoryDef;
  inflow_equity: SystemCategoryDef;
  inflow_other: SystemCategoryDef;
  card_credits: SystemCategoryDef;
  unmapped: SystemCategoryDef;
}

export interface CategorySublevel {
  id: string;
  name: string;
  full_name: string;
  tags: string[];
  roles?: string[];
  aliases?: string[];
}

export interface CategoryGroup {
  id: string;
  name: string;
  tier: string;
  icon: string;
  color: string;
  tags: string[];
  roles?: string[];
  sublevels: CategorySublevel[];
}

export interface CategoriesBundle {
  tiers: TierDef[];
  system_categories: SystemCategoriesConfig;
  categories: CategoryGroup[];
}

export interface ClassifierPatternDef {
  id: string;
  sublevel_id?: string;
  category: string;
  tier?: string;
  tag?: string;
  tags?: string[];
  pattern: string;
  amex_categories?: string[];
  apple_categories?: string[];
}

export interface ClassifierRulesConfig {
  processor_prefixes: string[];
  inflow_patterns: {
    payroll: string;
    equity: string;
  };
  card_credit_pattern: string;
  patterns: ClassifierPatternDef[];
}

export interface TravelRulesConfig {
  online_exclusions: string[];
  rideshare_include_pattern: string;
  rideshare_exclude_keywords: string[];
  foreign_rideshare_keywords: string[];
  booking_anchor_keywords: string[];
  default_demo_home: {
    home_city_keywords: string[];
    home_zips: string[];
  };
}

export interface CancelGuideEntry {
  id?: string;
  pattern: string;
  url: string;
  method: string;
}

export interface SubscriptionsConfig {
  annual_hint_pattern: string;
  cut_hint_pattern: string;
  price_hike_threshold: number;
  min_annual_amount: number;
  cancellation_guides: CancelGuideEntry[];
}

export interface BankFormatsConfig {
  supported_extensions: string[];
  llm_only_extensions: string[];
  internal_payment_patterns: string[];
  checking_header_columns: string[];
  checking_filename_patterns: string[];
  negative_purchase_bank_patterns: string[];
  column_aliases: {
    date: string[];
    merchant: string[];
    amount: string[];
    debit: string[];
    credit: string[];
    category: string[];
  };
  day_first_locale_prefixes: string[];
  currency_strip_prefixes: string[];
}

export interface EcommerceVendorDef {
  id: string;
  name: string;
  pattern: string;
}

export interface EcommerceConfig {
  vendors: EcommerceVendorDef[];
}

export interface MerchantRule {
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
}

export interface CurrencyPreset {
  code: string;
  label: string;
  symbol: string;
  defaultLocale: string;
  explicitSymbolPrefix?: boolean;
  zeroDecimals?: boolean;
  compactUnitStyle?: "western" | "indian";
}

function resolveDefaultsDir(): string {
  if (process.env.HOUSEHOLD_FINANCE_DEFAULTS_DIR && fs.existsSync(process.env.HOUSEHOLD_FINANCE_DEFAULTS_DIR)) {
    return process.env.HOUSEHOLD_FINANCE_DEFAULTS_DIR;
  }
  const baseDir = typeof __dirname !== "undefined" ? __dirname : path.dirname(process.argv[1] || ".");
  const candidates = [
    path.resolve(baseDir, "../config"),
    path.resolve(baseDir, "config"),
    path.resolve(process.cwd(), "config"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (filePath && fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
    }
  } catch (e) {
    console.error(`Failed to read config file ${filePath}:`, e);
  }
  return null;
}

export function loadDefaultJson<T>(fileName: string): T {
  const fullPath = path.join(resolveDefaultsDir(), fileName);
  const parsed = readJsonSafe<T>(fullPath);
  if (!parsed) {
    throw new Error(`Missing or invalid bundled default config: ${fullPath}`);
  }
  return parsed;
}

// ============================================================================
// Currencies Config (config/currencies.json + optional Config/currencies.json)
// ============================================================================

export function loadCurrenciesConfig(configDir = ""): CurrencyPreset[] {
  const defaults = loadDefaultJson<{ currencies: CurrencyPreset[] }>("currencies.json").currencies || [];
  if (!configDir) return defaults;
  const userObj = readJsonSafe<CurrencyPreset[] | { currencies?: CurrencyPreset[]; replace_defaults?: boolean }>(
    path.join(configDir, "currencies.json")
  );
  if (!userObj) return defaults;
  const userList = Array.isArray(userObj) ? userObj : userObj.currencies || [];
  if (!userList.length) return defaults;
  if (!Array.isArray(userObj) && userObj.replace_defaults) return userList;

  const byCode = new Map<string, CurrencyPreset>();
  for (const c of defaults) byCode.set(c.code.toUpperCase(), c);
  for (const c of userList) {
    if (c?.code) byCode.set(c.code.toUpperCase(), { ...byCode.get(c.code.toUpperCase()), ...c, code: c.code.toUpperCase() });
  }
  return [...byCode.values()];
}

export function resolveCurrencyLocale(
  currency?: string,
  locale?: string,
  currenciesList?: CurrencyPreset[]
): {
  currency: string;
  locale: string;
  symbol: string;
  explicitSymbolPrefix: boolean;
  zeroDecimals: boolean;
  compactUnitStyle: "western" | "indian";
} {
  const list = currenciesList && currenciesList.length ? currenciesList : loadCurrenciesConfig("");
  const code = (currency || "USD").trim().toUpperCase();
  const preset = list.find((c) => c.code.toUpperCase() === code);
  const resolvedCode = preset ? preset.code : /^[A-Z]{3}$/.test(code) ? code : "USD";
  const resolvedLocale = locale && locale.trim() && locale !== "auto" ? locale.trim() : preset?.defaultLocale || "en-US";
  const symbol = preset?.symbol || resolvedCode;
  return {
    currency: resolvedCode,
    locale: resolvedLocale,
    symbol,
    explicitSymbolPrefix: Boolean(preset?.explicitSymbolPrefix),
    zeroDecimals: Boolean(preset?.zeroDecimals),
    compactUnitStyle: preset?.compactUnitStyle || "western",
  };
}

export function formatMoney(
  amount: number,
  currency = "USD",
  locale = "",
  decimals = 2,
  currenciesList?: CurrencyPreset[]
): string {
  const { currency: c, locale: loc, symbol, explicitSymbolPrefix, zeroDecimals } = resolveCurrencyLocale(
    currency,
    locale,
    currenciesList
  );
  const val = Number.isFinite(amount) ? amount : 0;
  const maxFrac = zeroDecimals ? 0 : decimals;
  try {
    if (explicitSymbolPrefix) {
      const absStr = new Intl.NumberFormat(loc, {
        minimumFractionDigits: maxFrac,
        maximumFractionDigits: maxFrac,
      }).format(Math.abs(val));
      return `${val < 0 ? "-" : ""}${symbol}${absStr}`;
    }
    return new Intl.NumberFormat(loc, {
      style: "currency",
      currency: c,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: maxFrac,
      maximumFractionDigits: maxFrac,
    }).format(val);
  } catch {
    return `${val < 0 ? "-" : ""}${symbol}${Math.abs(val).toLocaleString("en-US", {
      minimumFractionDigits: maxFrac,
      maximumFractionDigits: maxFrac,
    })}`;
  }
}

// ============================================================================
// String / Tag / Rule Helpers
// ============================================================================

export function slugifyId(input: string): string {
  return (
    (input || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "item"
  );
}

export function normalizeTagList(tags?: string[] | string): string[] {
  const arr = Array.isArray(tags) ? tags : typeof tags === "string" ? tags.split(",") : [];
  const out = new Set<string>();
  for (const raw of arr) {
    const clean = String(raw || "")
      .trim()
      .replace(/^#+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (clean) out.add(clean);
  }
  return [...out].sort();
}

export function formatSublevelFullName(parentName: string, subName: string): string {
  const p = parentName.trim();
  const s = subName.trim();
  if (!s) return p;
  if (s.toLowerCase() === p.toLowerCase() || s.startsWith(`${p} — `) || s.startsWith(`${p} - `)) return s;
  return `${p} — ${s}`;
}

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

export function matchesMerchantRule(rule: MerchantRule, rawMerchant: string, unmaskedMerchant: string): boolean {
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

// ============================================================================
// Categories & Tiers Taxonomy (config/categories.json + Config/categories.json)
// ============================================================================

function hydrateCategoryRoles(userGroups: CategoryGroup[], defaultGroups: CategoryGroup[]): CategoryGroup[] {
  const defById = new Map<string, CategoryGroup>();
  const defByName = new Map<string, CategoryGroup>();
  const defSubById = new Map<string, CategorySublevel>();
  const defSubByFull = new Map<string, CategorySublevel>();

  for (const dg of defaultGroups) {
    defById.set(dg.id.toLowerCase(), dg);
    defByName.set(dg.name.toLowerCase(), dg);
    for (const ds of dg.sublevels || []) {
      defSubById.set(ds.id.toLowerCase(), ds);
      defSubByFull.set((ds.full_name || ds.name).toLowerCase(), ds);
    }
  }

  return userGroups.map((g) => {
    const defG = defById.get((g.id || "").toLowerCase()) || defByName.get((g.name || "").toLowerCase());
    const roles = g.roles !== undefined ? g.roles : defG?.roles ? [...defG.roles] : [];
    const sublevels = (g.sublevels || []).map((s) => {
      const defS =
        defSubById.get((s.id || "").toLowerCase()) ||
        defSubByFull.get((s.full_name || s.name || "").toLowerCase());
      return {
        ...s,
        roles: s.roles !== undefined ? s.roles : defS?.roles ? [...defS.roles] : undefined,
      };
    });
    return { ...g, roles, sublevels };
  });
}

export function loadCategoriesBundle(configDir = ""): CategoriesBundle {
  const defRaw = loadDefaultJson<{
    tiers: TierDef[];
    system_categories: SystemCategoriesConfig;
    categories: CategoryGroup[];
  }>("categories.json");

  if (!configDir) {
    return JSON.parse(JSON.stringify(defRaw)) as CategoriesBundle;
  }

  const userRaw = readJsonSafe<
    | CategoryGroup[]
    | {
        tiers?: TierDef[];
        system_categories?: Partial<SystemCategoriesConfig>;
        categories?: CategoryGroup[];
      }
  >(path.join(configDir, "categories.json"));

  if (!userRaw) {
    return JSON.parse(JSON.stringify(defRaw)) as CategoriesBundle;
  }

  const rawCategories = Array.isArray(userRaw)
    ? userRaw
    : Array.isArray(userRaw.categories) && userRaw.categories.length > 0
      ? userRaw.categories
      : defRaw.categories;

  const tiers = !Array.isArray(userRaw) && Array.isArray(userRaw.tiers) && userRaw.tiers.length > 0
    ? userRaw.tiers
    : defRaw.tiers;

  const system_categories: SystemCategoriesConfig = {
    ...defRaw.system_categories,
    ...(!Array.isArray(userRaw) && userRaw.system_categories ? userRaw.system_categories : {}),
  };

  return {
    tiers: JSON.parse(JSON.stringify(tiers)),
    system_categories: JSON.parse(JSON.stringify(system_categories)),
    categories: hydrateCategoryRoles(rawCategories, defRaw.categories),
  };
}

export function loadCategoriesConfig(configDir = ""): CategoryGroup[] {
  return loadCategoriesBundle(configDir).categories;
}

export function saveCategoriesConfig(
  configDir: string,
  categories: CategoryGroup[],
  tiers?: TierDef[],
  systemCategories?: SystemCategoriesConfig
): string {
  if (!configDir) return "";
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = path.join(configDir, "categories.json");
  const existing = loadCategoriesBundle(configDir);
  fs.writeFileSync(
    filePath,
    JSON.stringify(
      {
        schema_version: 2,
        updated_at: new Date().toISOString(),
        tiers: tiers || existing.tiers,
        system_categories: systemCategories || existing.system_categories,
        categories,
      },
      null,
      2
    ),
    "utf8"
  );
  return filePath;
}

export interface CategoryLookup {
  normalizeCategory(rawCat: string): string;
  getTagsForCategory(cat: string): string[];
  getTierForCategory(cat: string): string | undefined;
  getRolesForCategory(cat: string): string[];
  hasRole(cat: string, role: string): boolean;
  getCategoryByRole(role: string): string | undefined;
  resolveTarget(idOrName: string): { category: string; tier: string; tags: string[]; roles: string[] } | undefined;
  getGroupForCategory(cat: string): { group: CategoryGroup; sublevel?: CategorySublevel } | undefined;
  getTierByRole(tierRole: string): string;
  hasTierRole(tierName: string, tierRole: string): boolean;
  getSystemCategory(key: keyof SystemCategoriesConfig): { tier: string; category: string; tags: string[] };
  allCategoryNames: string[];
  allTiers: TierDef[];
}

export function buildCategoryLookup(bundleOrGroups: CategoriesBundle | CategoryGroup[]): CategoryLookup {
  const bundle: CategoriesBundle = Array.isArray(bundleOrGroups)
    ? {
        ...loadCategoriesBundle(""),
        categories: bundleOrGroups,
      }
    : bundleOrGroups;

  const groups = bundle.categories;
  const tiers = bundle.tiers;
  const sysCats = bundle.system_categories;

  const aliasMap = new Map<string, string>();
  const idToFull = new Map<string, string>();
  const tagMap = new Map<string, string[]>();
  const roleMap = new Map<string, string[]>();
  const tierMap = new Map<string, string>();
  const groupMap = new Map<string, { group: CategoryGroup; sublevel?: CategorySublevel }>();
  const firstByRole = new Map<string, string>();
  const allNames = new Set<string>();

  const registerRoles = (fullLower: string, fullName: string, roles: string[]) => {
    const clean = normalizeTagList(roles);
    roleMap.set(fullLower, clean);
    for (const r of clean) {
      if (!firstByRole.has(r)) firstByRole.set(r, fullName);
    }
  };

  for (const g of groups) {
    const parentTags = normalizeTagList(g.tags);
    const parentRoles = normalizeTagList(g.roles);
    if (g.sublevels.length === 0) {
      allNames.add(g.name);
      const low = g.name.toLowerCase();
      aliasMap.set(low, g.name);
      idToFull.set(g.id.toLowerCase(), g.name);
      tagMap.set(low, parentTags);
      tierMap.set(low, g.tier);
      groupMap.set(low, { group: g });
      registerRoles(low, g.name, parentRoles);
    } else {
      aliasMap.set(g.name.toLowerCase(), g.sublevels[0].full_name);
      idToFull.set(g.id.toLowerCase(), g.sublevels[0].full_name);
      for (const s of g.sublevels) {
        const full = s.full_name || formatSublevelFullName(g.name, s.name);
        const low = full.toLowerCase();
        const mergedTags = normalizeTagList([...parentTags, ...(s.tags || [])]);
        const mergedRoles = normalizeTagList([...parentRoles, ...(s.roles || [])]);
        allNames.add(full);
        aliasMap.set(low, full);
        aliasMap.set(s.name.toLowerCase(), full);
        idToFull.set(s.id.toLowerCase(), full);
        for (const al of s.aliases || []) {
          if (al) aliasMap.set(al.trim().toLowerCase(), full);
        }
        tagMap.set(low, mergedTags);
        tierMap.set(low, g.tier);
        groupMap.set(low, { group: g, sublevel: s });
        registerRoles(low, full, mergedRoles);
      }
    }
  }

  const tierByRoleMap = new Map<string, string>();
  const tierNameToRoles = new Map<string, Set<string>>();
  for (const t of tiers) {
    if (t.role) {
      if (!tierByRoleMap.has(t.role)) tierByRoleMap.set(t.role, t.name);
      const set = tierNameToRoles.get(t.name.toLowerCase()) || new Set<string>();
      set.add(t.role);
      tierNameToRoles.set(t.name.toLowerCase(), set);
    }
  }

  const defaultCoreTier = tierByRoleMap.get("core_living") || tiers[0]?.name || "1. Core Household Living";

  const normalizeCategory = (rawCat: string): string => {
    const c = (rawCat || "").trim();
    if (!c) return c;
    return aliasMap.get(c.toLowerCase()) || idToFull.get(c.toLowerCase()) || c;
  };

  const getTierByRole = (tierRole: string): string => {
    return tierByRoleMap.get(tierRole) || defaultCoreTier;
  };

  return {
    normalizeCategory,
    getTagsForCategory(cat: string): string[] {
      const norm = normalizeCategory(cat);
      return tagMap.get(norm.toLowerCase()) || [];
    },
    getTierForCategory(cat: string): string | undefined {
      const norm = normalizeCategory(cat);
      return tierMap.get(norm.toLowerCase());
    },
    getRolesForCategory(cat: string): string[] {
      const norm = normalizeCategory(cat);
      return roleMap.get(norm.toLowerCase()) || [];
    },
    hasRole(cat: string, role: string): boolean {
      const norm = normalizeCategory(cat);
      const roles = roleMap.get(norm.toLowerCase());
      return Boolean(roles && roles.includes(role.toLowerCase()));
    },
    getCategoryByRole(role: string): string | undefined {
      return firstByRole.get(role.toLowerCase());
    },
    resolveTarget(idOrName: string) {
      const key = (idOrName || "").trim().toLowerCase();
      if (!key) return undefined;
      const full = idToFull.get(key) || aliasMap.get(key);
      if (!full) return undefined;
      const low = full.toLowerCase();
      return {
        category: full,
        tier: tierMap.get(low) || defaultCoreTier,
        tags: tagMap.get(low) || [],
        roles: roleMap.get(low) || [],
      };
    },
    getGroupForCategory(cat: string) {
      const norm = normalizeCategory(cat);
      return groupMap.get(norm.toLowerCase());
    },
    getTierByRole,
    hasTierRole(tierName: string, tierRole: string): boolean {
      const low = (tierName || "").trim().toLowerCase();
      const roles = tierNameToRoles.get(low);
      if (roles) return roles.has(tierRole);
      return false;
    },
    getSystemCategory(key: keyof SystemCategoriesConfig) {
      const def = sysCats[key];
      return {
        tier: getTierByRole(def.tier_role),
        category: def.category,
        tags: normalizeTagList(def.tags),
      };
    },
    allCategoryNames: [...allNames].sort(),
    allTiers: tiers,
  };
}

// ============================================================================
// Classifier Rules (config/classifier_rules.json + Config/classifier_rules.json)
// ============================================================================

export function loadClassifierRulesConfig(configDir = ""): ClassifierRulesConfig {
  const def = loadDefaultJson<ClassifierRulesConfig>("classifier_rules.json");
  if (!configDir) return def;
  const user = readJsonSafe<
    Partial<ClassifierRulesConfig> & {
      extra_processor_prefixes?: string[];
      extra_patterns?: ClassifierPatternDef[];
      replace_defaults?: boolean;
    }
  >(path.join(configDir, "classifier_rules.json"));
  if (!user) return def;

  const processor_prefixes = user.processor_prefixes
    ? user.processor_prefixes
    : [...def.processor_prefixes, ...(user.extra_processor_prefixes || [])];

  let patterns: ClassifierPatternDef[];
  if (user.replace_defaults && Array.isArray(user.patterns)) {
    patterns = user.patterns;
  } else {
    const byId = new Map<string, ClassifierPatternDef>();
    const ordered: ClassifierPatternDef[] = [];
    for (const p of user.extra_patterns || []) {
      ordered.push(p);
      if (p.id) byId.set(p.id, p);
    }
    if (Array.isArray(user.patterns)) {
      for (const p of user.patterns) {
        if (p.id) byId.set(p.id, p);
        else ordered.push(p);
      }
    }
    for (const dp of def.patterns) {
      if (dp.id && byId.has(dp.id)) {
        const override = byId.get(dp.id)!;
        if (!ordered.includes(override)) ordered.push(override);
        byId.delete(dp.id);
      } else {
        ordered.push(dp);
      }
    }
    for (const leftover of byId.values()) {
      if (!ordered.includes(leftover)) ordered.push(leftover);
    }
    patterns = ordered;
  }

  return {
    processor_prefixes,
    inflow_patterns: {
      payroll: user.inflow_patterns?.payroll || def.inflow_patterns.payroll,
      equity: user.inflow_patterns?.equity || def.inflow_patterns.equity,
    },
    card_credit_pattern: user.card_credit_pattern || def.card_credit_pattern,
    patterns,
  };
}

// ============================================================================
// Travel Rules (config/travel_rules.json + Config/travel_rules.json)
// ============================================================================

export function loadTravelRulesConfig(configDir = ""): TravelRulesConfig {
  const def = loadDefaultJson<TravelRulesConfig>("travel_rules.json");
  if (!configDir) return def;
  const user = readJsonSafe<
    Partial<TravelRulesConfig> & {
      extra_online_exclusions?: string[];
      extra_booking_anchor_keywords?: string[];
    }
  >(path.join(configDir, "travel_rules.json"));
  if (!user) return def;

  const exclusions = user.online_exclusions
    ? user.online_exclusions
    : [...new Set([...def.online_exclusions, ...(user.extra_online_exclusions || [])])];

  const bookingAnchors = user.booking_anchor_keywords
    ? user.booking_anchor_keywords
    : [...new Set([...def.booking_anchor_keywords, ...(user.extra_booking_anchor_keywords || [])])];

  return {
    online_exclusions: exclusions,
    rideshare_include_pattern: user.rideshare_include_pattern || def.rideshare_include_pattern,
    rideshare_exclude_keywords: user.rideshare_exclude_keywords || def.rideshare_exclude_keywords,
    foreign_rideshare_keywords: user.foreign_rideshare_keywords || def.foreign_rideshare_keywords,
    booking_anchor_keywords: bookingAnchors,
    default_demo_home: {
      home_city_keywords: user.default_demo_home?.home_city_keywords || def.default_demo_home.home_city_keywords,
      home_zips: user.default_demo_home?.home_zips || def.default_demo_home.home_zips,
    },
  };
}

// ============================================================================
// Subscriptions Config (config/subscriptions.json + Config/subscriptions.json)
// ============================================================================

export function loadSubscriptionsConfig(configDir = ""): SubscriptionsConfig {
  const def = loadDefaultJson<SubscriptionsConfig>("subscriptions.json");
  if (!configDir) return def;
  const user = readJsonSafe<
    Partial<SubscriptionsConfig> & {
      extra_cancellation_guides?: CancelGuideEntry[];
      replace_defaults?: boolean;
    }
  >(path.join(configDir, "subscriptions.json"));
  if (!user) return def;

  let guides: CancelGuideEntry[];
  if (user.replace_defaults && Array.isArray(user.cancellation_guides)) {
    guides = user.cancellation_guides;
  } else {
    const byId = new Map<string, CancelGuideEntry>();
    for (const g of def.cancellation_guides) {
      byId.set((g.id || g.pattern).toLowerCase(), g);
    }
    for (const g of [...(user.cancellation_guides || []), ...(user.extra_cancellation_guides || [])]) {
      byId.set((g.id || g.pattern).toLowerCase(), g);
    }
    guides = [...byId.values()];
  }

  return {
    annual_hint_pattern: user.annual_hint_pattern || def.annual_hint_pattern,
    cut_hint_pattern: user.cut_hint_pattern || def.cut_hint_pattern,
    price_hike_threshold: typeof user.price_hike_threshold === "number" ? user.price_hike_threshold : def.price_hike_threshold,
    min_annual_amount: typeof user.min_annual_amount === "number" ? user.min_annual_amount : def.min_annual_amount,
    cancellation_guides: guides,
  };
}

// ============================================================================
// Bank Formats Config (config/bank_formats.json + Config/bank_formats.json)
// ============================================================================

export function loadBankFormatsConfig(configDir = ""): BankFormatsConfig {
  const def = loadDefaultJson<BankFormatsConfig>("bank_formats.json");
  if (!configDir) return def;
  const user = readJsonSafe<
    Partial<BankFormatsConfig> & {
      extra_internal_payment_patterns?: string[];
      extra_checking_filename_patterns?: string[];
      extra_checking_header_columns?: string[];
      extra_negative_purchase_bank_patterns?: string[];
    }
  >(path.join(configDir, "bank_formats.json"));
  if (!user) return def;

  return {
    supported_extensions: user.supported_extensions || def.supported_extensions,
    llm_only_extensions: user.llm_only_extensions || def.llm_only_extensions,
    internal_payment_patterns: user.internal_payment_patterns
      ? user.internal_payment_patterns
      : [...def.internal_payment_patterns, ...(user.extra_internal_payment_patterns || [])],
    checking_header_columns: user.checking_header_columns
      ? user.checking_header_columns
      : [...def.checking_header_columns, ...(user.extra_checking_header_columns || [])],
    checking_filename_patterns: user.checking_filename_patterns
      ? user.checking_filename_patterns
      : [...def.checking_filename_patterns, ...(user.extra_checking_filename_patterns || [])],
    negative_purchase_bank_patterns: user.negative_purchase_bank_patterns
      ? user.negative_purchase_bank_patterns
      : [...def.negative_purchase_bank_patterns, ...(user.extra_negative_purchase_bank_patterns || [])],
    column_aliases: {
      date: user.column_aliases?.date || def.column_aliases.date,
      merchant: user.column_aliases?.merchant || def.column_aliases.merchant,
      amount: user.column_aliases?.amount || def.column_aliases.amount,
      debit: user.column_aliases?.debit || def.column_aliases.debit,
      credit: user.column_aliases?.credit || def.column_aliases.credit,
      category: user.column_aliases?.category || def.column_aliases.category,
    },
    day_first_locale_prefixes: user.day_first_locale_prefixes || def.day_first_locale_prefixes,
    currency_strip_prefixes: user.currency_strip_prefixes || def.currency_strip_prefixes,
  };
}

// ============================================================================
// E-Commerce Config (config/ecommerce.json + Config/ecommerce.json)
// ============================================================================

export function loadEcommerceConfig(configDir = ""): EcommerceConfig {
  const def = loadDefaultJson<EcommerceConfig>("ecommerce.json");
  if (!configDir) return def;
  const user = readJsonSafe<
    Partial<EcommerceConfig> & {
      extra_vendors?: EcommerceVendorDef[];
      replace_defaults?: boolean;
    }
  >(path.join(configDir, "ecommerce.json"));
  if (!user) return def;

  if (user.replace_defaults && Array.isArray(user.vendors)) {
    return { vendors: user.vendors };
  }
  const byId = new Map<string, EcommerceVendorDef>();
  for (const v of def.vendors || []) byId.set(v.id.toLowerCase(), v);
  for (const v of [...(user.vendors || []), ...(user.extra_vendors || [])]) {
    if (v?.id && v?.pattern) byId.set(v.id.toLowerCase(), v);
  }
  return { vendors: [...byId.values()] };
}

// ============================================================================
// User Merchant Mapping Rules (Config/merchant_rules.json)
// ============================================================================

export function loadMerchantRulesConfig(configDir: string): MerchantRule[] | null {
  if (!configDir) return null;
  const filePath = path.join(configDir, "merchant_rules.json");
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rules) ? parsed.rules : null;
      if (list) return list as MerchantRule[];
    }
  } catch (e) {
    console.error("Failed to read Config/merchant_rules.json:", e);
  }
  return null;
}

export function saveMerchantRulesConfig(configDir: string, rules: MerchantRule[]): string {
  if (!configDir) return "";
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = path.join(configDir, "merchant_rules.json");
  fs.writeFileSync(
    filePath,
    JSON.stringify({ schema_version: 1, updated_at: new Date().toISOString(), rules }, null, 2),
    "utf8"
  );
  return filePath;
}
