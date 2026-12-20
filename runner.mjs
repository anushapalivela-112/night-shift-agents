import { createLogger } from './logger.mjs';
import { createCheckpointStore } from './checkpoint.mjs';
import {
  triageAgent,
  reproducerAgent,
  patcherAgent,
  verifierAgent,
  reporterAgent,
} from './agents.mjs';

function parseArgs(argv) {
  const args = {
    resume: false,
    fresh: false,
    demo: false,
    reportOnly: false,
    hours: 6,
    intervalMin: 15,
    cycles: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--resume') args.resume = true;
    else if (a === '--fresh') args.fresh = true;
    else if (a === '--demo') args.demo = true;
    else if (a === '--report-only') args.reportOnly = true;
    else if (a === '--hours' && argv[i + 1]) args.hours = Number(argv[++i]);
    else if (a === '--interval-min' && argv[i + 1]) args.intervalMin = Number(argv[++i]);
    else if (a === '--cycles' && argv[i + 1]) args.cycles = Number(argv[++i]);
  }
  return args;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const logger = createLogger(process.env.NIGHTSHIFT_LOG_PATH);
  const store = createCheckpointStore(process.env.NIGHTSHIFT_STATE_PATH);
  const dryRun = args.demo ? true : process.env.NIGHTSHIFT_DRY_RUN !== 'false';
  const crashAtStep = process.env.SIMULATE_CRASH_AT_STEP || '';

  const baseSteps = [
    { id: 'step-1-triage', label: 'Triage SonarQube & local hygiene issues' },
    { id: 'step-2-reproduce', label: 'Run & verify test suite stability' },
    { id: 'step-3-patch', label: 'Route fix task through Tirion CLI' },
    { id: 'step-4-verify', label: 'Verify tests & SonarQube quality gate' },
    { id: 'step-5-report', label: 'Generate Morning Report (MD + HTML)' },
  ];

  // Add overnight watch cycles when running in 6+ hour unattended mode
  const totalCycles = args.demo
    ? 0
    : args.cycles !== null
      ? args.cycles
      : Math.max(0, Math.floor((args.hours * 60) / Math.max(1, args.intervalMin)));

  const plannedSteps = [
    ...baseSteps.slice(0, 4),
    ...Array.from({ length: totalCycles }, (_, i) => ({
      id: `watch-cycle-${String(i + 1).padStart(2, '0')}`,
      label: `Overnight heartbeat & SonarQube drift check #${i + 1}`,
    })),
    baseSteps[4],
  ];

  let state = args.fresh ? null : store.load();

  if (args.reportOnly) {
    if (!state) {
      throw new Error(`No checkpoint found at ${store.statePath}. Run npm run demo first.`);
    }
    reporterAgent({ logger, state });
    return;
  }

  if (state && (args.resume || state.status === 'running')) {
    state = store.recordResume(state);
    logger.info(
      'system',
      `Resumed run ${state.runId} from checkpoint (${state.completedSteps.length}/${state.totalSteps} completed).`
    );
  } else {
    state = store.initRun({
      mode: args.demo ? 'demo' : `overnight-${args.hours}h`,
      totalSteps: plannedSteps.length,
      plannedSteps: plannedSteps.map((s) => s.id),
    });
    logger.info(
      'system',
      `Started new run ${state.runId} (${plannedSteps.length} steps, dryRun=${dryRun}).`
    );
  }

  let interrupted = false;
  const handleSignal = (sig) => {
    interrupted = true;
    logger.warn('system', `Received ${sig}; checkpoint saved at ${state.completedSteps.length}/${state.totalSteps}. Restart with --resume.`);
    store.save({ ...state, status: 'interrupted' });
    process.exit(130);
  };
  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);

  const stepsToRun = state.plannedSteps.length === plannedSteps.length
    ? plannedSteps
    : state.plannedSteps.map((id) => ({ id, label: id }));

  for (const step of stepsToRun) {
    if (interrupted) break;

    if (state.completedSteps.includes(step.id)) {
      logger.info('checkpoint', `Skipping already-completed step: ${step.id}`);
      continue;
    }

    if (crashAtStep && crashAtStep === step.id) {
      logger.error('system', `SIMULATED PULL-THE-PLUG CRASH before executing ${step.id}`);
      process.exit(99);
    }

    logger.info('system', `Starting ${step.id}: ${step.label}`);
    let result;

    if (step.id === 'step-1-triage') {
      result = await triageAgent({ logger });
    } else if (step.id === 'step-2-reproduce') {
      result = reproducerAgent({ logger });
    } else if (step.id === 'step-3-patch') {
      result = patcherAgent({
        logger,
        triageResult: state.results['step-1-triage'],
        reproducerResult: state.results['step-2-reproduce'],
        dryRun,
      });
    } else if (step.id === 'step-4-verify') {
      result = await verifierAgent({
        logger,
        triageResult: state.results['step-1-triage'],
        reproducerResult: state.results['step-2-reproduce'],
      });
    } else if (step.id.startsWith('watch-cycle-')) {
      const waitMs = args.demo ? 0 : Math.max(1000, args.intervalMin * 60 * 1000);
      if (waitMs > 0) {
        logger.info('watch', `Sleeping ${args.intervalMin}m before ${step.id}...`);
        await sleep(waitMs);
      }
      result = await triageAgent({ logger });
    } else if (step.id === 'step-5-report') {
      result = reporterAgent({ logger, state });
    } else {
      result = { summary: `Completed ${step.id}` };
    }

    state = store.markStepCompleted(state, step.id, result);
    logger.info('checkpoint', `Committed ${step.id} (${state.completedSteps.length}/${state.totalSteps})`);
  }

  state = store.finalize(state, 'completed');
  logger.info('system', `Run ${state.runId} finished cleanly (${state.completedSteps.length}/${state.totalSteps}).`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
