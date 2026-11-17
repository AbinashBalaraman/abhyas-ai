/**
 * Single source of truth for credit prices, costs and paywall mode.
 * Safe to import from both server and client code (no secrets, no DB).
 */

/** What each action costs. Change here only. */
export const CREDIT_COSTS = {
  chat: 1,
  studyPlan: 1,
  searchHeavy: 2,
} as const;

/** Free credits granted once per UTC calendar day so the app is usable free. */
export const DAILY_FREE_CREDITS = 20;

export interface CreditPack {
  id: string;
  credits: number;
  /** Price in the currency's minor unit (paise for INR). */
  amount: number;
  currency: string;
  /** Human-readable labels shown in the UI. */
  priceLabel: string;
  usdApprox: string;
  description: string;
}

export const CREDIT_PACKS: CreditPack[] = [
  {
    id: 'pack_100',
    credits: 100,
    amount: 4900,
    currency: 'inr',
    priceLabel: '₹49',
    usdApprox: '≈ $1',
    description: '~100 tutor questions',
  },
  {
    id: 'pack_500',
    credits: 500,
    amount: 19900,
    currency: 'inr',
    priceLabel: '₹199',
    usdApprox: '≈ $4',
    description: '~500 tutor questions',
  },
];

/** QA-only header that forces the paywall ON for a single request. */
export const QA_PAYWALL_HEADER = 'x-qa-paywall';

/**
 * Enforcement is OFF by default (PAYWALL_ENABLED unset/false): the app behaves
 * exactly as before. Setting PAYWALL_ENABLED=1 turns it on globally. The
 * QA header can force it on per-request for verification without a restart.
 */
export function isPaywallEnabled(request?: Request): boolean {
  const raw = (process.env.PAYWALL_ENABLED || '').trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on') return true;
  if (request && request.headers.get(QA_PAYWALL_HEADER) === '1') return true;
  return false;
}

const SEARCH_HEAVY_RE =
  /\b(latest|current|today|recent|news|cutoff|vacancy|notification|result|admit card|exam date|syllabus change|this year|20\d\d|versus|vs\.?|updates|announcement)\b/i;

/**
 * Cost of a chat question, decided up front so the pre-flight balance check
 * and the post-answer charge always agree. 'search-heavy' questions (those
 * asking for live/current facts or comparisons) cost the higher tier.
 */
export function estimateChatCost(question: string, forcedSearchHeavy = false): number {
  if (forcedSearchHeavy || SEARCH_HEAVY_RE.test(question)) return CREDIT_COSTS.searchHeavy;
  return CREDIT_COSTS.chat;
}
