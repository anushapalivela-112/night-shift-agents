import fs from 'node:fs';
import path from 'node:path';

/**
 * Timestamped append-only logger writing to both stdout and runs/night-shift.log.
 */
export function createLogger(logPath = process.env.NIGHTSHIFT_LOG_PATH || 'runs/night-shift.log') {
  const resolved = path.resolve(logPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  function write(level, agent, message, meta = null) {
    const ts = new Date().toISOString();
    const metaSuffix = meta ? ` | ${JSON.stringify(meta)}` : '';
    const line = `[${ts}] [${level}] [${agent}] ${message}${metaSuffix}`;
    fs.appendFileSync(resolved, `${line}\n`, 'utf8');
    console.log(line);
    return line;
  }

  return {
    logPath: resolved,
    info: (agent, message, meta) => write('INFO', agent, message, meta),
    warn: (agent, message, meta) => write('WARN', agent, message, meta),
    error: (agent, message, meta) => write('ERROR', agent, message, meta),
  };
}
