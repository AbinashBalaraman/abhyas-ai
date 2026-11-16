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
    headers: { 'User-Agent': BROWSER_UA, 'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' },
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

/** Bing wraps destination URLs in /ck/a?...&u=a1<base64>. */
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

/** Read the visible text of a result page, bounded in size and time. */
async function fetchPageText(url: string, timeoutMs: number): Promise<string> {
  const html = await fetchHtml(url, timeoutMs);
  const $ = cheerio.load(html);
  $('script, style, noscript, nav, footer, header, svg, iframe').remove();
  return cleanText($('body').text()).slice(0, 3500);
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
   * Search tiers:
   * 1. Google Gemini grounding (if GEMINI_API_KEY exists)
   * 2. Brave Search (if BRAVE_SEARCH_API_KEY exists)
   * 3. Keyless HTML search: DuckDuckGo -> Bing, plus page-text fetch of the
   *    top results. All tiers are best-effort: failure never blocks the tutor.
   */
  async search(query: string, options: SearchOptions = {}): Promise<{
    provider: string;
    text: string;
    results: NormalizedSearchResult[];
  }> {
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
    const results: NormalizedSearchResult[] = [];

    // A. DuckDuckGo HTML (best quality when reachable).
    try {
      const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      results.push(...parseDuckDuckGoHtml(await fetchHtml(url, Math.min(4000, budget)), limit));
    } catch { /* provider unreachable — try the next one */ }

    // B. Bing HTML (keyless, works where DDG is blocked).
    if (results.length < limit) {
      try {
        const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${limit}`;
        results.push(...parseBingHtml(await fetchHtml(url, budget), limit));
      } catch { /* provider unreachable */ }
    }

    // C. Keyless instant answers, only when the HTML engines found nothing.
    if (results.length === 0) {
      try {
        const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
        const res = await fetch(ddgUrl, { signal: AbortSignal.timeout(2500) });
        if (res.ok) {
          const data = await res.json();
          if (data.Heading && data.AbstractText && data.AbstractURL) {
            results.push({
              title: data.Heading,
              url: data.AbstractURL,
              snippet: data.AbstractText,
              provider: 'DuckDuckGo:Instant'
            });
          }
        }
      } catch { /* ignore */ }
    }

    // Deduplicate by URL and cap the list.
    const seen = new Set<string>();
    const unique = results.filter((r) => {
      const key = r.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, limit);

    // Fetch the visible text of the top 1-2 result pages, bounded in size/time,
    // so the model has actual facts (dates, notifications) instead of only
    // search-engine snippets. A failed page fetch never drops the result.
    for (const r of unique.slice(0, 2)) {
      try {
        const text = await fetchPageText(r.url, Math.min(5000, budget));
        if (text) r.content = text;
      } catch { /* snippet still usable */ }
    }

    const header = `Web search results for "${query}" (fetched ${new Date().toISOString().slice(0, 10)}):\n`;
    const body = unique.map((r) =>
      `• **${r.title}** [${r.provider}]\nURL: ${r.url}\nSnippet: ${r.snippet || '(none)'}` +
      (r.content ? `\nPage text: ${r.content.slice(0, 2500)}` : '')
    ).join('\n\n');
    const text = unique.length ? header + body : '';

    return {
      provider: unique[0]?.provider || 'KeylessEngine',
      text,
      results: unique
    };
  }
}
