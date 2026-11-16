import { getChapters } from '@/lib/db';
import { NextResponse } from 'next/server';

/** Chapter list (metadata only, no file contents) for stats / progress UI. */
export async function GET() {
  try {
    const chapters = await getChapters();
    return NextResponse.json({
      chapters: chapters.map((c) => ({ id: c.id, title: c.title, subject: c.subject, path: c.path })),
      total: chapters.length,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to load chapters: " + error.message },
      { status: 500 }
    );
  }
}

export const dynamic = 'force-dynamic';
