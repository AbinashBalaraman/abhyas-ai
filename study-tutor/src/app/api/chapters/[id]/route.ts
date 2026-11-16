import { NextRequest, NextResponse } from 'next/server';
import { getChapters, getBooksPath } from '@/lib/db';
import * as fs from 'fs';
import * as path from 'path';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const id = decodeURIComponent(rawId);
    const allChapters = await getChapters();
    const chapter = allChapters.find(ch => ch.id === id);

    if (!chapter) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }

    // Prefer the contentPath discovered from disk; fall back to books/ lookup.
    const candidates = [
      chapter.contentPath,
      path.join(getBooksPath(), chapter.path),
    ].filter(Boolean) as string[];

    for (const filePath of candidates) {
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        return NextResponse.json({ content, title: chapter.title, subject: chapter.subject });
      } catch {
        // try next candidate
      }
    }

    return NextResponse.json(
      { error: 'Chapter content file could not be read from disk.' },
      { status: 404 }
    );
  } catch (error) {
    console.error('Error reading chapter:', error);
    return NextResponse.json({ error: 'Failed to load chapter' }, { status: 500 });
  }
}
