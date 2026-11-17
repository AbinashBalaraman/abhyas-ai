import * as cheerio from 'cheerio';
import { NormalizedSearchResult } from '../core/types';

export interface SearchOptions {
  maxResults?: number;
  timeoutMs?: number;
  domainFilter?: string;
}

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const MAX_HTML_BYTES = 200_000;

/** Fetch an HTML page with a hard timeout and a byte cap (no huge downloads). */
async function fetchHtml(url: string, timeoutMs: number): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': BROWSER_UA, 'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-IN,en;q=0.9' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!res.body) return (await res.text()).slice(0, MAX_HTML_BYTES);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (bytes < MAX_HTML_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    bytes += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).toString('utf8').slice(0, MAX_HTML_BYTES);
}

function decodeResultUrl(href: string): string {
  try {
    const u = new URL(href);
    const encoded = u.searchParams.get('u');
    if (encoded && /^a[12]/.test(encoded)) {
      return Buffer.from(encoded.slice(2), 'base64').toString('utf8');
    }
    return href;
  } catch {
    return href;
  }
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function stripTags(value: string): string {
  return cleanText(value.replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
}

/** Bing wraps news links in /news/apiclick.aspx?...&url=<real publisher URL>. */
function decodeNewsUrl(link: string): string {
  try {
    const u = new URL(link);
    const target = u.searchParams.get('url');
    if (target) return decodeURIComponent(target);
    return link;
  } catch {
    return link;
  }
}

function parseDuckDuckGoHtml(html: string, limit: number): NormalizedSearchResult[] {
  const $ = cheerio.load(html);
  const out: NormalizedSearchResult[] = [];
  $('a.result__a').each((_i, el) => {
    let url = cleanText($(el).attr('href') || '');
    if (url.startsWith('//')) url = 'https:' + url;
    if (url.includes('uddg=')) {
      try { url = new URL(url).searchParams.get('uddg') || url; } catch { /* keep as-is */ }
    }
    const title = cleanText($(el).text());
    const snippet = cleanText($(el).closest('.result, .result__body').find('.result__snippet').first().text());
    if (/^https?:\/\//.test(url) && title) {
      out.push({ title, url, snippet, provider: 'DuckDuckGo:HTML' });
    }
  });
  return out.slice(0, limit);
}

function parseBingHtml(html: string, limit: number): NormalizedSearchResult[] {
  const $ = cheerio.load(html);
  const out: NormalizedSearchResult[] = [];
  $('li.b_algo').each((_i, el) => {
    const a = $(el).find('h2 a').first();
    const title = cleanText(a.text());
    const url = decodeResultUrl(cleanText(a.attr('href') || ''));
    const snippet = cleanText(
      $(el).find('.b_caption p, .b_snippet, .b_algoSlug').first().text()
    );
    if (/^https?:\/\//.test(url) && title) {
      out.push({ title, url, snippet, provider: 'Bing:HTML' });
    }
  });
  return out.slice(0, limit);
}

/** Bing News RSS: dated, cited headlines — the only keyless source that returns
 *  real Indian exam news with explicit publication dates and publisher URLs. */
function parseBingNewsRss(xml: string, limit: number): NormalizedSearchResult[] {
  const out: NormalizedSearchResult[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = match[1];
    const title = stripTags((item.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const rawLink = stripTags((item.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const url = decodeNewsUrl(rawLink);
    const snippet = stripTags((item.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '');
    const publishedDate = stripTags((item.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '') || undefined;
    const source = stripTags((item.match(/<News:Source>([\s\S]*?)<\/News:Source>/) || [])[1] || '');
    if (/^https?:\/\//.test(url) && title) {
      out.push({
        title: source && !title.toLowerCase().includes(source.toLowerCase()) ? `${title} — ${source}` : title,
        url, snippet, publishedDate, provider: 'BingNews:RSS'
      });
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** Google News RSS fallback (headlines carry the publisher name in the title). */
function parseGoogleNewsRss(xml: string, limit: number): NormalizedSearchResult[] {
  const out: NormalizedSearchResult[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = match[1];
    const title = stripTags((item.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const url = stripTags((item.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const snippet = stripTags((item.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '');
    const publishedDate = stripTags((item.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '') || undefined;
    if (/^https?:\/\//.test(url) && title) {
      out.push({ title, url, snippet, publishedDate, provider: 'GoogleNews:RSS' });
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** Read the visible text of a result page, bounded in size and time. */
async function fetchPageText(url: string, timeoutMs: number): Promise<string> {
  const html = await fetchHtml(url, timeoutMs);
  const $ = cheerio.load(html);
  $('script, style, noscript, nav, footer, header, svg, iframe').remove();
  return cleanText($('body').text()).slice(0, 3500);
}

// ---- Indian exam query rewriting & relevance filtering --------------------

const EXAM_ACRONYMS: Record<string, string> = {
  SSC: 'Staff Selection Commission',
  UPSC: 'Union Public Service Commission',
  IBPS: 'Institute of Banking Personnel Selection',
  RRB: 'Railway Recruitment Board',
  CGL: 'Combined Graduate Level',
  CHSL: 'Combined Higher Secondary Level',
  CHT: 'Combined Higher Secondary Level',
  NTPC: 'Non-Technical Popular Categories',
  PO: 'Probationary Officer',
  MTS: 'Multi Tasking Staff',
  ALP: 'Assistant Loco Pilot',
  CPO: 'Central Police Organisation',
};

const OFFICIAL_DOMAIN: Record<string, string> = {
  SSC: 'ssc.gov.in', UPSC: 'upsc.gov.in', IBPS: 'ibps.in', RRB: 'rrbapply.gov.in',
};

/** Domains that match an exam acronym but are unrelated to Indian exams. */
const JUNK_DOMAINS = [
  'ssa.gov', 'scottsdalecc.edu', 'servicespring.com', 'sscunderground.com',
  'dictionary.cambridge.org', 'merriam-webster.com', 'thefreedictionary.com',
  'baike.baidu.com', 'iciba.com', 'current.com', 'colorado.edu',
];

/** Reputable Indian exam-news / education publishers we prefer in ranking. */
const REPUTABLE = [
  'gov.in', 'nic.in', 'ibps.in', 'rrbapply.gov.in',
  'testbook.com', 'careerpower.in', 'adda247.com', 'shiksha.com', 'jagranjosh.com',
  'indiatimes.com', 'indianexpress.com', 'timesofindia.indiatimes.com',
  'hindustantimes.com', 'business-standard.com', 'businesstoday.in', 'ndtv.com',
  'news18.com', 'thehindu.com', 'telegraphindia.com', 'educationtimes.com',
  'freepressjournal.in', 'telanganatoday.com', 'vajiramandravi.com', 'byjus.com',
];

const STOPWORDS = new Set(['the', 'a', 'an', 'is', 'are', 'will', 'when', 'what', 'how',
  'of', 'for', 'to', 'in', 'on', 'at', 'and', 'or', 'my', 'latest', 'this', 'week',
  'india', 'update', 'updates', 'check', 'out', 'come', 'exam', 'exams']);

export interface ExamQueryContext {
  /** Identity words that any relevant source must match (ssc, cgl, ibps…). */
  identity: string[];
  /** Topic words used for ranking. */
  topics: string[];
  /** Official domain for a targeted second query, if known. */
  officialDomain: string | null;
  year: string;
  rewritten: string;
}

/** Expand exam acronyms, add "India" and the year, and derive match tokens. */
export function rewriteExamQuery(query: string): ExamQueryContext {
  const q = (query || '').trim();
  const upper = q.toUpperCase();
  const foundAcronyms = Object.keys(EXAM_ACRONYMS).filter(
    (a) => new RegExp(`(^|[^A-Z])${a}([^A-Z]|$)`).test(upper)
  );
  const yearMatch = q.match(/\b(20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const expansions = foundAcronyms.map((a) => EXAM_ACRONYMS[a]);

  let rewritten = q;
  if (!/\bindia\b/i.test(rewritten)) rewritten += ' India';
  if (!yearMatch) rewritten += ` ${year}`;
  if (expansions.length) rewritten += ` ${expansions.join(' ')}`;

  const identity = [
    ...foundAcronyms.map((a) => a.toLowerCase()),
    ...expansions.flatMap((e) => e.toLowerCase().split(/\s+/)),
  ].filter((w) => w.length > 2 && !STOPWORDS.has(w));
  // For non-exam topics (e.g. "current affairs this week India") keep the
  // distinctive topic words as identity so dictionary results cannot pass.
  if (identity.length === 0) {
    identity.push(...q.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !STOPWORDS.has(w)));
  }
  const topics = q.toLowerCase().split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  const officialDomain = foundAcronyms.map((a) => OFFICIAL_DOMAIN[a]).find(Boolean) || null;

  return { identity: [...new Set(identity)], topics: [...new Set(topics)], officialDomain, year, rewritten };
}

function domainOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

/** Drop obvious junk and require at least one exam/topic identity token. */
export function isRelevantResult(r: NormalizedSearchResult, ctx: ExamQueryContext): boolean {
  const domain = domainOf(r.url);
  if (JUNK_DOMAINS.some((j) => domain === j || domain.endsWith('.' + j))) return false;
  const hay = `${r.title} ${r.url} ${r.snippet || ''} ${r.content || ''}`.toLowerCase();
  return ctx.identity.some((token) => hay.includes(token));
}

function rankResults(results: NormalizedSearchResult[], ctx: ExamQueryContext): NormalizedSearchResult[] {
  const score = (r: NormalizedSearchResult): number => {
    const domain = domainOf(r.url);
    const hay = `${r.title} ${r.url} ${r.snippet || ''}`.toLowerCase();
    let s = 0;
    if (REPUTABLE.some((d) => domain === d || domain.endsWith('.' + d))) s += 6;
    if (/gov\.in$|nic\.in$/.test(domain)) s += 4;
    if (r.publishedDate) s += 2;
    if (ctx.identity.some((t) => r.title.toLowerCase().includes(t))) s += 2;
    if (ctx.topics.some((t) => hay.includes(t))) s += 1;
    if (/result|date|notification|admit card|calendar|vacancy|vacancies/.test(hay)) s += 1;
    return s;
  };
  return [...results].sort((a, b) => score(b) - score(a));
}

function hasExplicitDate(results: NormalizedSearchResult[]): boolean {
  const dateRe = /\b(\d{1,2}\s+(January|February|March|April|May|June|July|August|September|October|November|December)|(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}|20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}|(Sep|Oct|Nov|Dec|Aug|Jul|Jun)\.?\s+\d{1,2})\b/i;
  return results.some((r) => dateRe.test(`${r.title} ${r.snippet || ''} ${r.content || ''}`));
}

/** Run one rewritten query across keyless engines (news first, then web). */
async function runKeylessQuery(query: string, limit: number, budget: number): Promise<NormalizedSearchResult[]> {
  const results: NormalizedSearchResult[] = [];
  const enc = encodeURIComponent(query);

  // 1. Bing News RSS — real, dated Indian exam headlines with publisher URLs.
  try {
    const rss = await fetchHtml(`https://www.bing.com/news/search?q=${enc}&format=rss&setmkt=en-IN`, Math.min(4500, budget));
    results.push(...parseBingNewsRss(rss, limit));
  } catch { /* try next */ }

  // 2. Google News RSS — dated headlines when Bing News is thin.
  if (results.length < 2) {
    try {
      const rss = await fetchHtml(`https://news.google.com/rss/search?q=${enc}&hl=en-IN&gl=IN&ceid=IN:en`, Math.min(4500, budget));
      results.push(...parseGoogleNewsRss(rss, limit));
    } catch { /* try next */ }
  }

  // 3. Bing web HTML — official homepages / exam-calendars the news feeds miss.
  try {
    const html = await fetchHtml(`https://www.bing.com/search?q=${enc}&count=${limit}`, Math.min(4000, budget));
    results.push(...parseBingHtml(html, limit));
  } catch { /* try next */ }

  // 4. DuckDuckGo HTML where reachable.
  if (results.length < 2) {
    try {
      const html = await fetchHtml(`https://html.duckduckgo.com/html/?q=${enc}`, Math.min(3000, budget));
      results.push(...parseDuckDuckGoHtml(html, limit));
    } catch { /* try next */ }
  }
  return results;
}

/** When the first pass has no dated result, try a targeted official/calendar query. */
function targetedQuery(ctx: ExamQueryContext): string {
  const base = ctx.identity[0] || '';
  const site = ctx.officialDomain ? ` site:${ctx.officialDomain}` : '';
  return `${base} exam calendar ${ctx.year}${site} India`;
}

export class UnifiedSearchAdapter {
  private static instance: UnifiedSearchAdapter;

  private constructor() {}

  public static getInstance(): UnifiedSearchAdapter {
    if (!UnifiedSearchAdapter.instance) {
      UnifiedSearchAdapter.instance = new UnifiedSearchAdapter();
    }
    return UnifiedSearchAdapter.instance;
  }

  /**
   * Search tiers (first non-empty wins; failures always fall through):
   * 1. TinyFish Search API (if TINYFISH_API_KEY exists) — PRIMARY, real web pages
   * 2. Google Gemini grounding (if GEMINI_API_KEY exists)
   * 3. Brave Search (if BRAVE_SEARCH_API_KEY exists)
   * 4. Keyless: rewrite for Indian exams -> Bing/Google News RSS + Bing HTML,
   *    filter junk, prefer official/reputable domains, a targeted calendar
   *    second query when no date was found, and fetch the best page texts.
   * All tiers are best-effort: failure never blocks the tutor.
   */
  async search(query: string, options: SearchOptions = {}): Promise<{
    provider: string;
    text: string;
    results: NormalizedSearchResult[];
  }> {
    // QA hooks. The two degraded states this system must handle honestly — a
    // failed search and an empty result set — cannot be induced from outside,
    // so they are forced through the environment instead. Off in normal use.
    if (process.env.SEARCH_FORCE_FAIL === '1') {
      throw new Error('search_forced_failure');
    }
    if (process.env.SEARCH_FORCE_EMPTY === '1') {
      return { provider: 'ForcedEmpty', text: '', results: [] };
    }

    // TinyFish is the PRIMARY web provider: it returns real web pages (official
    // syllabus PDFs, education publishers) where the keyless news feeds return
    // only dated news. Keyless engines below remain the fallback chain.
    const tinyFishKey = process.env.TINYFISH_API_KEY || '';
    if (tinyFishKey) {
      try {
        const tinyFishRes = await this.tryTinyFishSearch(query, tinyFishKey, options);
        if (tinyFishRes && tinyFishRes.results.length > 0) return tinyFishRes;
      } catch (e) {
        console.warn('[UnifiedSearch] TinyFish search failed, falling back...', e instanceof Error ? e.message : e);
      }
    }

    const geminiKey = process.env.GEMINI_API_KEY || '';
    if (geminiKey) {
      try {
        const geminiRes = await this.tryGeminiGrounding(query, geminiKey, options);
        if (geminiRes && geminiRes.results.length > 0) return geminiRes;
      } catch (e) {
        console.warn('[UnifiedSearch] Gemini grounding failed, falling back...', e instanceof Error ? e.message : e);
      }
    }

    const braveKey = process.env.BRAVE_SEARCH_API_KEY || '';
    if (braveKey) {
      try {
        const braveRes = await this.tryBraveSearch(query, braveKey, options);
        if (braveRes && braveRes.results.length > 0) return braveRes;
      } catch (e) {
        console.warn('[UnifiedSearch] Brave search failed, falling back...', e instanceof Error ? e.message : e);
      }
    }

    return this.tryKeylessSearch(query, options);
  }

  /**
   * TinyFish Search API — primary web provider. Unlike the keyless news feeds
   * it returns real web pages (official syllabus PDFs, education sites), which
   * is what syllabus/subject questions need. Best-effort: returns null on a
   * non-2xx, timeout, parse error or zero usable results so the caller can fall
   * back to Gemini / Brave / keyless engines without throwing out of search().
   */
  private async tryTinyFishSearch(
    query: string,
    apiKey: string,
    options: SearchOptions
  ): Promise<{ provider: string; text: string; results: NormalizedSearchResult[] } | null> {
    const params = new URLSearchParams({ query, location: 'IN' });
    const response = await fetch(`https://api.search.tinyfish.ai?${params}`, {
      headers: { 'Accept': 'application/json', 'X-API-Key': apiKey },
      signal: AbortSignal.timeout(options.timeoutMs || 6000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const rawResults: Array<Record<string, unknown>> = Array.isArray(data?.results) ? data.results : [];

    // Map into the shared shape, preserving the API's `position` order.
    const raw: NormalizedSearchResult[] = rawResults
      .map((r, index) => ({ r, index }))
      .sort((a, b) =>
        (Number(a.r.position) || a.index + 1) - (Number(b.r.position) || b.index + 1))
      .map(({ r }) => ({
        title: cleanText(String(r.title || '')),
        url: String(r.url || ''),
        snippet: cleanText(String(r.snippet || '')),
        publishedDate: r.date ? String(r.date) : undefined,
        provider: 'TinyFish',
      }))
      .filter((r) => /^https?:\/\//.test(r.url) && r.title);

    if (raw.length === 0) return null;

    const limit = options.maxResults || 5;
    const budget = options.timeoutMs || 6000;
    const ctx = rewriteExamQuery(query);

    // Keep the shared dedupe + junk/relevance filtering, but preserve TinyFish's
    // position order (the API already ranks the official syllabus source first).
    const results = this.dedupe(raw, limit).filter((r) => isRelevantResult(r, ctx)).slice(0, limit);
    if (results.length === 0) return null;

    // Fetch real page text for the top results so the model gets facts, not
    // just snippets — same behaviour as the keyless tier.
    for (const r of results.slice(0, 3)) {
      try {
        const text = await fetchPageText(r.url, Math.min(4000, budget));
        if (text) r.content = text;
      } catch { /* snippet still usable */ }
    }

    const header = `Web search results for "${query}" (provider: TinyFish; fetched ${new Date().toISOString().slice(0, 10)}):\n`;
    const body = results.map((r) =>
      `• **${r.title}** [${r.provider}${r.publishedDate ? `; published ${r.publishedDate}` : ''}]\nURL: ${r.url}\nSnippet: ${r.snippet || '(none)'}` +
      (r.content ? `\nPage text: ${r.content.slice(0, 2500)}` : '')
    ).join('\n\n');

    return { provider: 'TinyFish', text: header + body, results };
  }

  private async tryGeminiGrounding(
    query: string,
    apiKey: string,
    options: SearchOptions
  ): Promise<{ provider: string; text: string; results: NormalizedSearchResult[] } | null> {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(options.timeoutMs || 3500),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `Search the web and provide the latest facts, dates, and official notices for: ${query}` }]
            }
          ],
          tools: [{ googleSearch: {} }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1000 }
        })
      }
    );

    if (!response.ok) return null;
    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p: { text?: string }) => p.text || '').join('').trim();
    const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    const results: NormalizedSearchResult[] = chunks
      .filter((c: { web?: { uri?: string; title?: string } }) => c.web?.uri)
      .slice(0, options.maxResults || 5)
      .map((c: { web?: { uri?: string; title?: string } }) => {
        const web = c.web;
        return {
          title: web?.title || web?.uri || '',
          url: web?.uri || '',
          snippet: web?.title || '',
          provider: 'Google:GeminiGrounding'
        };
      });

    if (text) {
      return { provider: 'Google:GeminiGrounding', text, results };
    }
    return null;
  }

  private async tryBraveSearch(
    query: string,
    apiKey: string,
    options: SearchOptions
  ): Promise<{ provider: string; text: string; results: NormalizedSearchResult[] } | null> {
    const params = new URLSearchParams({
      q: query,
      count: String(options.maxResults || 5)
    });

    const response = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: {
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Subscription-Token': apiKey
      },
      signal: AbortSignal.timeout(options.timeoutMs || 3500)
    });

    if (!response.ok) return null;
    const data = await response.json();
    const webResults = data.web?.results || [];

    const results: NormalizedSearchResult[] = webResults.map((r: {
      title?: string; url?: string; description?: string; page_age?: string
    }) => ({
      title: r.title || '',
      url: r.url || '',
      snippet: r.description || '',
      publishedDate: r.page_age,
      provider: 'BraveSearch'
    }));

    const text = results.map(r => `• **${r.title}**: ${r.snippet}`).join('\n\n');
    return { provider: 'BraveSearch', text, results };
  }

  private async tryKeylessSearch(
    query: string,
    options: SearchOptions
  ): Promise<{ provider: string; text: string; results: NormalizedSearchResult[] }> {
    const limit = options.maxResults || 5;
    const budget = options.timeoutMs || 6000;
    const ctx = rewriteExamQuery(query);

    const raw = await runKeylessQuery(ctx.rewritten, limit * 2, budget);
    let unique = this.dedupe(raw, limit);
    let filtered = rankResults(unique.filter((r) => isRelevantResult(r, ctx)), ctx).slice(0, limit);

    // Second, targeted query when the first pass found no explicit date.
    if (filtered.length === 0 || !hasExplicitDate(filtered)) {
      const raw2 = await runKeylessQuery(targetedQuery(ctx), limit * 2, Math.min(4000, budget));
      filtered = rankResults(
        this.dedupe([...filtered, ...raw2], limit * 2).filter((r) => isRelevantResult(r, ctx)),
        ctx
      ).slice(0, limit);
    }
    unique = filtered;

    // Fetch the visible text of the top 2-3 relevant pages, bounded in size/time,
    // so the model has actual facts (dates, notifications) instead of only titles.
    for (const r of unique.slice(0, 3)) {
      try {
        const text = await fetchPageText(r.url, Math.min(4000, budget));
        if (text) r.content = text;
      } catch { /* snippet still usable */ }
    }

    const header = `Web search results for "${query}" (rewrite: "${ctx.rewritten}"; fetched ${new Date().toISOString().slice(0, 10)}):\n`;
    const body = unique.map((r) =>
      `• **${r.title}** [${r.provider}${r.publishedDate ? `; published ${r.publishedDate}` : ''}]\nURL: ${r.url}\nSnippet: ${r.snippet || '(none)'}` +
      (r.content ? `\nPage text: ${r.content.slice(0, 2500)}` : '')
    ).join('\n\n');
    const text = unique.length ? header + body : '';

    return {
      provider: unique[0]?.provider || 'KeylessEngine',
      text,
      results: unique
    };
  }

  private dedupe(results: NormalizedSearchResult[], limit: number): NormalizedSearchResult[] {
    const seen = new Set<string>();
    return results.filter((r) => {
      const key = r.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, limit);
  }
}
