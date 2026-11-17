import { getChapters, getBooksPath } from '@/lib/db';
import * as fs from 'fs';
import * as path from 'path';
import Link from 'next/link';
import MarkdownRenderer from '@/components/MarkdownRenderer';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string[] }>;
}

/**
 * Direct deep link to a single chapter, e.g. /chapters/Quantitative_Aptitude/01_Percentage.
 * Chapter ids contain a slash, so this is a catch-all segment. The id is the
 * joined path segments. Content is read from disk exactly like the /chapters
 * modal reader does, and rendered with the same MarkdownRenderer.
 */
export default async function ChapterDeepLink({ params }: Props) {
  const { id: segments } = await params;
  const id = segments.map((s) => decodeURIComponent(s)).join('/');
  const chapters = await getChapters();
  const chapter = chapters.find((ch) => ch.id === id);

  const shell = (title: string, body: React.ReactNode) => (
    <div className="w-full bg-slate-950 text-slate-100 p-4 sm:p-6" data-qa="chapter-deeplink">
      <div className="max-w-4xl mx-auto">
        <div className="pb-4 border-b border-slate-800 mb-6">
          <Link href="/chapters" className="text-xs text-indigo-300 hover:text-indigo-200">← All chapters</Link>
          <h1 className="text-3xl font-extrabold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent mt-2">
            {title}
          </h1>
          {chapter && <p className="text-xs text-indigo-400 mt-0.5">{chapter.subject}</p>}
        </div>
        {body}
      </div>
    </div>
  );

  if (!chapter) {
    return shell('Chapter not found', (
      <div data-qa="chapter-deeplink-notfound" className="text-center py-20 text-slate-400">
        <p className="font-semibold text-slate-200">No chapter exists at this address.</p>
        <p className="text-sm mt-1">The link may be out of date. Head back to the chapter browser to pick one.</p>
        <Link href="/chapters" className="inline-block mt-4 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-lg">Browse chapters</Link>
      </div>
    ));
  }

  const candidates = [chapter.contentPath, path.join(getBooksPath(), chapter.path)]
    .filter(Boolean) as string[];
  let content = '';
  for (const filePath of candidates) {
    try {
      content = fs.readFileSync(filePath, 'utf-8');
      break;
    } catch {
      // try the next candidate
    }
  }

  if (!content) {
    return shell(chapter.title, (
      <div data-qa="chapter-deeplink-error" className="text-center py-16 text-slate-400">
        <p className="font-semibold text-slate-200">Could not load this chapter</p>
        <p className="text-sm mt-1">The chapter content file could not be read from disk.</p>
      </div>
    ));
  }

  return shell(chapter.title, (
    <div data-qa="chapter-deeplink-content" className="w-full text-slate-300 leading-relaxed">
      <MarkdownRenderer content={content} />
    </div>
  ));
}
