import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-plug-'));
const statePath = path.join(tmpDir, 'checkpoint.json');
const logPath = path.join(tmpDir, 'night-shift.log');
const reportDir = path.join(tmpDir, 'reports');

try {
  // Phase 1: Start demo run and simulate sudden crash right before step-3-patch
  const crashRun = spawnSync(process.execPath, ['src/runner.mjs', '--demo', '--fresh'], {
    env: {
      ...process.env,
      NIGHTSHIFT_STATE_PATH: statePath,
      NIGHTSHIFT_LOG_PATH: logPath,
      NIGHTSHIFT_REPORT_DIR: reportDir,
      SIMULATE_CRASH_AT_STEP: 'step-3-patch',
    },
    encoding: 'utf8',
  });

  assert.equal(crashRun.status, 99, 'Expected simulated crash exit code 99');
  const midState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.deepEqual(
    midState.completedSteps,
    ['step-1-triage', 'step-2-reproduce'],
    'Expected steps 1 & 2 committed before crash'
  );

  // Phase 2: Resume without repeating completed steps
  const resumeRun = spawnSync(process.execPath, ['src/runner.mjs', '--demo', '--resume'], {
    env: {
      ...process.env,
      NIGHTSHIFT_STATE_PATH: statePath,
      NIGHTSHIFT_LOG_PATH: logPath,
      NIGHTSHIFT_REPORT_DIR: reportDir,
    },
    encoding: 'utf8',
  });

  assert.equal(resumeRun.status, 0, `Expected clean resume exit 0, got ${resumeRun.status}\n${resumeRun.stderr}`);
  const finalState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(finalState.status, 'completed');
  assert.equal(finalState.resumedCount, 1);
  assert.equal(finalState.completedSteps.length, 5);

  const logText = fs.readFileSync(logPath, 'utf8');
  const triageStarts = (logText.match(/Starting step-1-triage/g) || []).length;
  const reproStarts = (logText.match(/Starting step-2-reproduce/g) || []).length;
  const patchStarts = (logText.match(/Starting step-3-patch/g) || []).length;

  assert.equal(triageStarts, 1, 'step-1-triage must NOT re-run after resume');
  assert.equal(reproStarts, 1, 'step-2-reproduce must NOT re-run after resume');
  assert.equal(patchStarts, 1, 'step-3-patch should run exactly once after resume');
  assert.ok(fs.existsSync(path.join(reportDir, 'morning-report.md')));
  assert.ok(fs.existsSync(path.join(reportDir, 'morning-report.html')));

  console.log('PASS: pull-the-plug test verified crash at step-3-patch and zero-duplication resume!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
