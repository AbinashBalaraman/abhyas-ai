import fs from 'fs';
import path from 'path';
import { getChapters, getBooksPath } from '../db';

export interface RetrievedDocument {
  title: string;
  subject: string;
  path: string;
  content: string;
}

/**
 * Totally irrelevant citations were caused by SUBSTRING token matching:
 * the query token "one" matched inside "m**one**tary", "the" inside
 * "t**he**ory", etc., so almost every query scored ~25 on random chapters,
 * and a fallback returned the top-1 chapter even with a score of 0.
 * Fix: whole-word matching only, stopwords removed, and a minimum
 * relevance threshold — below it we return NOTHING (no citation),
 * rather than a wrong chapter.
 */

const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'what', 'who', 'whom', 'which', 'when', 'where', 'why', 'how',
  'can', 'could', 'would', 'should', 'do', 'does', 'did', 'done',
  'please', 'explain', 'describe', 'tell', 'give', 'show', 'solve',
  'answer', 'question', 'previous', 'last', 'above', 'earlier', 'prior',
  'your', 'you', 'we', 'i', 'me', 'my', 'our', 'this', 'that', 'these', 'those',
  'it', 'its', 'there', 'here', 'about', 'of', 'for', 'to', 'in', 'on', 'at',
  'and', 'or', 'with', 'from', 'by', 'as', 'per', 'into', 'than', 'then',
  'line', 'one', 'two', 'brief', 'short', 'shortly', 'just', 'also',
  'steps', 'step', 'solution', 'solved', 'solving', 'find', 'calculate',
  'get', 'got', 'need', 'want', 'using', 'use', 'used',
  'first', 'longest', 'shortest', 'largest', 'new', 'all', 'some', 'many', 'much', 'more', 'most', 'conclude',
]);

// Subject-name words alone are not a topic (e.g. "general" in
// "Governor-General" must not cite every General_* chapter).
const SUBJECT_WORDS = new Set([
  'general', 'awareness', 'science', 'quantitative', 'aptitude',
  'reasoning', 'ability', 'english', 'language', 'banking', 'financial',
  'computer', 'indian',
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenize(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
  return Array.from(new Set(tokens));
}

/** Whole-word match (with a simple plural/singular variant), never substring. */
function hasWord(haystackNormalized: string, token: string): boolean {
  const variants = token.endsWith('s') ? [token, token.slice(0, -1)] : [token, token + 's', token + 'es'];
  return variants.some((v) => new RegExp(`\\b${escapeRegExp(v)}\\b`).test(haystackNormalized));
}

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/[_/\-()&]+/g, ' ');
}

const MIN_SCORE = 25;

export async function searchKnowledgeBase(query: string, topK: number = 3): Promise<RetrievedDocument[]> {
  try {
    const chapters = await getChapters();
    const tokens = tokenize(query);
    if (tokens.length === 0) return [];

    const scoredChapters = chapters.map((chapter) => {
      const titleN = normalizeForMatch(chapter.title);
      const pathN = normalizeForMatch(chapter.path);
      const subjectN = normalizeForMatch(chapter.subject);

      let score = 0;
      let titleHits = 0;
      const titleHitTokens: string[] = [];
      for (const token of tokens) {
        if (hasWord(titleN, token)) { score += 15; titleHits++; titleHitTokens.push(token); }
        if (hasWord(pathN, token)) score += 10;
        if (hasWord(subjectN, token)) score += 5;
      }
      // Exact phrase (all content tokens in the title) is a strong signal.
      if (tokens.length >= 2 && tokens.every((t) => hasWord(titleN, t))) score += 50;

      const nonSubjectTitleHit = titleHitTokens.some((t) => !SUBJECT_WORDS.has(t));
      const relevant =
        (titleHits >= 2 && score >= 30) ||
        (titleHits >= 1 && score >= MIN_SCORE && nonSubjectTitleHit);
      return { chapter, score, relevant };
    });

    const selected = scoredChapters
      .filter((s) => s.relevant)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    // No fallback to a top-1 chapter: below threshold means no citation.
    if (selected.length === 0) return [];

    const booksPath = getBooksPath();
    const results: RetrievedDocument[] = [];

    for (const item of selected) {
      let content = '';
      try {
        const fullPath = item.chapter.contentPath || path.join(booksPath, item.chapter.path);
        if (fs.existsSync(fullPath)) {
          content = fs.readFileSync(fullPath, 'utf-8');
        }
      } catch (e) {}

      results.push({
        title: item.chapter.title,
        subject: item.chapter.subject,
        path: item.chapter.path,
        content: content || `Chapter summary for ${item.chapter.title}`,
      });
    }

    return results;
  } catch (error) {
    console.error('Error searching knowledge base:', error);
    return [];
  }
}
