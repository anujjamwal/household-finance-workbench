// Deterministic Vendor Unmasking, Categorization & Semantic Tagging Engine
// Stage 1 (0-token, repeatable) runs automatically on every statement reprocess;
// ambiguous/unmatched items are queued cleanly for Stage 2 LLM classification.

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

const PROCESSOR_PREFIXES = [
  /^AplPay\s+/i,
  /^APLPAY\s+/i,
  /^TST\*\s*/i,
  /^TST-/i,
  /^SQ\s*\*\s*/i,
  /^SP\s+/i,
  /^BT\*/i,
  /^FS\s*\*\s*/i,
  /^FH\*\s*/i,
  /^IC\*\s*/i,
  /^CS\s*\*\s*/i,
  /^ING\*/i,
  /^VIVA\*/i,
  /^GPS\*/i,
  /^SUMUP\s*\*\s*/i,
  /^PAYPAL\s*\*\s*/i,
  /^CCA\*/i,
  /^GOOGLE\s*\*/i,
  /^PY\s*\*/i,
  /^PP\*/i,
  /^DD\s*\*\s*/i,
  /^UE\s*\*\s*/i,
];

export function unmaskVendor(raw: string): { clean: string; wasUnmasked: boolean } {
  let s = (raw || "").trim();
  // Strip trailing MM/DD/YYYY date appended by some bank statements
  s = s.replace(/\s+\d{2}\/\d{2}\/\d{4}$/, "").trim();
  let wasUnmasked = false;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const rx of PROCESSOR_PREFIXES) {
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

// High-precision deterministic category patterns
const PATTERNS: Array<{
  tier: string;
  category: string;
  tag: string;
  rx: RegExp;
  amexCats?: string[];
  appleCats?: string[];
}> = [
  // Tier 4: Taxes, Remittances & Investments
  {
    tier: "4. Taxes, Remittances & Wealth",
    category: "Federal & County Taxes",
    tag: "taxes",
    rx: /\b(IRS[- ]?USATAXPYMT|INTERNAL REVENUE|US TREASURY TAX|FRANCHISE TAX|STATE TAX|COUNTY TAX|DTA\s*-\s*TAX|PROPERTY TAX|TURBOTAX)\b/i,
  },
  {
    tier: "4. Taxes, Remittances & Wealth",
    category: "International Remittances",
    tag: "remittance",
    rx: /\b(XOOM|WISE\s+INC|TRANSFERWISE|REMITLY|WESTERN UNION|WORLDREMIT|MONEYGRAM)\b/i,
  },
  {
    tier: "4. Taxes, Remittances & Wealth",
    category: "Investments & Brokerage",
    tag: "investing",
    rx: /\b(VANGUARD|FIDELITY BROKERAGE|CHARLES SCHWAB|BETTERMENT|WEALTHFRONT|ROBINHOOD|COINBASE|TREASURYDIRECT|529 PLAN|401K)\b/i,
  },

  // Tier 1: Housing & Mortgage
  {
    tier: "1. Core Household Living",
    category: "Housing — Mortgage, Rent & HOA",
    tag: "housing-mortgage",
    rx: /\b(MORTGAGE|ROCKET MORT|TRUIST MTG|M&T BANK|CHASE HOME|WELLS FARGO HOME|PENNYMAC|MR\.?\s*COOPER|FREEDOM MTG|NEWREZ|LOANCARE|RENT PAYMENT|APARTMENTS|CONDO ASSOC|HOA\s|HOMEOWNERS ASSOC|PROPERTY MGMT|BILT RENT)\b/i,
  },

  // Tier 1: Insurance
  {
    tier: "1. Core Household Living",
    category: "Insurance (Home, Auto & Umbrella)",
    tag: "insurance",
    rx: /\b(ERIEINSURANCE|ERIE INS|GEICO|PROGRESSIVE INS|STATE FARM|ALLSTATE|USAA INS|LIBERTY MUTUAL|FARMERS INS|LEMONADE INS|CHUBB INS|TRAVELERS INS|NATIONWIDE INS|AMICA)\b/i,
  },

  // Tier 1: Travel — Airfare, Hotels, Rental/Rail/Visitor Insurance
  {
    tier: "1. Core Household Living",
    category: "Travel — Airfare & Airlines",
    tag: "airfare",
    rx: /\b(UNITED AIRLINES|DELTA AIR|AMERICAN AIR|SOUTHWEST AIR|JETBLUE|ALASKA AIR|FRONTIER AIRLINES|SPIRIT AIR|QATAR AIRWAYS|KLM ROYAL DUTCH|PORTER AIRLINES|LUFTHANSA|BRITISH AIRWAYS|AIR FRANCE|EMIRATES|AIR INDIA|SINGAPORE AIR|AIR CANADA|WESTJET|FLAIR AIR|INDIGO AIR(LINES)?|INTERGLOBE|VISTARA|AKASA AIR|SPICEJET|MAKEMYTRIP|CLEARTRIP|YATRA|ANA AIR|JAL |AMERICAN EXPRESS TRA|EXPEDIA AIR|FLIGHT)\b/i,
    amexCats: ["Travel-Airline"],
  },
  {
    tier: "1. Core Household Living",
    category: "Travel — Hotels, Resorts & Lodging",
    tag: "hotel-lodging",
    rx: /\b(BOOKING\.COM|AIRBNB|VRBO|AGODA|PRICELINE|HOTELS\.COM|EXPEDIA|MARRIOTT|HILTON|HYATT|IHG|SHERATON|WESTIN|RITZ[- ]CARLTON|FOUR SEASONS|HOLIDAY INN|HAMPTON INN|COURTYARD BY|RESIDENCE INN|FAIRFIELD INN|DOUBLETREE|EMBASSY SUITES|WALDORF|TAJ\s|INDIAN HOTEL|RESORT|LODGING|MOTEL|HOSTEL)\b/i,
    amexCats: ["Travel-Lodging", "Travel-Travel Agencies"],
  },
  {
    tier: "1. Core Household Living",
    category: "Travel — Rental Cars, Rail & Visitor Insurance",
    tag: "travel-transit-ins",
    rx: /\b(ENTERPRISE RENT|ENTERPRISE\s+\d|HERTZ CAR|AVIS RENT|BUDGET RENT|ALAMO RENT|NATIONAL CAR|SIXT |TURO|AMTRAK|OEBB|DB VERTRIEB|EUROSTAR|SBB CFF|TRAWICK INTERNATIONA|IMG INSURANCE|ALLIANZ TRAVEL|WORLD NOMADS|QATAR DUTY FREE|DUTY FREE)\b/i,
    amexCats: ["Travel-Vehicle Rental", "Transportation-Rail Services"],
  },

  // Tier 1: Transport — Rideshare & Transit (Uber, Lyft, Ola, Rapido, Presto, Metro, etc.)
  {
    tier: "1. Core Household Living",
    category: "Transportation — Uber, Rideshare & Transit",
    tag: "uber-rideshare",
    rx: /(^UBER$|UBER\s+TRIP|UBERBV|\bLYFT\b|\bOLA\s*CAB|\bOLACABS\b|\bRAPIDO\b|\bNAMMA YATRI\b|\bBMTC\b|\bBMRCL\b|\bIRCTC\b|\bVIA RAIL\b|\bTTC\b|\bGO TRANSIT\b|\bTRANSLINK\b|\bOC TRANSPO\b|\bGRAB\s*(RIDE|TAXI)?\b|\bBOLT\b|\bWAYMO\b|\bMETRO\b|WMATA|SMARTRIP|PRESTO\s|MTA\s|BART\s|CLIPPER CARD|OYSTER CARD|METROPOLITAN WASHING|AIRPORT PARKING|TAXI|CAB\s)/i,
    amexCats: ["Transportation-Taxis & Coach"],
  },

  // Tier 1: Transport — Auto Loans, Gas & Parking
  {
    tier: "1. Core Household Living",
    category: "Transportation — Auto Loans, Gas & Parking",
    tag: "auto-gas",
    rx: /\b(SHELL OIL|EXXON|MOBIL|SUNOCO|CHEVRON|BP#|SHEETZ|WAWA|COSTCO GAS|CIRCLE K|SPEEDWAY|MARATHON PETRO|VALERO|7-ELEVEN FUEL|TESLA SUPERCHARGER|ELECTRIFY AMERICA|CHARGEPOINT|EZPASS|E-ZPASS|FASTRAK|SUNPASS|PARKMOBILE|SPOTHERO|PARKWHIZ|PARKPLATZ|CONTIPARK|AUTO LOAN|TOYOTA FINANCIAL|HONDA FINANCE|LEXUS FINANCIAL|JIFFY LUBE|DISCOUNT TIRE|CAR WASH)\b/i,
    amexCats: ["Transportation-Fuel", "Transportation-Parking Charges", "Transportation-Tolls & Fees"],
  },

  // Tier 1: Dining — Food Delivery
  {
    tier: "1. Core Household Living",
    category: "Dining — Food Delivery",
    tag: "food-delivery",
    rx: /\b(GRUBHUB|UBER\s*EATS|UBEREATS|DOORDASH|POSTMATES|CAVIAR|SEAMLESS|SKIPTHEDISHES|DELIVEROO|SWIGGY|ZOMATO|EATSURE|KULUD HOME DELIVERY)\b/i,
  },

  // Tier 1: Dining — Restaurants & Dining (merged with Cafes, Coffee & Bakeries)
  {
    tier: "1. Core Household Living",
    category: "Dining — Restaurants & Dining",
    tag: "cafe-bakery",
    rx: /\b(STARBUCKS|DUNKIN|PEET'S COFFEE|BLUE BOTTLE|PHILZ COFFEE|TATTE BAKERY|PARIS BAGUETTE|CAFE|CAFFE|COFFEE|BAKERY|BAECKEREI|BAGEL|GELATO|ICE CREAM|DONUT|DOUGHNUT|BOBA|TEA HOUSE|PATISSERIE|CREPE|CUPCAKE|DESSERT|PANERA BREAD|COSTA COFFEE|TIM HORTONS|PRET A MANGER|BRIDGEHEAD|KETTLEMAN)\b/i,
    amexCats: ["Restaurant-Bar & Café"],
  },

  // Tier 1: Groceries & Supermarkets
  {
    tier: "1. Core Household Living",
    category: "Groceries & Supermarkets",
    tag: "groceries",
    rx: /\b(WHOLE\s*FOODS|WHOLEFDS|TRADER JOE|SPROUTS FARMERS|WEGMANS|INSTACART|KROGER|SAFEWAY|PUBLIX|ALDI|LIDL|HARRIS TEETER|GIANT FOOD|H-E-B|MEIJER|RALPHS|VONS|ALBERTSONS|WINN-DIXIE|FOOD LION|STOP & SHOP|SHOPRITE|H MART|HMART|99 RANCH|PATEL BROTHERS|LOTTE PLAZA|SPICE DEPOT|TOPS MARKETS|SUPERMARKET|GROCERY|MARKET BASKET|FRESH MARKET|COSTCO BY INSTACART|LOBLAWS|NO FRILLS|NOFRILLS|SOBEYS|FARM BOY|FRESHCO|REAL CANADIAN SUPERSTORE|T&T SUPERMARKET|FORTINOS|ZEHRS|BLINKIT|ZEPTO|BIGBASKET|INSTAMART|DMART|RELIANCE FRESH|MORE SUPERMARKET|SPENCERS)\b/i,
    amexCats: ["Merchandise & Supplies-Groceries"],
    appleCats: ["Grocery"],
  },

  // Tier 1: Dining — Restaurants & Dining
  {
    tier: "1. Core Household Living",
    category: "Dining — Restaurants & Dining",
    tag: "restaurant",
    rx: /\b(RESTAURANT|BISTRO|GRILL|GRILLE|TAVERNA|TAVERN|STEAKHOUSE|SUSHI|RAMEN|THAI|INDIAN|CURRY|TANDOORI|KABOB|KEBAB|PIZZA|PIZZERIA|BURGER|TACO|TAQUERIA|CANTINA|CHIPOTLE|CAVA|SWEETGREEN|SHAKE SHACK|FIVE GUYS|CHICK-FIL-A|PANDA EXPRESS|NANDO'S|CHEESECAKE FACTORY|CRACKER BARREL|OLIVE GARDEN|FIRST WATCH|DINER|KITCHEN|BAR & GRILL|BREWERY|PUB|EATERY|NOODLE|PHO |BBQ|BARBEQUE|DELI|SANDWICH|SUBWAY|WENDY'S|MCDONALD'S)\b/i,
    amexCats: ["Restaurant-Restaurant"],
    appleCats: ["Restaurants", "Food & Drink"],
  },

  // Tier 1: Clothes, Shoes & Apparel
  {
    tier: "1. Core Household Living",
    category: "Clothes, Shoes & Apparel",
    tag: "clothes-apparel",
    rx: /\b(LULULEMON|NORDSTROM|NORDRACK|MACY'S|MACYS|T\.?\s*J\.?\s*MAXX|TJMAXX|MARSHALLS|DSW SHOE|NIKE|ADIDAS|PUMA|UNDER ARMOUR|FINISH\s*LINE|HELLY HANSEN|ARCTERYX|PATAGONIA|NORTH FACE|COLUMBIA SPORTSWEAR|REI\s*#|REI\.COM|ZARA|UNIQLO|OLD NAVY|GAP\s|BANANA REPUBLIC|J\.?\s*CREW|ANTHROPOLOGIE|MADEWELL|ATHLETA|VUORI|H&M\s|FOREVER 21|LOFT\s|ANN TAYLOR|BLOOMINGDALE|SAKS\s|NEIMAN|COACH\s|KATE SPADE|TORY BURCH|MICHAEL KORS|SUNGLASS HUT|RAY-BAN|FOOT LOCKER|ALLBIRDS|HOKA|NEW BALANCE|SPEEDO|CARTER'S|OSHKOSH|ROSS STORE|BURLINGTON COAT|FABINDIA|CLOTHING|APPAREL|BOUTIQUE|SHOES)\b/i,
    amexCats: ["Merchandise & Supplies-Clothing Stores"],
  },

  // Tier 1: Kids & Childcare
  {
    tier: "1. Core Household Living",
    category: "Childcare & Kids Activities",
    tag: "kids",
    rx: /\b(MONTESSORI|DAYCARE|PRESCHOOL|KINDERCARE|BRIGHT HORIZONS|GODDARD SCHOOL|PRIMROSE SCHOOL|YMCA|SWIM SCHOOL|SOCCER SHOTS|GYMNASTICS|SUMMER CAMP|KIDS CAMP|PEDIATRIC|TUITION|SCHOOL\s+LUNCH|AFTERSCHOOL|KUMON|RUSSIAN SCHOOL OF MATH)\b/i,
  },

  // Tier 1: Utilities, Telecom & Storage
  {
    tier: "1. Core Household Living",
    category: "Utilities, Telecom & Storage",
    tag: "utilities",
    rx: /\b(DOMINION ENERGY|CON EDISON|PG&E|DUKE ENERGY|COMED|SOCALGAS|WATER UTILITY|SEWER|VERIZON|AT&T|T-MOBILE|COMCAST|XFINITY|SPECTRUM|COX COMM|FIBER|MINT MOBILE|VISIBLE WIRELESS|GOOGLE FI|ROGERS COMM|BELL CANADA|TELUS|FIDO MOBILE|KOODO|FREEDOM MOBILE|HYDRO ONE|ENBRIDGE|TORONTO HYDRO|BC HYDRO|JIO\s|RELIANCE JIO|AIRTEL|BHARTI AIRTEL|ACT FIBERNET|BESCOM|BWSSB|TATA POWER|ADANI ELECTRICITY|PUBLIC STORAGE|EXTRA SPACE STORAGE|CUBESMART|LIFE STORAGE|U-HAUL)\b/i,
    amexCats: ["Communications-Cable & Internet Comm"],
  },

  // Tier 1: Subscriptions, Media, AI Tools & Card Fees
  {
    tier: "1. Core Household Living",
    category: "Subscriptions, Media, AI Tools & Card Fees",
    tag: "subscription",
    rx: /\b(NETFLIX|HULU|DISNEY\+|DISNEY PLUS|SPOTIFY|YOUTUBE\s*PREMI|YT PRIMETIME|APPLE\.COM\/BILL|APPLE SERVICES|ICLOUD|CLAUDE|ANTHROPIC|OPENAI|CHATGPT|GITHUB|CURSOR|GOOGLE ONE|AMAZON PRIME|AUDIBLE|AMAZON KIDS|WALMART\+|WMT PLUS|UBER ONE|SLING TV|PEACOCK|PARAMOUNT\+|HBO MAX|MAX\.COM|NYTIMES|NEW YORK TIMES|WSJ|WALL STREET JOURNAL|GOODRX|DEEPSTASH|CLEAR\s*\*?CLEARME|ANNUAL\s+FEE|MEMBERSHIP\s+FEE|INSTACART\+|PELOTON|STRAVA|DROPBOX|1PASSWORD|NOTION)\b/i,
  },

  // Tier 1: Healthcare, Pharmacy & Wellness
  {
    tier: "1. Core Household Living",
    category: "Healthcare, Pharmacy & Wellness",
    tag: "healthcare",
    rx: /\b(CVS\s*PHARM|WALGREENS|WALGREEN|RITE AID|SHOPPERS DRUG|APOLLO PHARM|DM-FIL|DM DROGERIE|QUEST DIAGNOSTICS|LABCORP|HOSPITAL|MEDICAL CENTER|URGENT CARE|CLINIC|DENTAL|DENTIST|ORTHODONT|OPTOMETR|VISION|DERMATOLOG|PHARMACY|THERAPY|CHIROPRACT|EQUINOX|LIFETIME FITNESS|ORANGE THEORY|PLANET FITNESS|HEALTHCARE)\b/i,
    amexCats: ["Merchandise & Supplies-Pharmacies", "Business Services-Health Care Services"],
  },

  // Tier 1: Electronics & Tech Hardware
  {
    tier: "1. Core Household Living",
    category: "Electronics & Tech Hardware",
    tag: "electronics",
    rx: /\b(APPLE STORE|BEST BUY|BESTBUY|B&H PHOTO|MICRO CENTER|NEWEGG|EPSON STORE|BOSE CORP|SONOS|SAMSUNG\.COM|DELL\.COM|LENOVO|LOGITECH|SYNOLOGY|UBIQUITI|WWW\.UI\.COM)\b/i,
    amexCats: ["Merchandise & Supplies-Computer Supplies"],
  },

  // Tier 1: Entertainment & Recreation
  {
    tier: "1. Core Household Living",
    category: "Entertainment & Recreation",
    tag: "entertainment",
    rx: /\b(AMC THEATR|REGAL CINEMA|ALAMO DRAFTHOUSE|TICKETMASTER|STUBHUB|SEATGEEK|LIVE NATION|MUSEUM|AQUARIUM|ZOO|BOTANICAL GARDEN|BOWLING|TOP GOLF|GOLF CLUB|SKI RESORT|THEME PARK|DISNEYLAND|UNIVERSAL STUDIOS|STATE PARK|NATIONAL PARK)\b/i,
    amexCats: ["Entertainment-Other Entertainment"],
  },

  // Tier 1: Known General Retail & Amazon (deterministic retail — NOT unmapped!)
  {
    tier: "1. Core Household Living",
    category: "Retail, Amazon & Personal Care",
    tag: "retail-amazon",
    rx: /\b(AMAZON|AMZN|FLIPKART|MYNTRA|NYKAA|AJIO|MEESHO|CROMA|CANADIAN TIRE|WINNERS|DOLLARAMA|SHOPPERS DRUG|TARGET|WAL-?MART|COSTCO\s*WHSE|WWW\s*COSTCO|SAM'S CLUB|HOME DEPOT|LOWE'S|IKEA|WAYFAIR|CRATE\s*&\s*BARREL|POTTERY BARN|WEST ELM|WILLIAMS-SONOMA|CONTAINER STORE|DOLLAR TREE|FIVE BELOW|SEPHORA|ULTA|BATH & BODY|BARNES & NOBLE|INDIGO\s+\d|TEMU|ETSY|EBAY|OFFICE DEPOT|STAPLES|UPS STORE|USPS|FEDEX)\b/i,
  },
];

export function classifyDeterministic(input: {
  raw_merchant: string;
  amex_category?: string;
  apple_category?: string;
  flow?: string;
  foreign_spend?: string;
  uber_zip?: string;
  passenger?: string;
}): DeterministicResult {
  const { clean, wasUnmasked } = unmaskVendor(input.raw_merchant);
  const hay = `${input.raw_merchant} ${clean}`.toUpperCase();
  const tags = new Set<string>();
  if (wasUnmasked) tags.add("unmasked-processor");
  if (input.foreign_spend) tags.add("foreign-currency");

  // Inflows
  if (input.flow === "inflow") {
    tags.add("inflow");
    return {
      unmasked_merchant: clean,
      was_unmasked: wasUnmasked,
      tier: "0. External Inflows",
      category: /PAYROLL|SALARY|DIRECT DEP/i.test(hay) ? "Payroll & Salary" : /SCHWAB|FIDELITY|VANGUARD|E\*TRADE|MORGAN STANLEY|WIRE/i.test(hay) ? "Equity & Brokerage Wires" : "Deposits & Other Inflows",
      tags: [...tags].sort(),
      classification_source: "deterministic",
      confidence: "high",
    };
  }

  // Statement credits / card perks
  if (/AMEX\s+AIRLINE|PLATINUM\s+.*CREDIT|RESY CREDIT|DIGITAL ENTERTAINMENT CREDIT|PAY WITH POINTS|DAILY CASH ADJUSTMENT|STATEMENT CREDIT|CASHBACK/i.test(hay)) {
    tags.add("card-credit");
    return {
      unmasked_merchant: clean,
      was_unmasked: wasUnmasked,
      tier: "1. Core Household Living",
      category: "Card Credits & Rewards Offsets",
      tags: [...tags].sort(),
      classification_source: "deterministic",
      confidence: "high",
    };
  }

  // Pass 1: Explicit keyword regex match (high confidence)
  for (const p of PATTERNS) {
    if (p.rx.test(hay)) {
      tags.add(p.tag);
      if (p.category.startsWith("Dining")) tags.add("dining");
      return {
        unmasked_merchant: clean,
        was_unmasked: wasUnmasked,
        tier: p.tier,
        category: p.category,
        tags: [...tags].sort(),
        classification_source: "deterministic",
        confidence: "high",
      };
    }
  }

  // Pass 2: Native AMEX or Apple Card category match (medium-high confidence)
  const amx = (input.amex_category || "").trim();
  const apl = (input.apple_category || "").trim();
  for (const p of PATTERNS) {
    if ((amx && p.amexCats?.includes(amx)) || (apl && p.appleCats?.includes(apl))) {
      tags.add(p.tag);
      if (p.category.startsWith("Dining")) tags.add("dining");
      return {
        unmasked_merchant: clean,
        was_unmasked: wasUnmasked,
        tier: p.tier,
        category: p.category,
        tags: [...tags].sort(),
        classification_source: "deterministic",
        confidence: "medium",
      };
    }
  }

  // Pass 3: Unmapped / Ambiguous -> Queued cleanly for Stage 2 LLM Review!
  tags.add("needs-llm-review");
  return {
    unmasked_merchant: clean,
    was_unmasked: wasUnmasked,
    tier: "1. Core Household Living",
    category: "Uncategorized — Needs LLM Review",
    tags: [...tags].sort(),
    classification_source: "unmapped",
    confidence: "low",
  };
}

// Generic public cancellation guidance (zero personal info)
export const GENERIC_CANCEL_META: Array<{ pattern: RegExp; url: string; method: string }> = [
  { pattern: /NETFLIX/i, url: "https://www.netflix.com/cancelplan", method: "Account → Membership → Cancel or downgrade tier." },
  { pattern: /HULU/i, url: "https://secure.hulu.com/account", method: "Account → Your Subscription → Cancel or pause." },
  { pattern: /DISNEY/i, url: "https://www.disneyplus.com/account", method: "Account → Subscription → Cancel Subscription." },
  { pattern: /SPOTIFY/i, url: "https://www.spotify.com/account/subscription/change/", method: "Account → Your Plan → Cancel Premium." },
  { pattern: /AUDIBLE/i, url: "https://www.audible.com/account/overview", method: "TIP: Pause membership or spend all unused credits BEFORE cancelling so credits aren't forfeited!" },
  { pattern: /AMAZON PRIME/i, url: "https://www.amazon.com/mc", method: "Amazon Account → Prime Membership → Manage → End Membership." },
  { pattern: /AMAZON KIDS/i, url: "https://www.amazon.com/yourmembershipsandsubscriptions", method: "Amazon Memberships & Subscriptions → Cancel Amazon Kids+." },
  { pattern: /WALMART\+|WMT PLUS/i, url: "https://www.walmart.com/account/wplus/manage", method: "Manage Membership → Cancel (note: Amex Platinum reimburses Monthly Walmart+ plan)." },
  { pattern: /YOUTUBE|YT PRIMETIME/i, url: "https://www.youtube.com/paid_memberships", method: "YouTube → Purchases & Memberships → Manage → Deactivate/Cancel." },
  { pattern: /SLING/i, url: "https://www.sling.com/my-account", method: "My Account → Change Subscription → Pause or Cancel." },
  { pattern: /GOODRX/i, url: "https://www.goodrx.com/gold/account", method: "Account Settings → Cancel Membership." },
  { pattern: /INSTACART/i, url: "https://www.instacart.com/store/account/manage_instacart_plus", method: "Disable auto-renew before renewal date." },
  { pattern: /CLEARME|CLEAR PLUS/i, url: "https://my.clearme.com/", method: "Account → Membership → Cancel or remove family add-ons." },
  { pattern: /PUBLIC STORAGE/i, url: "https://www.publicstorage.com/login", method: "Schedule move-out before the 1st of the month (no prorated refunds)." },
  { pattern: /CLAUDE|ANTHROPIC/i, url: "https://claude.ai/settings/billing", method: "Settings → Billing → Cancel Subscription." },
  { pattern: /OPENAI|CHATGPT/i, url: "https://chatgpt.com/#settings/Subscription", method: "Settings → Subscription → Manage → Cancel Plan." },
  { pattern: /APPLE\.COM\/BILL|APPLE SERVICES|DEEPSTASH/i, url: "https://apps.apple.com/account/subscriptions", method: "iOS Settings → [Your Name] → Subscriptions → Cancel." },
  { pattern: /VERIZON/i, url: "https://www.verizon.com/signin", method: "Sign in or chat with Verizon support to disconnect or modify plan." },
  { pattern: /ANNUAL FEE/i, url: "", method: "Call the number on the back of your card to request a retention offer, fee waiver, or downgrade to a $0-fee card." },
];
