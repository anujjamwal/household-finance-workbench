// Shared cross-year Config/ store (parallel to Statements/ and Analyses/)
// Persists:
//   - Config/categories.json      (customizable breakdown parent categories, sublevels, icons, colors, default tags & aliases)
//   - Config/merchant_rules.json  (cross-year Substring & Regex merchant mapping + taggable rules used during processing)

import fs from "node:fs";
import path from "node:path";

export interface CategorySublevel {
  id: string;
  name: string;
  full_name: string;
  tags: string[];
  aliases?: string[];
}

export interface CategoryGroup {
  id: string;
  name: string;
  tier: string;
  icon: string;
  color: string;
  tags: string[];
  sublevels: CategorySublevel[];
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
}

export const SUPPORTED_CURRENCIES: CurrencyPreset[] = [
  { code: "USD", label: "USD — US Dollar ($)", symbol: "$", defaultLocale: "en-US" },
  { code: "INR", label: "INR — Indian Rupee (₹)", symbol: "₹", defaultLocale: "en-IN" },
  { code: "CAD", label: "CAD — Canadian Dollar (CA$)", symbol: "CA$", defaultLocale: "en-CA" },
  { code: "EUR", label: "EUR — Euro (€)", symbol: "€", defaultLocale: "de-DE" },
  { code: "GBP", label: "GBP — British Pound (£)", symbol: "£", defaultLocale: "en-GB" },
  { code: "AUD", label: "AUD — Australian Dollar (A$)", symbol: "A$", defaultLocale: "en-AU" },
  { code: "SGD", label: "SGD — Singapore Dollar (S$)", symbol: "S$", defaultLocale: "en-SG" },
  { code: "AED", label: "AED — UAE Dirham (AED)", symbol: "AED", defaultLocale: "en-AE" },
  { code: "JPY", label: "JPY — Japanese Yen (¥)", symbol: "¥", defaultLocale: "ja-JP" },
];

export function resolveCurrencyLocale(currency?: string, locale?: string): { currency: string; locale: string; symbol: string } {
  const code = (currency || "USD").trim().toUpperCase();
  const preset = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  const resolvedCode = preset ? preset.code : /^[A-Z]{3}$/.test(code) ? code : "USD";
  const resolvedLocale = (locale && locale.trim() && locale !== "auto") ? locale.trim() : (preset?.defaultLocale || "en-US");
  const symbol = preset?.symbol || resolvedCode;
  return { currency: resolvedCode, locale: resolvedLocale, symbol };
}

export function formatMoney(amount: number, currency = "USD", locale = "", decimals = 2): string {
  const { currency: c, locale: loc, symbol } = resolveCurrencyLocale(currency, locale);
  const val = Number.isFinite(amount) ? amount : 0;
  const maxFrac = c === "JPY" ? 0 : decimals;
  try {
    if (c === "CAD" || c === "AUD" || c === "SGD") {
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
    return `${val < 0 ? "-" : ""}${symbol}${Math.abs(val).toLocaleString("en-US", { minimumFractionDigits: maxFrac, maximumFractionDigits: maxFrac })}`;
  }
}

export function slugifyId(input: string): string {
  return (input || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "item";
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

export const DEFAULT_CATEGORY_TAXONOMY: CategoryGroup[] = [
  {
    id: "housing",
    name: "Housing",
    tier: "1. Core Household Living",
    icon: "🏠",
    color: "#3b82f6",
    tags: ["housing"],
    sublevels: [
      {
        id: "housing-mortgage",
        name: "Mortgage, Rent & HOA",
        full_name: "Housing — Mortgage, Rent & HOA",
        tags: ["housing-mortgage"],
        aliases: ["Mortgage", "Rent", "HOA"],
      },
    ],
  },
  {
    id: "kids",
    name: "Kids & Childcare",
    tier: "1. Core Household Living",
    icon: "👶",
    color: "#ec4899",
    tags: ["kids"],
    sublevels: [
      {
        id: "kids-childcare",
        name: "Childcare & Kids Activities",
        full_name: "Childcare & Kids Activities",
        tags: ["childcare"],
      },
    ],
  },
  {
    id: "dining",
    name: "Dining",
    tier: "1. Core Household Living",
    icon: "🍽️",
    color: "#f97316",
    tags: ["dining"],
    sublevels: [
      {
        id: "dining-restaurants",
        name: "Restaurants & Dining",
        full_name: "Dining — Restaurants & Dining",
        tags: ["restaurant"],
        aliases: [
          "Restaurants & Dining",
          "Coffee, Cafes & Bakeries",
          "Dining — Restaurants, Cafes & Bakeries",
          "Restaurant and Dining",
        ],
      },
      {
        id: "dining-delivery",
        name: "Food Delivery",
        full_name: "Dining — Food Delivery",
        tags: ["food-delivery"],
        aliases: ["Food Delivery (Grubhub & Uber Eats)", "Food Delivery"],
      },
    ],
  },
  {
    id: "groceries",
    name: "Groceries & Markets",
    tier: "1. Core Household Living",
    icon: "🛒",
    color: "#10b981",
    tags: ["groceries"],
    sublevels: [
      {
        id: "groceries-supermarkets",
        name: "Groceries & Supermarkets",
        full_name: "Groceries & Supermarkets",
        tags: ["supermarket"],
      },
    ],
  },
  {
    id: "travel",
    name: "Travel",
    tier: "1. Core Household Living",
    icon: "✈️",
    color: "#06b6d4",
    tags: ["travel"],
    sublevels: [
      {
        id: "travel-airfare",
        name: "Airfare & Airlines",
        full_name: "Travel — Airfare & Airlines",
        tags: ["airfare"],
      },
      {
        id: "travel-hotels",
        name: "Hotels, Resorts & Lodging",
        full_name: "Travel — Hotels, Resorts & Lodging",
        tags: ["hotel-lodging"],
      },
      {
        id: "travel-rental-rail",
        name: "Rental Cars, Rail & Visitor Insurance",
        full_name: "Travel — Rental Cars, Rail & Visitor Insurance",
        tags: ["travel-transit-ins"],
      },
      {
        id: "travel-in-trip",
        name: "In-Trip Dining, Groceries & Local",
        full_name: "Travel — In-Trip Dining, Groceries & Local",
        tags: ["travel-trip"],
      },
    ],
  },
  {
    id: "transportation",
    name: "Transportation",
    tier: "1. Core Household Living",
    icon: "🚗",
    color: "#64748b",
    tags: ["transportation"],
    sublevels: [
      {
        id: "transport-auto",
        name: "Auto Loans, Gas & Parking",
        full_name: "Transportation — Auto Loans, Gas & Parking",
        tags: ["auto-gas"],
      },
      {
        id: "transport-rideshare",
        name: "Uber, Rideshare & Transit",
        full_name: "Transportation — Uber, Rideshare & Transit",
        tags: ["uber-rideshare"],
      },
    ],
  },
  {
    id: "retail",
    name: "Retail, Amazon & Home",
    tier: "1. Core Household Living",
    icon: "📦",
    color: "#8b5cf6",
    tags: ["retail-amazon"],
    sublevels: [
      {
        id: "retail-general",
        name: "Retail, Amazon & Personal Care",
        full_name: "Retail, Amazon & Personal Care",
        tags: ["shopping"],
      },
    ],
  },
  {
    id: "clothes",
    name: "Clothes & Apparel",
    tier: "1. Core Household Living",
    icon: "👕",
    color: "#d946ef",
    tags: ["clothes-apparel"],
    sublevels: [
      {
        id: "clothes-apparel",
        name: "Clothes, Shoes & Apparel",
        full_name: "Clothes, Shoes & Apparel",
        tags: ["apparel"],
      },
    ],
  },
  {
    id: "utilities",
    name: "Utilities & Storage",
    tier: "1. Core Household Living",
    icon: "⚡",
    color: "#eab308",
    tags: ["utilities"],
    sublevels: [
      {
        id: "utilities-telecom",
        name: "Utilities, Telecom & Storage",
        full_name: "Utilities, Telecom & Storage",
        tags: ["telecom"],
      },
    ],
  },
  {
    id: "insurance",
    name: "Insurance",
    tier: "1. Core Household Living",
    icon: "🛡️",
    color: "#0ea5e9",
    tags: ["insurance"],
    sublevels: [
      {
        id: "insurance-policies",
        name: "Insurance (Home, Auto & Umbrella)",
        full_name: "Insurance (Home, Auto & Umbrella)",
        tags: ["policies"],
      },
    ],
  },
  {
    id: "subscriptions",
    name: "Subscriptions & Fees",
    tier: "1. Core Household Living",
    icon: "🔁",
    color: "#6366f1",
    tags: ["subscription"],
    sublevels: [
      {
        id: "subscriptions-media",
        name: "Subscriptions, Media, AI Tools & Card Fees",
        full_name: "Subscriptions, Media, AI Tools & Card Fees",
        tags: ["recurring"],
      },
    ],
  },
  {
    id: "electronics",
    name: "Electronics & Tech",
    tier: "1. Core Household Living",
    icon: "💻",
    color: "#14b8a6",
    tags: ["electronics"],
    sublevels: [
      {
        id: "electronics-hardware",
        name: "Electronics & Tech Hardware",
        full_name: "Electronics & Tech Hardware",
        tags: ["tech"],
      },
    ],
  },
  {
    id: "healthcare",
    name: "Healthcare & Pharmacy",
    tier: "1. Core Household Living",
    icon: "🩺",
    color: "#ef4444",
    tags: ["healthcare"],
    sublevels: [
      {
        id: "healthcare-wellness",
        name: "Healthcare, Pharmacy & Wellness",
        full_name: "Healthcare, Pharmacy & Wellness",
        tags: ["medical"],
      },
    ],
  },
  {
    id: "entertainment",
    name: "Entertainment & Rec",
    tier: "1. Core Household Living",
    icon: "🎟️",
    color: "#22c55e",
    tags: ["entertainment"],
    sublevels: [
      {
        id: "entertainment-rec",
        name: "Entertainment & Recreation",
        full_name: "Entertainment & Recreation",
        tags: ["recreation"],
      },
    ],
  },
  {
    id: "gifts",
    name: "Gifts, Charity & Misc",
    tier: "1. Core Household Living",
    icon: "🎁",
    color: "#a855f7",
    tags: ["gifts-misc"],
    sublevels: [
      {
        id: "gifts-misc",
        name: "Gifts, Charity & Misc",
        full_name: "Gifts, Charity & Misc",
        tags: ["misc"],
      },
    ],
  },
  {
    id: "capital-build",
    name: "Home Build & Major Capital",
    tier: "2. Custom Home Build & Major Capital",
    icon: "🏗️",
    color: "#8b5cf6",
    tags: ["capital"],
    sublevels: [
      {
        id: "capital-home-build",
        name: "Home Build, Remodel & Major Purchases",
        full_name: "Home Build, Remodel & Major Purchases",
        tags: ["home-build"],
      },
    ],
  },
  {
    id: "business",
    name: "Business & Side Venture",
    tier: "3. Business & Side Venture",
    icon: "💼",
    color: "#06b6d4",
    tags: ["business"],
    sublevels: [
      {
        id: "business-ops",
        name: "Business Operations & Supplies",
        full_name: "Business Operations & Supplies",
        tags: ["llc"],
      },
    ],
  },
  {
    id: "taxes-wealth",
    name: "Taxes, Remittances & Wealth",
    tier: "4. Taxes, Remittances & Wealth",
    icon: "🏛️",
    color: "#f59e0b",
    tags: ["taxes-wealth"],
    sublevels: [
      {
        id: "taxes-fed-county",
        name: "Federal & County Taxes",
        full_name: "Federal & County Taxes",
        tags: ["taxes"],
      },
      {
        id: "remittances",
        name: "International Remittances",
        full_name: "International Remittances",
        tags: ["remittance"],
      },
      {
        id: "investments",
        name: "Investments & Brokerage",
        full_name: "Investments & Brokerage",
        tags: ["investing"],
      },
    ],
  },
];

// Validate a MerchantRule pattern (substring, explicit regex, or /pattern/flags literal)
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

export interface CategoryLookup {
  normalizeCategory(rawCat: string): string;
  getTagsForCategory(cat: string): string[];
  getTierForCategory(cat: string): string | undefined;
  getGroupForCategory(cat: string): { group: CategoryGroup; sublevel?: CategorySublevel } | undefined;
  allCategoryNames: string[];
}

export function buildCategoryLookup(groups: CategoryGroup[]): CategoryLookup {
  const aliasMap = new Map<string, string>();
  const tagMap = new Map<string, string[]>();
  const tierMap = new Map<string, string>();
  const groupMap = new Map<string, { group: CategoryGroup; sublevel?: CategorySublevel }>();
  const allNames = new Set<string>();

  for (const g of groups) {
    const parentTags = normalizeTagList(g.tags);
    if (g.sublevels.length === 0) {
      allNames.add(g.name);
      aliasMap.set(g.name.toLowerCase(), g.name);
      tagMap.set(g.name.toLowerCase(), parentTags);
      tierMap.set(g.name.toLowerCase(), g.tier);
      groupMap.set(g.name.toLowerCase(), { group: g });
    } else {
      aliasMap.set(g.name.toLowerCase(), g.sublevels[0].full_name);
      for (const s of g.sublevels) {
        const full = s.full_name || formatSublevelFullName(g.name, s.name);
        const mergedTags = normalizeTagList([...parentTags, ...(s.tags || [])]);
        allNames.add(full);
        aliasMap.set(full.toLowerCase(), full);
        aliasMap.set(s.name.toLowerCase(), full);
        for (const al of s.aliases || []) {
          if (al) aliasMap.set(al.trim().toLowerCase(), full);
        }
        tagMap.set(full.toLowerCase(), mergedTags);
        tierMap.set(full.toLowerCase(), g.tier);
        groupMap.set(full.toLowerCase(), { group: g, sublevel: s });
      }
    }
  }

  return {
    normalizeCategory(rawCat: string): string {
      const c = (rawCat || "").trim();
      if (!c) return c;
      return aliasMap.get(c.toLowerCase()) || c;
    },
    getTagsForCategory(cat: string): string[] {
      const norm = aliasMap.get((cat || "").trim().toLowerCase()) || (cat || "").trim();
      return tagMap.get(norm.toLowerCase()) || [];
    },
    getTierForCategory(cat: string): string | undefined {
      const norm = aliasMap.get((cat || "").trim().toLowerCase()) || (cat || "").trim();
      return tierMap.get(norm.toLowerCase());
    },
    getGroupForCategory(cat: string) {
      const norm = aliasMap.get((cat || "").trim().toLowerCase()) || (cat || "").trim();
      return groupMap.get(norm.toLowerCase());
    },
    allCategoryNames: [...allNames].sort(),
  };
}

export function loadCategoriesConfig(configDir: string): CategoryGroup[] {
  if (configDir) {
    const filePath = path.join(configDir, "categories.json");
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.categories) ? parsed.categories : null;
        if (list && list.length > 0) return list as CategoryGroup[];
      }
    } catch (e) {
      console.error("Failed to read Config/categories.json:", e);
    }
  }
  return JSON.parse(JSON.stringify(DEFAULT_CATEGORY_TAXONOMY)) as CategoryGroup[];
}

export function saveCategoriesConfig(configDir: string, categories: CategoryGroup[]): string {
  if (!configDir) return "";
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = path.join(configDir, "categories.json");
  fs.writeFileSync(
    filePath,
    JSON.stringify({ schema_version: 1, updated_at: new Date().toISOString(), categories }, null, 2),
    "utf8"
  );
  return filePath;
}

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
