/**
 * Post-generation guard: if the answer asserts that an exam result/notification
 * is declared/out/announced/released/available/live on a specific date (or "today"),
 * require that at least one cited web source in the same answer confirms that
 * status from its own title/snippet and for the SAME exam event. If no cited
 * source confirms (wrong/missing citation, different stage like prelims vs mains,
 * different exam, hedged/speculative source, or no date in source), downgrade the
 * claim to a neutral "not yet confirmed" phrasing.
 */

import { WebSource } from '../core/types';

const CITATION = /\[(\d{1,2})\]/g;

const DECLARED_VERBS = /\b(declared|announced|released|published|out\b|available|uploaded|live\b|now\s+live)\b/i;
const STATUS_SUBJECT = /\b(result|results|score\s*card|scorecard|merit\s*list|cut[\s-]?off|notification|admit\s*card|answer\s*key)\b/i;
const HEDGED = /\b(expected|likely|tentative|anticipated|scheduled|probable|reportedly|rumou?red|may\s+be|might\s+be|could\s+be|soon|to\s+be\s+declared|awaited)\b/i;

// Date-like tokens
const DATE_SOURCE = String.raw`\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{2,4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{2,4}|today|yesterday|tomorrow)\b`;
// "declared out ... on 28 April 2026" or "result ... is out today"
const STATUS_NEAR_DATE = new RegExp(
  `(?:${DECLARED_VERBS.source})(?:[^\\n]{0,48})(?:${DATE_SOURCE})`,
  'i'
);
const DATE_NEAR_STATUS = new RegExp(
  `(?:${DATE_SOURCE})(?:[^\\n]{0,48})(?:${DECLARED_VERBS.source})`,
  'i'
);

function hasDateNearStatus(s: string): boolean {
  return STATUS_NEAR_DATE.test(s) || DATE_NEAR_STATUS.test(s);
}

function sentenceSplit(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function sentenceDeclaresStatus(s: string): boolean {
  // Must be an assertive status statement, not "expected to be declared", etc.
  // Require status subject + declared verb in reasonably close proximity to a date
  // or to strong "is out" phrasing.
  if (/\b(expected|likely|tentative|anticipated|scheduled|soon|to\s+be\s+declared|awaited)\b/i.test(s) && !/\b(has\s+been|have\s+been|was|were|is\s+now|are\s+now)\s+(declared|announced|released|published|out|available)\b/i.test(s)) {
    // "expected to be declared on..." is speculative, but "was declared..." is firm.
    // allow through only if there's a firm past/present-perfect declared form
    if (!/\b(has\s+been|have\s+been|was|were)\s+(declared|announced|released|published)\b/i.test(s) && !/\b(is|are)\s+(now\s+)?(out|available|live)\b/i.test(s)) {
      return false;
    }
  }
  const hasDate = new RegExp(DATE_SOURCE, 'i').test(s);
  const hasStatus = DECLARED_VERBS.test(s) && STATUS_SUBJECT.test(s);
  if (!hasStatus) return false;
  // "declared on 28 April" / "result out today" / "is out on ..." patterns
  if (hasDate && hasDateNearStatus(s)) return true;
  // strong "is out now/live" even if date phrasing is odd but "today"/"now" present
  if (/\b(is|are)\s+(out|live|available)\s+(now|today)\b/i.test(s)) return true;
  // "has been declared/released/announced" with a date somewhere in sentence
  if (hasDate && /\b(has\s+been|have\s+been|was|were)\s+(declared|announced|released|published|made\s+available)\b/i.test(s)) return true;
  return false;
}

function isNegatedDeclaration(s: string): boolean {
  return /\b(not\s+(?:yet\s+)?(?:declared|out|announced|released|published|available|live|issued)|has\s*n[o']?t\s+been|haven[o']?t\s+been|no\s+(?:official\s+)?(?:confirmation|announcement|update)|still\s+awaited|awaiting|not\s+yet\s+confirmed)\b/i.test(s);
}

function isSpeculativeDeclaration(s: string): boolean {
  return /\b(expected|likely|tentative|anticipated|scheduled|probable|reportedly|rumou?red|may\s+be|might\s+be|could\s+be|to\s+be\s+declared|soon\s+be\s+declared)\b/i.test(s) &&
    !/\b(has\s+been|have\s+been|was|were)\s+(declared|announced|released|published)\b/i.test(s);
}

function needsStatusVerification(s: string): boolean {
  if (!sentenceDeclaresStatus(s)) return false;
  if (isNegatedDeclaration(s)) return false;
  // Pure "expected on <date>" without a declared-status verb is fine.
  // But "expected to be declared on <date>" contains "declared" so will be
  // caught; treat as needing verification unless explicitly negated/hedged-only.
  if (isSpeculativeDeclaration(s)) return false;
  // Require some date anchor as per guard intent (specific date or today/now context)
  const hasDateAnchor = new RegExp(DATE_SOURCE, 'i').test(s) || /\b(today|now)\b/i.test(s);
  // Also allow firm "has been declared" even without explicit calendar date in same clause? 
  // but spec says "on a specific date (or \"today\")" - keep to dated/today claims.
  if (!hasDateAnchor) {
    // fallback: only if very explicit "is out now/has been declared today" style captured above
    return /\b(is|are)\s+(out|live|available)\s+now\b/i.test(s);
  }
  return true;
}

function citedIndices(sentence: string): number[] {
  const out: number[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(CITATION.source, 'g');
  while ((m = re.exec(sentence)) !== null) {
    const n = parseInt(m[1], 10);
    if (!isNaN(n)) out.push(n);
  }
  return out;
}

/** Stage/phase classes for "same exam event" matching. */
function stageClasses(text: string): Set<string> {
  const t = ` ${text.toLowerCase()} `;
  const out = new Set<string>();
  if (/\b(prelim|prelims|preliminary)\b/.test(t)) out.add('prelims');
  // common shorthand "pre" in Indian exam context (e.g. "SBI Clerk Pre Result")
  if (/\bpre\s+(result|exam|cutoff|cut[\s-]?off|marks|score|scorecard|notification|paper|test)\b/.test(t) || /\b(result|exam|paper)\s+pre\b/.test(t)) out.add('prelims');
  if (/\b(mains|main)\s*(exam|result|cutoff|cut[\s-]?off|marks|score|scorecard|notification|paper|test)?\b/.test(t)) out.add('mains');
  if (/\btier\s*[-]?\s*(1|i|one)\b/.test(t)) out.add('tier1');
  if (/\btier\s*[-]?\s*(2|ii|two)\b/.test(t)) out.add('tier2');
  if (/\btier\s*[-]?\s*(3|iii|three)\b/.test(t)) out.add('tier3');
  if (/\b(phase|cbt|paper|stage|level)\s*[-]?\s*(1|i|one)\b/.test(t)) out.add('phase1');
  if (/\b(phase|cbt|paper|stage|level)\s*[-]?\s*(2|ii|two)\b/.test(t)) out.add('phase2');
  if (/\b(phase|cbt|paper|stage|level)\s*[-]?\s*(3|iii|three)\b/.test(t)) out.add('phase3');
  if (/\bfinal\s+(result|merit|selection|list|cutoff|cut[\s-]?off)\b/.test(t) || /\b(result|merit|selection)\s+final\b/.test(t)) out.add('final');
  if (/\binterview\b/.test(t)) out.add('interview');
  if (/\bdv\b|\bdocument\s+verification\b/.test(t)) out.add('dv');
  return out;
}

const EXAM_IDENTITY_TOKENS = [
  'sbi','ibps','rbi','rrb','ssc','upsc','nabard','sebi','lic','niacl','oicl','uiic','nicl','gic',
  'clerk','po','so','cgl','chsl','mts','gd','cpo','steno','je','ntpc','alp',
  'constable','nda','cds','capf','afcat','epfo','esic','fci','gds',
  'section controller','junior engineer','technician','apprentice',
];
const STRONG_ORGS = new Set(['sbi','ibps','rbi','rrb','ssc','upsc','nabard','sebi','lic','niacl','oicl','uiic','nicl','gic','epfo','esic','fci']);

function examIdentityTokens(text: string): Set<string> {
  const t = text.toLowerCase();
  const out = new Set<string>();
  for (const tok of EXAM_IDENTITY_TOKENS) {
    if (tok.includes(' ')) {
      if (t.includes(tok)) out.add(tok);
    } else {
      const re = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\\]\\]/g, '\\\\$&')}\\b`, 'i');
      if (re.test(t)) out.add(tok);
    }
  }
  // capture year-like exam cycle tokens (e.g. 2025, 2026, 2027, 2029)
  const years = t.match(/\b20\d{2}\b/g);
  if (years) for (const y of years) out.add(y);
  return out;
}

function setsIntersect(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

/**
 * True if the source appears to refer to the same exam event as the claim.
 * - If the claim specifies stage/phase tokens, the source must share at least
 *   one (stage names must match; prelims must not confirm mains).
 * - If the claim specifies exam identity tokens (org/exam name/year), the source
 *   must share the key ones so a different exam's result cannot confirm.
 */
function sameExamEvent(claimSentence: string, source: WebSource): boolean {
  const sourceText = `${source.title || ''} ${source.snippet || ''}`;

  const claimStages = stageClasses(claimSentence);
  const sourceStages = stageClasses(sourceText);
  if (claimStages.size > 0) {
    // stages must match: at least one overlap required
    if (!setsIntersect(claimStages, sourceStages)) return false;
  }

  const claimIds = examIdentityTokens(claimSentence);
  const sourceIds = examIdentityTokens(sourceText);
  if (claimIds.size > 0) {
    const claimYears = new Set([...claimIds].filter((t) => /^20\d{2}$/.test(t)));
    const claimNames = new Set([...claimIds].filter((t) => !/^20\d{2}$/.test(t)));
    const sourceYears = new Set([...sourceIds].filter((t) => /^20\d{2}$/.test(t)));
    const sourceNames = new Set([...sourceIds].filter((t) => !/^20\d{2}$/.test(t)));

    if (claimNames.size > 0) {
      const claimStrong = [...claimNames].filter((t) => STRONG_ORGS.has(t));
      if (claimStrong.length > 0) {
        // If claim names a strong org (sbi/ibps/rrb/ssc/upsc...), source must mention it.
        if (!claimStrong.some((t) => sourceNames.has(t))) return false;
      } else {
        if (!setsIntersect(claimNames, sourceNames)) return false;
      }
    }
    // If claim specifies a year and source specifies year(s), require overlap (same cycle).
    if (claimYears.size > 0 && sourceYears.size > 0 && !setsIntersect(claimYears, sourceYears)) {
      return false;
    }
  }

  return true;
}

function sourceConfirmsAtIndex(sources: WebSource[], oneBased: number, claimSentence: string): boolean {
  const src = sources[oneBased - 1];
  if (!src) return false;
  const hay = `${src.title || ''} ${src.snippet || ''}`;
  if (!DECLARED_VERBS.test(hay)) return false;
  if (isSpeculativeDeclaration(hay)) return false;
  if (!STATUS_SUBJECT.test(hay)) return false;
  // Confirm only for the same exam event as the claim (stage names must match).
  if (!sameExamEvent(claimSentence, src)) return false;
  // Require that the source itself states status with a date (today/out now allowed).
  return hasDateNearStatus(hay) || /\b(is|are)\s+(out|live|available)\s+(now|today)\b/i.test(hay) || /\b(has\s+been|have\s+been|was|were)\s+(declared|announced|released|published)\b/i.test(hay);
}

function hasCitedConfirmationForClaim(sentence: string, sources: WebSource[]): boolean {
  const cited = citedIndices(sentence);
  // Confirm only from CITED source's own title/snippet and only for the same exam event.
  // An uncited status claim is not treated as confirmed.
  if (cited.length === 0) return false;
  return cited.some((i) => sourceConfirmsAtIndex(sources, i, sentence));
}

function downgradeSentence(sentence: string): string {
  let out = sentence;
  out = out.replace(/\bhas been declared\b/gi, 'is not yet confirmed as declared');
  out = out.replace(/\bhave been declared\b/gi, 'are not yet confirmed as declared');
  out = out.replace(/\bwas declared\b/gi, 'is not yet confirmed as declared');
  out = out.replace(/\bwere declared\b/gi, 'are not yet confirmed as declared');
  out = out.replace(/\bhas been released\b/gi, 'is not yet confirmed as released');
  out = out.replace(/\bhave been released\b/gi, 'are not yet confirmed as released');
  out = out.replace(/\bhas been announced\b/gi, 'is not yet confirmed as announced');
  out = out.replace(/\bhave been announced\b/gi, 'are not yet confirmed as announced');
  out = out.replace(/\bis out\b/gi, 'is not yet confirmed as out');
  out = out.replace(/\bare out\b/gi, 'are not yet confirmed as out');
  out = out.replace(/\bis now available\b/gi, 'is not yet confirmed as available');
  out = out.replace(/\bare now available\b/gi, 'are not yet confirmed as available');
  out = out.replace(/\bis available\b/gi, 'is not yet confirmed as available');
  out = out.replace(/\bare available\b/gi, 'are not yet confirmed as available');
  out = out.replace(/\bnow live\b/gi, 'not yet confirmed as live');
  out = out.replace(/\bis live\b/gi, 'not yet confirmed as live');
  out = out.replace(/\bare live\b/gi, 'not yet confirmed as live');
  out = out.replace(/\blive\b/gi, 'not yet confirmed as live');
  out = out.replace(/\breleased\b/gi, 'reported (not yet confirmed)');
  out = out.replace(/\bdeclared\b/gi, 'reported (not yet confirmed)');
  out = out.replace(/\bannounced\b/gi, 'reported (not yet confirmed)');
  out = out.replace(/\bpublished\b/gi, 'reported (not yet confirmed)');
  out = out.replace(/\s{2,}/g, ' ').trim();
  if (!/official website|verify|check the official/i.test(out)) {
    out += ' Please verify on the official website for confirmation.';
  }
  return out;
}

function isSentenceUnconfirmed(s: string, sources: WebSource[]): boolean {
  return needsStatusVerification(s) && !hasCitedConfirmationForClaim(s, sources);
}

/** True if the answer makes any firm dated/today status claim not confirmed by a matching cited source. */
export function hasUnconfirmedStatusClaims(answer: string, sources: WebSource[]): boolean {
  if (!answer || typeof answer !== 'string') return false;
  const sentences = sentenceSplit(answer);
  return sentences.some((s) => isSentenceUnconfirmed(s, sources));
}

/** Honest fallback when a status claim cannot be confirmed even after one retry. */
export function buildHonestEmptyStatusAnswer(): string {
  return 'I could not find a confirmed official update for this yet. Please check the official website for the latest status.';
}

/** Honest answer when search returned no fresh results / failed after retry. */
export function buildSearchReturnedNothingFreshAnswer(): string {
  return 'Search returned nothing fresh for this right now. Please check the official website for the latest status.';
}

/**
 * Apply the guard. Only sentences that make a firm dated/today status declaration
 * and lack a confirming cited source (for the same exam event) are downgraded.
 */
export function guardStatusClaims(answer: string, sources: WebSource[]): string {
  if (!answer || typeof answer !== 'string') return answer;
  const sentences = sentenceSplit(answer);
  if (sentences.length === 0) return answer;

  let changed = false;
  const guarded = sentences.map((s) => {
    if (!isSentenceUnconfirmed(s, sources)) return s;
    changed = true;
    return downgradeSentence(s);
  });

  if (!changed) return answer;
  return guarded.join(' ').replace(/\s+\n/g, '\n').trim();
}
