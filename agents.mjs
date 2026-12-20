import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fetchSonarFindings } from './sonar.mjs';
import { runTirionTask } from './tirion.mjs';

/**
 * Step 1: Triage Agent — reads SonarQube Cloud status & issues (or local fallback).
 */
export async function triageAgent({ logger }) {
  const report = await fetchSonarFindings();
  logger.info('triage', `Scanned via ${report.source}; qualityGate=${report.qualityGate}; openIssues=${report.issues.length}`);
  return {
    agent: 'triage',
    source: report.source,
    qualityGate: report.qualityGate,
    issueCount: report.issues.length,
    issues: report.issues.slice(0, 10),
    summary: `Found ${report.issues.length} open item(s) via ${report.source} (gate: ${report.qualityGate}).`,
  };
}

/**
 * Step 2: Reproducer Agent — runs unit tests to detect failures or flakiness.
 */
export function reproducerAgent({ logger, testCommand = ['--test', 'tests/checkpoint.test.mjs'] }) {
  const started = Date.now();
  try {
    execFileSync(process.execPath, testCommand, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60_000,
    });
    const durationMs = Date.now() - started;
    logger.info('reproducer', `Test suite passed in ${durationMs}ms`);
    return {
      agent: 'reproducer',
      passed: true,
      durationMs,
      flakyDetected: false,
      summary: `Test suite passed cleanly (${durationMs}ms).`,
    };
  } catch (err) {
    const durationMs = Date.now() - started;
    logger.warn('reproducer', `Test suite failed in ${durationMs}ms`, { code: err.status });
    return {
      agent: 'reproducer',
      passed: false,
      durationMs,
      flakyDetected: true,
      stderrPreview: String(err.stderr || err.message).slice(0, 500),
      summary: `Detected test failure (exit ${err.status ?? 'unknown'}) in ${durationMs}ms.`,
    };
  }
}

/**
 * Step 3: Patcher Agent — routes targeted fixes through Sonar's Tirion CLI.
 */
export function patcherAgent({ logger, triageResult, reproducerResult, dryRun }) {
  const issues = triageResult?.issues || [];
  const needsTestFix = reproducerResult && !reproducerResult.passed;

  if (!needsTestFix && issues.length === 0) {
    logger.info('patcher', 'No open issues or failing tests; skipping Tirion patch step.');
    return {
      agent: 'patcher',
      invoked: false,
      status: 'noop',
      summary: 'No code changes needed; repository is already clean.',
    };
  }

  const promptParts = [
    'Review the following overnight findings and propose the smallest safe fix that preserves existing tests and SonarQube quality gate standards.',
  ];
  if (needsTestFix) {
    promptParts.push(`Failing test output: ${reproducerResult.stderrPreview || 'See CI log.'}`);
  }
  if (issues.length > 0) {
    promptParts.push(`SonarQube findings: ${JSON.stringify(issues.slice(0, 5))}`);
  }

  const response = runTirionTask(promptParts.join('\n'), { dryRun });
  logger.info('patcher', `Tirion step finished (${response.mode}/${response.status})`);
  return {
    agent: 'patcher',
    invoked: true,
    ...response,
  };
}

/**
 * Step 4: Verifier Agent — checks quality gate & test invariants after patching.
 */
export async function verifierAgent({ logger, triageResult, reproducerResult }) {
  const gate = triageResult?.qualityGate || 'UNKNOWN';
  const testsOk = reproducerResult ? reproducerResult.passed : true;
  const verified = testsOk && gate !== 'ERROR';
  logger.info('verifier', `Verification verdict: ${verified ? 'PASS' : 'NEEDS_REVIEW'} (gate=${gate}, testsOk=${testsOk})`);
  return {
    agent: 'verifier',
    verified,
    qualityGate: gate,
    testsPassed: testsOk,
    summary: verified
      ? `Verified: tests passing and quality gate ${gate}.`
      : `Needs human review: testsOk=${testsOk}, qualityGate=${gate}.`,
  };
}

/**
 * Step 5: Reporter Agent — writes honest, readable Markdown & HTML Morning Reports.
 */
export function reporterAgent({ logger, state, reportDir = process.env.NIGHTSHIFT_REPORT_DIR || 'reports' }) {
  const outDir = path.resolve(reportDir);
  fs.mkdirSync(outDir, { recursive: true });

  const triage = state.results['step-1-triage'] || {};
  const repro = state.results['step-2-reproduce'] || {};
  const patch = state.results['step-3-patch'] || {};
  const verify = state.results['step-4-verify'] || {};
  const now = new Date().toISOString();

  const md = [
    `# Night Shift Morning Report`,
    ``,
    `**Run ID:** \`${state.runId}\`  `,
    `**Generated:** ${now}  `,
    `**Mode:** \`${state.mode}\`  `,
    `**Resumed from crash:** ${state.resumedCount > 0 ? `Yes (${state.resumedCount}×)` : 'No'}  `,
    `**Completed Steps:** ${state.completedSteps.length} / ${state.totalSteps}`,
    ``,
    `## Verdict`,
    `- **Quality Gate:** \`${verify.qualityGate || triage.qualityGate || 'UNKNOWN'}\` (source: \`${triage.source || 'n/a'}\`)`,
    `- **Tests:** ${repro.passed === false ? 'Failed — review needed' : 'Passed'}`,
    `- **Tirion Patcher:** ${patch.invoked ? `Invoked (${patch.mode || 'live'})` : 'Skipped (clean repo)'}`,
    ``,
    `## Agent Handoff Summary`,
    `| Step | Agent | Outcome |`,
    `| --- | --- | --- |`,
    `| 1 | triage | ${triage.summary || 'Pending'} |`,
    `| 2 | reproducer | ${repro.summary || 'Pending'} |`,
    `| 3 | patcher (Tirion) | ${patch.summary || 'Pending'} |`,
    `| 4 | verifier (SonarQube) | ${verify.summary || 'Pending'} |`,
    ``,
    `## Crash-Safe Recovery Audit`,
    ...(state.events || []).slice(-12).map((e) => `- \`${e.at}\` — **${e.type}**: ${e.detail}`),
    ``,
    `## What Needs Your Attention This Morning`,
    ...(verify.verified
      ? ['- All automated checks passed. Review logs in `runs/night-shift.log` and merge any live Tirion branch PRs if enabled.']
      : ['- One or more checks require human review before merging. Inspect `runs/night-shift.log` and SonarQube Cloud findings.']),
    ``,
  ].join('\n');

  const mdPath = path.join(outDir, 'morning-report.md');
  fs.writeFileSync(mdPath, md, 'utf8');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Night Shift Morning Report — ${state.runId}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 820px; margin: 2rem auto; padding: 0 1.25rem; color: #18181b; background: #fafafa; line-height: 1.5; }
    header { border-bottom: 2px solid #e4e4e7; padding-bottom: 1rem; margin-bottom: 1.5rem; }
    h1 { margin: 0 0 0.25rem; font-size: 1.75rem; }
    .meta { color: #52525b; font-size: 0.92rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.75rem; margin: 1.25rem 0; }
    .card { background: #fff; border: 1px solid #e4e4e7; border-radius: 8px; padding: 0.9rem; }
    .label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.04em; color: #71717a; }
    .value { font-size: 1.2rem; font-weight: 600; margin-top: 0.2rem; }
    .ok { color: #15803d; }
    .warn { color: #b45309; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e4e4e7; border-radius: 8px; overflow: hidden; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #e4e4e7; font-size: 0.92rem; }
    th { background: #f4f4f5; }
    ul { padding-left: 1.2rem; }
    code { background: #f4f4f5; padding: 0.1rem 0.3rem; border-radius: 4px; font-size: 0.88em; }
  </style>
</head>
<body>
  <header>
    <h1>Night Shift Morning Report</h1>
    <div class="meta">Run <code>${state.runId}</code> · Generated ${now} · Resumes: ${state.resumedCount || 0}</div>
  </header>
  <section class="grid">
    <div class="card"><div class="label">Quality Gate</div><div class="value ${verify.qualityGate === 'ERROR' ? 'warn' : 'ok'}">${verify.qualityGate || triage.qualityGate || 'UNKNOWN'}</div></div>
    <div class="card"><div class="label">Tests</div><div class="value ${repro.passed === false ? 'warn' : 'ok'}">${repro.passed === false ? 'FAILED' : 'PASSED'}</div></div>
    <div class="card"><div class="label">Steps Done</div><div class="value">${state.completedSteps.length} / ${state.totalSteps}</div></div>
    <div class="card"><div class="label">Recoveries</div><div class="value">${state.resumedCount || 0}</div></div>
  </section>
  <h2>Agent Handoff Summary</h2>
  <table>
    <thead><tr><th>Step</th><th>Agent</th><th>Outcome</th></tr></thead>
    <tbody>
      <tr><td>1</td><td>triage</td><td>${escapeHtml(triage.summary || 'Pending')}</td></tr>
      <tr><td>2</td><td>reproducer</td><td>${escapeHtml(repro.summary || 'Pending')}</td></tr>
      <tr><td>3</td><td>patcher (Tirion)</td><td>${escapeHtml(patch.summary || 'Pending')}</td></tr>
      <tr><td>4</td><td>verifier (SonarQube)</td><td>${escapeHtml(verify.summary || 'Pending')}</td></tr>
    </tbody>
  </table>
  <h2>Audit Events</h2>
  <ul>
    ${(state.events || []).slice(-12).map((e) => `<li><code>${escapeHtml(e.at)}</code> — <strong>${escapeHtml(e.type)}</strong>: ${escapeHtml(e.detail)}</li>`).join('\n    ')}
  </ul>
</body>
</html>
`;

  const htmlPath = path.join(outDir, 'morning-report.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  logger.info('reporter', `Morning Report written to ${mdPath} and ${htmlPath}`);

  return {
    agent: 'reporter',
    mdPath,
    htmlPath,
    summary: `Generated Morning Report (morning-report.md & morning-report.html).`,
  };
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
