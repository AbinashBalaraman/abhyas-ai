/**
 * Detect an explicit two-exam comparison ("compare SSC CGL and IBPS PO syllabus")
 * and split it into one searchable subject per exam.
 *
 * A single search string for a two-exam question lets one exam (usually the
 * first one named) dominate the fetched results, so the tutor ends up writing
 * only that half. Pure function, no I/O — mirrors needSearch.ts / resolveQuery.ts.
 */

export interface ComparisonSubject {
  /** Canonical exam label used in the search query and source labels. */
  label: string;
  /** Distinctive tokens a result must contain to count as covering this exam. */
  matchTokens: string[];
  /** Tokens that mark a result as a DIFFERENT exam (e.g. IBPS RRB PO for IBPS PO). */
  excludeTokens?: string[];
}

export interface ExamComparison {
  subjects: ComparisonSubject[];
  /** The shared field being compared, e.g. "syllabus" or "exam pattern". */
  aspect: string;
}

interface SubjectPattern {
  label: string;
  re: RegExp;
  matchTokens: string[];
  excludeTokens?: string[];
}

/** Most specific patterns first; a full "SSC CGL" span consumes its generic "SSC". */
const SUBJECT_PATTERNS: SubjectPattern[] = [
  { label: 'SSC CGL', re: /\bssc\s+cgl\b|\bcgl\b/i, matchTokens: ['ssc', 'cgl', 'combined graduate level'] },
  { label: 'SSC CHSL', re: /\bssc\s+chsl\b|\bchsl\b/i, matchTokens: ['ssc', 'chsl', 'combined higher secondary'] },
  { label: 'SSC MTS', re: /\bssc\s+mts\b|\bmts\b/i, matchTokens: ['ssc', 'mts', 'multi tasking'] },
  { label: 'IBPS PO', re: /\bibps\s+po\b/i, matchTokens: ['ibps', 'po', 'probationary officer', 'banking personnel'], excludeTokens: ['rrb', 'officer scale'] },
  { label: 'IBPS Clerk', re: /\bibps\s+clerk\b/i, matchTokens: ['ibps', 'clerk', 'banking personnel'] },
  { label: 'IBPS', re: /\bibps\b/i, matchTokens: ['ibps', 'banking personnel'] },
  { label: 'SBI PO', re: /\bsbi\s+po\b/i, matchTokens: ['sbi', 'po', 'probationary officer'], excludeTokens: ['rrb'] },
  { label: 'SBI Clerk', re: /\bsbi\s+clerk\b/i, matchTokens: ['sbi', 'clerk'] },
  { label: 'SBI', re: /\bsbi\b/i, matchTokens: ['sbi'] },
  { label: 'RRB NTPC', re: /\brrb\s+ntpc\b|\bntpc\b/i, matchTokens: ['rrb', 'ntpc', 'railway recruitment'] },
  { label: 'RRB Group D', re: /\bgroup\s+d\b/i, matchTokens: ['rrb', 'group d', 'railway recruitment'] },
  { label: 'UPSC CSE', re: /\bupsc\s+cse\b|\bupsc\b|\bias\b/i, matchTokens: ['upsc', 'civil services', 'ias'] },
  { label: 'SSC', re: /\bssc\b/i, matchTokens: ['ssc', 'staff selection commission'] },
];

const COMPARISON_RE = /\b(compare|comparing|comparison|versus|vs\.?|difference between|side[- ]by[- ]side)\b/i;

function extractSubjects(text: string): ComparisonSubject[] {
  const src = text || '';
  const occupied: Array<[number, number]> = [];
  const out: ComparisonSubject[] = [];
  for (const p of SUBJECT_PATTERNS) {
    const re = new RegExp(p.re.source, 'gi');
    for (const m of src.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (occupied.some(([s, e]) => start < e && end > s)) continue;
      if (out.some(o => o.label === p.label)) continue;
      occupied.push([start, end]);
      out.push({ label: p.label, matchTokens: p.matchTokens, excludeTokens: p.excludeTokens });
    }
  }
  return out;
}

/** True when the text names two or more distinct exams (comparison or not). */
export function mentionsMultipleExams(text: string): boolean {
  return extractSubjects(text).length > 1;
}

function aspectOf(q: string): string {
  if (/\bexam\s+pattern\b|\bpattern\b/i.test(q)) return 'exam pattern';
  if (/\bsyllabus\b/i.test(q)) return 'syllabus';
  if (/\beligibility\b/i.test(q)) return 'eligibility';
  if (/\bvacanc/i.test(q)) return 'vacancies';
  if (/\b(?:result|cut[\s-]?off)\b/i.test(q)) return 'results and cut-off';
  if (/\bexam\s+date/i.test(q)) return 'exam dates';
  return 'syllabus and exam pattern';
}

/** Return the two (or more) exam subjects when the student explicitly compares them. */
export function detectExamComparison(question: string): ExamComparison | null {
  const q = (question || '').trim();
  if (!COMPARISON_RE.test(q)) return null;
  const subjects = extractSubjects(q);
  if (subjects.length < 2) return null;
  return { subjects, aspect: aspectOf(q) };
}

/** Does a fetched result actually cover this exam? Guards against a per-exam
 *  query returning the other exam's pages (the loose identity filter in
 *  unifiedSearch accepts any exam token, not a specific one). */
export function resultMatchesSubject(
  result: { title?: string; url?: string; snippet?: string; content?: string },
  subject: ComparisonSubject
): boolean {
  const hay = `${result.title || ''} ${result.url || ''} ${result.snippet || ''} ${result.content || ''}`.toLowerCase();
  const has = (token: string): boolean =>
    new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(hay);
  if ((subject.excludeTokens || []).some(has)) return false;
  return subject.matchTokens.some(has);
}
