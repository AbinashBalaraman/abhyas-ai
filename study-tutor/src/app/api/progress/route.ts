import { getUserProgress, saveUserProgress, isDatabaseConfigured } from '@/lib/db';
import { NextResponse } from 'next/server';

/**
 * User progress (weak areas etc.).
 * Honest defaults: a fresh user has 0 / empty. Nothing is pre-filled with
 * fake activity. `storage` tells the UI whether data is in PostgreSQL
 * or in the server's in-memory fallback.
 */
export async function GET() {
  try {
    const weakAreasVal = await getUserProgress('weak_areas', '[]');
    let weakAreas: string[] = [];
    try {
      weakAreas = JSON.parse(weakAreasVal);
      if (!Array.isArray(weakAreas)) weakAreas = [];
    } catch {
      weakAreas = [];
    }

    return NextResponse.json({
      weakAreas,
      storage: isDatabaseConfigured() ? 'database' : 'in-memory',
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to fetch user progress: " + (error instanceof Error ? error.message : String(error)) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { key, value } = await request.json();
    if (!key) {
      return NextResponse.json({ error: "Key is required" }, { status: 400 });
    }

    await saveUserProgress(key, typeof value === 'string' ? value : JSON.stringify(value));

    return NextResponse.json({ success: true, storage: isDatabaseConfigured() ? 'database' : 'in-memory' });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to save progress: " + (error instanceof Error ? error.message : String(error)) },
      { status: 500 }
    );
  }
}
export const dynamic = 'force-dynamic';
