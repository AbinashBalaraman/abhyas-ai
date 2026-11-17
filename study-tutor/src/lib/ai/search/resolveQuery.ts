/**
 * Resolve a follow-up question into a self-contained question using recent chat
 * history, so web-search decisions and queries don't lose the topic.
 *
 * Pure function, no I/O. Only recent turns are considered (last ~6 by default).
 */

import { mentionsMultipleExams } from './examComparison';

export interface ChatTurn {
  role: string;
  content: string;
}

export interface ResolvedQuery {
  /** Question to use for search/intent (may include inherited topic). */
  resolved: string;
  /** Topic phrase inferred from history, if any. */
  topic: string | null;
  /** True when we treated this as a follow-up and inherited context. */
  inherited: boolean;
}

const EXAM_TOPIC_RE = /\b(sbi|ibps|rbi|nabard|sebi|lic|niacl|rrb|ntpc|group\s*d|alp|ssc|cgl|chsl|mts|gd|upsc|ias|ips|ifs|ifos|cds|nda|capf|gate|neet|jee|cuet|ctet|ugc|net|psc|bpsc|uppsc|mpsc|tnpsc|kpsc|gpsc|hpsc|rpsc|railway|bank|po|clerk|mains|prelims|preliminary|section\s+controller|constable|sub\s+inspector|\bsi\b|steno|junior\s+engineer|je\b|technician)\b/i;

const FOLLOWUP_CUE_RE = /\b(and\s+(?:its|the|their|his|her|my)|and\s+what\b|what\s+about|how\s+about|its\s+|their\s+|the\s+same\b|same\s+exam\b|same\s+one\b|that\s+exam\b|this\s+exam\b|tell\s+me\s+more\b|more\s+about\b|eligibility\b|syllabus\b|exam\s+date\b|exam\s+pattern\b|pattern\b|vacanc(?:y|ies)\b|admit\s+card\b|result\b|cut[\s-]?off\b|notification\b|apply\b|application\b|fee\b|age\s+limit\b|attempts?\b|selection\s+process\b|negative\s+marking\b|salary\b)\b/i;

const PRONOUN_FOLLOWUP_RE = /^(?:and\s+)?(?:it|its|that|this|those|them|theirs?)\b/i;

const EXPLICIT_NEW_TOPIC_RE = /\b(sbi|ibps|rbi|nabard|sebi|lic|rrb|ntpc|ssc|cgl|chsl|mts|upsc|ias|ips|cds|nda|neet|jee|cuet|ctet|gate|railway|bank)\b/i;

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function isExplicitNewTopic(question: string, inheritedTopic: string | null): boolean {
  if (!inheritedTopic) return false;
  const q = question.toLowerCase();
  const t = inheritedTopic.toLowerCase();
  // If question names a different exam/org token than the inherited topic, treat as new.
  const qTokens = (q.match(EXPLICIT_NEW_TOPIC_RE) || []).map(x => x.toLowerCase());
  if (!qTokens.length) return false;
  return !qTokens.every(tok => t.includes(tok));
}

function extractTopicFromUser(text: string): string | null {
  const t = normalize(text);
  if (!t) return null;
  // Prefer the user message itself if it clearly names an exam/topic.
  if (EXAM_TOPIC_RE.test(t)) return t.length > 120 ? t.slice(0, 120) : t;
  // Otherwise keep a reasonably specific short phrase (e.g. "simple interest").
  if (t.length >= 4 && t.length <= 80) return t;
  return null;
}

function findRecentTopic(history: ChatTurn[]): string | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if ((turn.role || '').toLowerCase() !== 'user') continue;
    const topic = extractTopicFromUser(turn.content || '');
    if (topic && EXAM_TOPIC_RE.test(topic)) return topic;
  }
  // fallback: last user message that has any substance
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if ((turn.role || '').toLowerCase() !== 'user') continue;
    const topic = extractTopicFromUser(turn.content || '');
    if (topic) return topic;
  }
  return null;
}

export function resolveFollowUpQuestion(
  question: string,
  history: ChatTurn[] = [],
  windowSize = 6
): ResolvedQuery {
  const q = normalize(question);
  if (!q) return { resolved: q, topic: null, inherited: false };

  const recent = history.slice(-windowSize);
  const topic = findRecentTopic(recent);

  // A question that names two exams ("compare SSC CGL and IBPS PO syllabus")
  // is self-contained. Never rewrite it around one inherited topic — and never
  // let the "already contains the topic" prefix shortcut below collapse it to
  // just the first exam. The search layer handles each exam separately.
  if (mentionsMultipleExams(q)) return { resolved: q, topic, inherited: false };

  const shortOrFragment = q.split(/\s+/).length <= 5 || q.length <= 40;
  const hasFollowupCue = FOLLOWUP_CUE_RE.test(q) || PRONOUN_FOLLOWUP_RE.test(q) || /^and\b/i.test(q);
  const startsGeneric = /^(syllabus|exam date|date|pattern|vacancy|vacancies|eligibility|admit card|result|cut ?off|notification|fees?|age limit|selection process|negative marking|apply|application)\b/i.test(q);
  // A question that carries its own subject ("explain photosynthesis", "what is
  // compound interest") must never inherit the previous exam just because it is
  // short. Only fragments and pronoun/connector follow-ups inherit.
  const selfContained = /\b(explain|define|what is|what are|how (?:do|does|to|many|much)|why|calculate|solve|prove|derive|difference between|describe|summari[sz]e|examples?)\b/i.test(q)
    || /^(tell me|give me|show me|list|write|compare)\b/i.test(q);

  const shouldInherit = !!topic && !selfContained && (hasFollowupCue || (shortOrFragment && startsGeneric));

  if (!shouldInherit) return { resolved: q, topic, inherited: false };
  if (isExplicitNewTopic(q, topic)) return { resolved: q, topic, inherited: false };

  // If question already contains the topic text (case-insensitively), keep as-is.
  if (topic && q.toLowerCase().includes(topic.toLowerCase().slice(0, Math.min(20, topic.length)))) {
    return { resolved: q, topic, inherited: false };
  }

  // For "and its syllabus" / "and the exam date" keep connector natural.
  const connector = /^and\b/i.test(q) ? `${topic} ${q.replace(/^and\b/i, '').trim()}` : `${q} for ${topic}`;
  return { resolved: normalize(connector), topic, inherited: true };
}
