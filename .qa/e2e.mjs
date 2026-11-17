// One-shot QA runner for the overhaul.
// Runs every existing check, in order, as a child process launched from
// study-tutor/ with INSTABOX_HEADLESS=1. Prints exactly one PASS/FAIL line per
// script plus a final summary, and exits 1 if any script fails.
//
// A script that fails only because the free AI model returned an empty answer
// (or hit a provider 5xx/timeout) is retried once before being marked FAIL.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QA_DIR = path.dirname(fileURLToPath(import.meta.url));
const CWD = path.join(QA_DIR, '..', 'study-tutor');
const SHOTS = path.join(QA_DIR, 'shots');
const ENV = { ...process.env, INSTABOX_HEADLESS: '1' };
const TIMEOUT_MS = 15 * 60 * 1000;

const SCRIPTS = [
  'chat-e2e.mjs',
  'mobile-card-check.mjs',
  'progress-check.mjs',
  'pages-check.mjs',
  'pages-matrix.mjs',
  'study-plan-check.mjs',
  'websearch-check.mjs',
  'normalize-test.mjs',
  'render-check.mjs', // deterministic DOM + screenshots for every math fixture
];

const AI_FLAKE = /empty answer|ran out of output|AI provider error|AI request timed out|AI request failed|HTTP 5\d\d|502|503|504|ETIMEDOUT|ECONNRESET|TimeoutError/i;

function run(file) {
  const r = spawnSync(process.execPath, [path.join(QA_DIR, file)], {
    cwd: CWD,
    env: ENV,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
  });
  const output = `${r.stdout || ''}\n${r.stderr || ''}`;
  let ok = r.status === 0 && !r.error;

  // chat-e2e.mjs records results but does not set its own exit code on a bad
  // answer, so validate its report here (delete first to avoid a stale pass).
  if (file === 'chat-e2e.mjs' && ok) {
    const reportPath = path.join(SHOTS, 'chat-e2e-report.json');
    try {
      const rep = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      const results = Array.isArray(rep.results) ? rep.results : [];
      const mobileKatex = Number(output.match(/"mobileKatex"\s*:\s*(\d+)/)?.[1] || 0);
      ok = results.length === 4 &&
        results.every((x) => x.katexCount > 0 && x.loadingVisible === 0 &&
          !x.rawDelim && !x.rawDelimInHtml) &&
        mobileKatex > 0 &&
        (!Array.isArray(rep.consoleErrors) || rep.consoleErrors.length === 0) &&
        (!Array.isArray(rep.failedRequests) || rep.failedRequests.length === 0);
      if (!ok) console.log('  chat report: bad answer / raw delimiter / console or network error');
    } catch (err) {
      ok = false;
      console.log('  could not read chat-e2e-report.json:', String(err));
    }
  }
  return { ok, output };
}

function tail(output, lines = 12) {
  return output.split('\n').map((l) => l.trim()).filter(Boolean).slice(-lines).join('\n');
}

const outcomes = [];
for (const file of SCRIPTS) {
  if (file === 'chat-e2e.mjs') {
    try { fs.unlinkSync(path.join(SHOTS, 'chat-e2e-report.json')); } catch {}
  }
  let result = run(file);
  if (!result.ok && AI_FLAKE.test(result.output)) {
    console.log(`RETRY | ${file} (free-model flake: ${result.output.match(AI_FLAKE)?.[0] || 'unknown'})`);
    if (file === 'chat-e2e.mjs') {
      try { fs.unlinkSync(path.join(SHOTS, 'chat-e2e-report.json')); } catch {}
    }
    result = run(file); // one retry, exactly as allowed
  }
  console.log(`${result.ok ? 'PASS' : 'FAIL'} | ${file}`);
  if (!result.ok) {
    console.log(result.output.split('\n').slice(0, 20).map((l) => '  ' + l).join('\n'));
    console.log(tail(result.output).split('\n').map((l) => '  ' + l).join('\n'));
  }
  outcomes.push({ file, ok: result.ok });
}

const passed = outcomes.filter((o) => o.ok).length;
console.log(`SUMMARY: ${passed}/${outcomes.length} scripts passed`);
console.log(passed === outcomes.length ? 'OVERALL: PASS' : 'OVERALL: FAIL');
process.exit(passed === outcomes.length ? 0 : 1);
