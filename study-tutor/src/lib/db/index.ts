/**
 * Persistence layer.
 *
 * - Chapters: always read from the books/ directory on disk (real content).
 * - Chat history + user progress: PostgreSQL when DATABASE_URL is set,
 *   otherwise an in-memory fallback (data lives for the server's lifetime).
 *   The app never crashes and never blocks on a missing database.
 */
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

let _pool: Pool | null | undefined; // undefined = not initialised yet

export function isDatabaseConfigured(): boolean {
  return Boolean((process.env.DATABASE_URL || '').trim());
}

function getPool(): Pool | null {
  if (_pool !== undefined) return _pool;
  if (!isDatabaseConfigured()) {
    _pool = null;
    return null;
  }
  _pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 2000,
    max: 5,
  });
  // Avoid unhandled 'error' events crashing the server.
  _pool.on('error', (err) => console.warn('[db] pool error:', err.message));
  return _pool;
}

// --- In-memory fallback stores (used when no DATABASE_URL / DB unreachable) ---
const memoryChat = new Map<string, Array<{ sender: string; text: string; sources: any[]; timestamp: string }>>();
const memoryProgress = new Map<string, string>();

export interface Chapter {
  id: string;
  title: string;
  subject: string;
  path: string;
  contentPath: string;
}

const SUBJECT_MAPPING: Record<string, string> = {
  'Quantitative_Aptitude': 'Quantitative Aptitude',
  'Reasoning_Ability': 'Reasoning Ability',
  'English_Language': 'English Language',
  'General_Science': 'General Science',
  'General_Awareness': 'General Awareness',
  'Banking_Financial_Awareness': 'Banking & Financial Awareness',
  'Computer_Aptitude': 'Computer Aptitude'
};

export function getBooksPath(): string {
  const candidatePaths = [
    path.join(process.cwd(), '../books'),
    path.join(process.cwd(), 'books'),
    path.resolve('../books'),
    path.resolve('./books'),
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return path.join(process.cwd(), '../books');
}

export async function getChapters(): Promise<Chapter[]> {
  const booksPath = getBooksPath();
  const chapters: Chapter[] = [];

  try {
    if (!fs.existsSync(booksPath)) {
      console.warn(`Books directory not found at ${booksPath}, returning empty list.`);
      return [];
    }

    const dirs = fs.readdirSync(booksPath);
    for (const dir of dirs) {
      if (dir.startsWith('_') || !SUBJECT_MAPPING[dir]) {
        continue;
      }

      const dirPath = path.join(booksPath, dir);
      if (!fs.statSync(dirPath).isDirectory()) {
        continue;
      }

      const files = fs.readdirSync(dirPath);
      for (const file of files) {
        if (!file.endsWith('.md')) {
          continue;
        }

        const filePath = path.join(dirPath, file);
        let title = file.replace('.md', '').replace(/_/g, ' ');

        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const firstLine = content.split('\n')[0];
          if (firstLine.startsWith('#')) {
            title = firstLine.replace('#', '').trim();
          }
        } catch (e) {
          // ignore read error
        }

        const id = `${dir}/${file.replace('.md', '')}`;
        chapters.push({
          id,
          title,
          subject: SUBJECT_MAPPING[dir],
          path: `${dir}/${file}`,
          contentPath: filePath
        });
      }
    }
  } catch (error) {
    console.error('Error reading chapters from disk:', error);
  }

  return chapters;
}

export async function searchChapters(query: string): Promise<Chapter[]> {
  const allChapters = await getChapters();
  return allChapters.filter(chapter =>
    chapter.title.toLowerCase().includes(query.toLowerCase()) ||
    chapter.subject.toLowerCase().includes(query.toLowerCase())
  );
}

// Database Helpers for Chat History (Isolated per User Session)
export async function getChatHistory(sessionId: string = 'default') {
  const pool = getPool();
  if (pool) {
    try {
      const client = await pool.connect();
      try {
        const query = sessionId === 'default'
          ? 'SELECT sender, text, sources, timestamp FROM chat_history WHERE session_id = $1 OR session_id IS NULL ORDER BY timestamp ASC'
          : 'SELECT sender, text, sources, timestamp FROM chat_history WHERE session_id = $1 ORDER BY timestamp ASC';
        const res = await client.query(query, [sessionId]);
        return res.rows.map(row => ({
          role: row.sender === 'user' ? 'user' : 'ai',
          content: row.text,
          sources: (() => {
            if (!row.sources) return [];
            try {
              return typeof row.sources === 'string' ? JSON.parse(row.sources) : row.sources;
            } catch {
              return [];
            }
          })()
        }));
      } finally {
        client.release();
      }
    } catch (error) {
      console.warn('[db] getChatHistory falling back to in-memory store');
    }
  }

  const rows = memoryChat.get(sessionId) || [];
  return rows.map(row => ({
    role: row.sender === 'user' ? 'user' : 'ai',
    content: row.text,
    sources: row.sources || [],
  }));
}

export async function saveChatMessage(sender: 'user' | 'ai', text: string, sources: any[] = [], sessionId: string = 'default') {
  const pool = getPool();
  if (pool) {
    try {
      const client = await pool.connect();
      try {
        await client.query(
          'INSERT INTO chat_history (sender, text, sources, session_id, timestamp) VALUES ($1, $2, $3, $4, NOW())',
          [sender, text, JSON.stringify(sources), sessionId]
        );
        return;
      } catch (innerErr) {
        // Fallback if session_id column hasn't been added yet
        try {
          await client.query(
            'INSERT INTO chat_history (sender, text, sources, timestamp) VALUES ($1, $2, $3, NOW())',
            [sender, text, JSON.stringify(sources)]
          );
          return;
        } catch (e) {
          console.warn('[db] saveChatMessage falling back to in-memory store');
        }
      } finally {
        client.release();
      }
    } catch (error) {
      console.warn('[db] saveChatMessage falling back to in-memory store');
    }
  }

  const rows = memoryChat.get(sessionId) || [];
  rows.push({ sender, text, sources, timestamp: new Date().toISOString() });
  if (rows.length > 200) rows.splice(0, rows.length - 200);
  memoryChat.set(sessionId, rows);
}

// Database Helpers for User Progress
export async function getUserProgress(key: string, defaultValue: string = ''): Promise<string> {
  const pool = getPool();
  if (pool) {
    try {
      const client = await pool.connect();
      try {
        const res = await client.query('SELECT value FROM user_progress WHERE key = $1', [key]);
        if (res.rows.length > 0) {
          return res.rows[0].value;
        }
        return defaultValue;
      } finally {
        client.release();
      }
    } catch (error) {
      console.warn(`[db] getUserProgress(${key}) falling back to in-memory store`);
    }
  }
  return memoryProgress.get(key) ?? defaultValue;
}

export async function saveUserProgress(key: string, value: string) {
  const pool = getPool();
  if (pool) {
    try {
      const client = await pool.connect();
      try {
        await client.query(
          `INSERT INTO user_progress (key, value)
           VALUES ($1, $2)
           ON CONFLICT (key)
           DO UPDATE SET value = EXCLUDED.value`,
          [key, value]
        );
        return;
      } catch (innerError) {
        const res = await client.query('SELECT 1 FROM user_progress WHERE key = $1', [key]);
        if (res.rows.length > 0) {
          await client.query('UPDATE user_progress SET value = $2 WHERE key = $1', [key, value]);
        } else {
          await client.query('INSERT INTO user_progress (key, value) VALUES ($1, $2)', [key, value]);
        }
        return;
      } finally {
        client.release();
      }
    } catch (error) {
      console.warn(`[db] saveUserProgress(${key}) falling back to in-memory store`);
    }
  }
  memoryProgress.set(key, value);
}
