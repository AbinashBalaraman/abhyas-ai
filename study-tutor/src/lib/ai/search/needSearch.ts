/**
 * When should the tutor search the web?
 *
 * Stable concepts (formulas, derivations, definitions) are answered from the
 * chapter library and the model's own knowledge. Anything that needs current
 * or official information — exam dates, notices, admit cards, results,
 * cut-offs, vacancies, fees, deadlines, syllabus/pattern changes, current
 * affairs, or explicit "latest / this year / today" phrasing — must be
 * searched first so the answer can cite real source URLs instead of a guess.
 *
 * Pure function, no I/O: easy to unit-test.
 */

export interface SearchDecision {
  shouldSearch: boolean;
  reason: string;
  categories: string[];
}

interface Rule {
  category: string;
  reason: string;
  pattern: RegExp;
}

const CURRENT_INFO_RULES: Rule[] = [
  {
    category: 'exam schedule',
    reason: 'exam dates / schedules / admit cards',
    pattern: /\b(when is|when will|exam date|exam dates|exam schedule|timetable|time table|exam calendar|admit card|hall ticket|exam day|reporting time|exam timing)\b/i,
  },
  {
    category: 'notifications and results',
    reason: 'notifications / results / answer keys / cut-offs',
    pattern: /\b(notification|notifications|result|results|answer key|answer keys|cut[- ]?off|merit list|score ?card|rank card|shortlist)\b/i,
  },
  {
    category: 'vacancies and fees',
    reason: 'vacancies / application fees / deadlines',
    pattern: /\b(vacanc\w*|recruitment|apply online|application fee|application fees|fee structure|fees|last date|deadline|closing date|registration (?:date|opens|closes))\b/i,
  },
  {
    category: 'syllabus or pattern change',
    reason: 'syllabus / exam-pattern changes for a given year',
    pattern: /\b(syllabus|exam pattern|question paper pattern|revised pattern|new pattern|pattern change|changed pattern)\b/i,
  },
  {
    category: 'current affairs',
    reason: 'current affairs / news / latest updates',
    pattern: /\b(current affairs|current news|latest news|news update|today|this week|this month|right now|recent (?:update|announcement|notice|change))\b/i,
  },
  {
    category: 'explicit recency',
    reason: 'explicit year or "latest" phrasing',
    pattern: /\b(latest|recently|this year|current year|upcoming|20(?:2[3-9]|3\d))\b/i,
  },
];

// A concept question can mention a year ("simple interest questions 2026")
// without needing the web: only treat it as current-info if it also contains
// one of the strong current-info signals above.
const CONCEPT_PATTERN = /\b(explain|derive|derivation|definition|what is|what are|formula|concept|rule|theorem|how (?:to|does|do)|difference between|solve|example|worksheet|practice)\b/i;
const STRONG_CURRENT_PATTERN = /\b(when is|when will|exam date|exam dates|admit card|hall ticket|notification|result|results|answer key|cut[- ]?off|vacanc\w*|deadline|last date|apply online|today|latest|this year)\b/i;

export function shouldSearchWeb(query: string): SearchDecision {
  const q = (query || '').trim();
  if (!q) return { shouldSearch: false, reason: 'empty question', categories: [] };

  const categories: string[] = [];
  const reasons: string[] = [];
  for (const rule of CURRENT_INFO_RULES) {
    if (rule.pattern.test(q)) {
      categories.push(rule.category);
      reasons.push(rule.reason);
    }
  }

  if (categories.length === 0) {
    return { shouldSearch: false, reason: 'stable concept question — no current information needed', categories: [] };
  }

  // Guard: a concept explanation that merely mentions a year is still stable.
  if (CONCEPT_PATTERN.test(q) && !STRONG_CURRENT_PATTERN.test(q)) {
    return { shouldSearch: false, reason: 'concept explanation despite a recency word', categories: [] };
  }

  return { shouldSearch: true, reason: reasons.join('; '), categories };
}

/** Short instruction injected into the tutor's system prompt.
 *  Citations are the numbered items in the LIVE WEB SEARCH RESULTS block, and
 *  the chat UI shows the same [n] numbers on the clickable source chips. */
export const WEB_SEARCH_SYSTEM_RULE = `9. CURRENT INFORMATION & WEB SEARCH (numbered citations):
   - The LIVE WEB SEARCH RESULTS block lists dated items as [1], [2], [3], newest first. For exam dates/schedules, notifications, admit cards, results, answer keys, cut-offs, vacancies, fees, deadlines, syllabus or pattern changes, current affairs, or any "latest / this year / 2026 / today" question, answer ONLY from those items.
   - Attach the item number to EVERY current fact, e.g. "registration opens 1 August 2026 [1]". Cite only numbers that appear in the list. NEVER name a publisher, website, date, fee, vacancy figure or exam detail that is not literally in a listed item.
   - When items disagree, lead with the figure from the NEWEST dated item and add ONE short line naming the disagreement, e.g. "Earlier report [3] said 27 July; the newer report [1] says 1 August." Do not give two different dates as if both were current.
   - If the list does not contain the answer, say so plainly and point the student to the official site (ssc.gov.in, upsc.gov.in, ibps.in, rrb.gov.in) instead of guessing.
   - For stable concept questions (e.g. "explain simple interest"), answer from theory and ignore the numbered list.`;
