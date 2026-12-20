import { execFileSync } from 'node:child_process';

/**
 * Invokes Sonar's Tirion coding agent in headless CI mode using its documented flags:
 *   --prompt-permission-mode fail-on-ask
 *   --format result-json
 *   --timeout <seconds>
 *
 * When NIGHTSHIFT_DRY_RUN=true (default for safe local demos), returns a structured
 * dry-run plan instead of mutating repository files.
 */
export function runTirionTask(prompt, options = {}) {
  const dryRun = options.dryRun ?? process.env.NIGHTSHIFT_DRY_RUN !== 'false';
  const bin = options.bin || process.env.TIRION_BIN || 'tirion';
  const timeoutSec = Number(options.timeoutSec || process.env.TIRION_TIMEOUT_SEC || 180);

  if (dryRun) {
    return {
      mode: 'dry-run',
      status: 'simulated',
      command: `${bin} --prompt-permission-mode fail-on-ask --format result-json --timeout ${timeoutSec}`,
      promptPreview: prompt.slice(0, 180),
      summary: 'Dry-run verified Tirion command payload without modifying source files.',
      filesChanged: [],
    };
  }

  const args = [
    '--prompt-permission-mode',
    'fail-on-ask',
    '--format',
    'result-json',
    '--timeout',
    String(timeoutSec),
    prompt,
  ];

  const stdout = execFileSync(bin, args, {
    encoding: 'utf8',
    timeout: (timeoutSec + 15) * 1000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const parsed = JSON.parse(stdout);
    return {
      mode: 'live',
      status: 'completed',
      result: parsed,
      summary: parsed.summary || 'Tirion completed task in headless mode.',
      filesChanged: parsed.filesChanged || [],
    };
  } catch {
    return {
      mode: 'live',
      status: 'completed-raw',
      rawOutput: stdout.trim().slice(0, 2000),
      summary: 'Tirion returned non-JSON output; inspect rawOutput before applying.',
      filesChanged: [],
    };
  }
}
