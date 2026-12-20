import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCheckpointStore } from '../src/checkpoint.mjs';

test('checkpoint store saves atomically and reloads completed steps', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-cp-'));
  const file = path.join(dir, 'checkpoint.json');
  const store = createCheckpointStore(file);

  let state = store.initRun({
    runId: 'test-run-1',
    mode: 'unit',
    totalSteps: 3,
    plannedSteps: ['s1', 's2', 's3'],
  });
  assert.equal(state.completedSteps.length, 0);

  state = store.markStepCompleted(state, 's1', { summary: 'done s1' });
  state = store.markStepCompleted(state, 's2', { summary: 'done s2' });

  const reloaded = store.load();
  assert.deepEqual(reloaded.completedSteps, ['s1', 's2']);
  assert.equal(reloaded.results.s1.summary, 'done s1');

  const resumed = store.recordResume(reloaded);
  assert.equal(resumed.resumedCount, 1);

  fs.rmSync(dir, { recursive: true, force: true });
});
