import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Atomic JSON checkpoint store designed to survive SIGINT, SIGTERM, and SIGKILL.
 * Every write goes to a sibling temp file, fsyncs, and renames atomically into place.
 */
export function createCheckpointStore(statePath = process.env.NIGHTSHIFT_STATE_PATH || 'state/checkpoint.json') {
  const resolved = path.resolve(statePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  function load() {
    if (!fs.existsSync(resolved)) {
      return null;
    }
    const raw = fs.readFileSync(resolved, 'utf8');
    return JSON.parse(raw);
  }

  function save(state) {
    const updated = {
      ...state,
      updatedAt: new Date().toISOString(),
    };
    const tmpPath = `${resolved}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeFileSync(fd, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, resolved);
    return updated;
  }

  function initRun({ runId, mode, totalSteps, plannedSteps }) {
    const initial = {
      runId: runId || `shift-${new Date().toISOString().replaceAll(':', '-')}`,
      mode,
      status: 'running',
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      resumedCount: 0,
      totalSteps,
      plannedSteps,
      completedSteps: [],
      results: {},
      findings: [],
      events: [
        {
          at: new Date().toISOString(),
          type: 'run_started',
          detail: `Initialized run in ${mode} mode with ${totalSteps} planned steps.`,
        },
      ],
    };
    return save(initial);
  }

  function markStepCompleted(state, stepId, result) {
    const completedSet = new Set(state.completedSteps);
    completedSet.add(stepId);
    const next = {
      ...state,
      completedSteps: Array.from(completedSet),
      results: {
        ...state.results,
        [stepId]: {
          ...result,
          completedAt: new Date().toISOString(),
        },
      },
      events: [
        ...state.events,
        {
          at: new Date().toISOString(),
          type: 'step_completed',
          stepId,
          detail: result.summary || `Completed ${stepId}`,
        },
      ],
    };
    return save(next);
  }

  function recordResume(state) {
    const next = {
      ...state,
      status: 'running',
      resumedCount: (state.resumedCount || 0) + 1,
      events: [
        ...state.events,
        {
          at: new Date().toISOString(),
          type: 'run_resumed',
          detail: `Resumed with ${state.completedSteps.length}/${state.totalSteps} steps already completed.`,
        },
      ],
    };
    return save(next);
  }

  function finalize(state, status = 'completed') {
    const next = {
      ...state,
      status,
      finishedAt: new Date().toISOString(),
      events: [
        ...state.events,
        {
          at: new Date().toISOString(),
          type: 'run_finished',
          detail: `Run ended with status=${status}.`,
        },
      ],
    };
    return save(next);
  }

  return {
    statePath: resolved,
    load,
    save,
    initRun,
    markStepCompleted,
    recordResume,
    finalize,
  };
}
