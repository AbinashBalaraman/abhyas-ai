// Run the app's real UnifiedSearchAdapter and print what it actually returns.
// The module is TypeScript, so transpile it with the installed compiler and
// load the compiled copy from inside study-tutor/node_modules (keeps imports
// like cheerio resolvable). Usage: node .qa/search-probe.mjs [query]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const STUDY = path.join(ROOT, 'study-tutor');
const req = createRequire(path.join(STUDY, 'package.json'));
const ts = req('typescript');

const srcPath = path.join(STUDY, 'src/lib/ai/search/unifiedSearch.ts');
const outDir = path.join(STUDY, 'node_modules/.cache/qa-search');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'unifiedSearch.cjs');
const src = fs.readFileSync(srcPath, 'utf8');
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  fileName: srcPath,
}).outputText;
fs.writeFileSync(outPath, js);
delete req.cache[outPath];

const { UnifiedSearchAdapter } = req(outPath);
const query = process.argv[2] || 'SSC CGL 2026 exam date';
const r = await UnifiedSearchAdapter.getInstance().search(query, { maxResults: 5 });
console.log('QUERY:', query);
console.log('PROVIDER:', r.provider);
console.log('RESULTS:', r.results.length);
console.log('TEXT LENGTH:', r.text.length);
r.results.slice(0, 3).forEach((x, i) => console.log(`  ${i + 1}. ${x.title} | ${x.url}`));
