/** Search the repository's own books and syllabus files. No API keys or network requests. */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

interface Reference { title: string; subject: string; path: string }
export interface Passage extends Reference { content: string }
interface Entry extends Reference { file: string; terms: Set<string> }

const ignore = new Set('a an the and or in on of by is as at to for from i me my can could would will do does did it that this these those how why when what are about with some please give tell explain now chapter chapters exam exams examination examinations paper papers study guide questions question other'.split(' '));
function tokens(text: string): string[] {
  return [...new Set(text.toLowerCase().match(/[\p{L}]{2,}/gu) || [])].filter(t => !ignore.has(t));
}
// Allow one copied, missing, extra, or substituted character in a longer word.
function near(a: string, b: string) {
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return edits + a.length - i + b.length - j <= 1;
}

export function createReferenceShelf(root: string) {
  let indexed: Promise<Entry[]> | undefined;
  async function index() {
    const files: Entry[] = [];
    for (const collection of ['books', 'syllabus_db']) {
      const folder = path.join(root, collection);
      const groups = await readdir(folder, {withFileTypes:true}).catch(() => []);
      for (const group of groups.filter(g => g.isDirectory() && !g.name.startsWith('_'))) {
        const dir = path.join(folder, group.name);
        for (const doc of await readdir(dir, {withFileTypes:true})) {
          if (!doc.isFile() || !doc.name.endsWith('.md')) continue;
          const file = path.join(dir, doc.name);
          const md = await readFile(file, 'utf8');
          const title = md.match(/^#\s+(.+)$/m)?.[1]?.trim();
          if (!title) continue;
          files.push({title, subject:group.name.replaceAll('_',' '), path:[collection,group.name,doc.name].join('/'), file, terms:new Set(tokens(title + ' ' + doc.name.slice(0,-3)))});
        }
      }
    }
    return files;
  }
  return async function search(query: string): Promise<Passage[]> {
    const terms = tokens(query);
    if (!terms.length) return [];
    const entries = await (indexed ??= index().catch(error => { indexed = undefined; throw error; }));
    const scores = entries.map(entry => ({entry,score:0}));
    for (const term of terms) {
      const weights = entries.map(e => e.terms.has(term) ? 1 : [...e.terms].some(t => near(term,t)) ? .65 : 0);
      const df = weights.filter(Boolean).length;
      if (!df) continue;
      const idf = Math.log(1 + entries.length / df);
      for (let i = 0; i < entries.length; i++) scores[i].score += weights[i]*idf;
    }
    scores.sort((a,b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));
    const result: Passage[] = [];
    for (const {entry,score} of scores.slice(0,2)) {
      if (!score || score < scores[0].score * .8) break;
      const md = await readFile(entry.file,'utf8');
      // Skip the file title, keep actual contiguous source material, not a generated summary.
      const content = md.replace(/^#\s+[^\n]+\n/, '').trim().slice(0,1600);
      if (content) result.push({title:entry.title, subject:entry.subject, path:entry.path, content});
    }
    return result;
  };
}
