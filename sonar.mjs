import fs from 'node:fs';
import path from 'node:path';

/**
 * Fetches live SonarQube Cloud quality gate status & open issues when SONAR_TOKEN
 * and SONAR_PROJECT_KEY are configured. Falls back cleanly to a local static scan
 * in offline or dry-run environments.
 */
export async function fetchSonarFindings({
  hostUrl = process.env.SONAR_HOST_URL || 'https://sonarcloud.io',
  projectKey = process.env.SONAR_PROJECT_KEY || '',
  token = process.env.SONAR_TOKEN || '',
  scanDir = 'src',
} = {}) {
  const isConfigured =
    Boolean(token) &&
    Boolean(projectKey) &&
    !projectKey.startsWith('YOUR_');

  if (isConfigured) {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    const qgUrl = `${hostUrl.replace(/\/$/, '')}/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`;
    const issuesUrl = `${hostUrl.replace(/\/$/, '')}/api/issues/search?componentKeys=${encodeURIComponent(projectKey)}&statuses=OPEN,CONFIRMED&ps=20`;

    const [qgRes, issuesRes] = await Promise.all([
      fetch(qgUrl, { headers }),
      fetch(issuesUrl, { headers }),
    ]);

    if (!qgRes.ok || !issuesRes.ok) {
      throw new Error(
        `SonarQube API request failed (qualityGate=${qgRes.status}, issues=${issuesRes.status})`
      );
    }

    const qgData = await qgRes.json();
    const issuesData = await issuesRes.json();

    return {
      source: 'sonarqube-cloud',
      qualityGate: qgData?.projectStatus?.status || 'UNKNOWN',
      issues: (issuesData?.issues || []).map((issue) => ({
        key: issue.key,
        severity: issue.severity,
        type: issue.type,
        rule: issue.rule,
        component: issue.component,
        line: issue.line ?? null,
        message: issue.message,
      })),
    };
  }

  // Offline / unconfigured fallback: scan local source files for common hygiene signals
  const findings = scanLocalFiles(scanDir);
  return {
    source: 'local-static-fallback',
    qualityGate: findings.some((f) => f.severity === 'CRITICAL') ? 'ERROR' : 'OK',
    issues: findings,
  };
}

function scanLocalFiles(rootDir) {
  const dir = path.resolve(rootDir);
  if (!fs.existsSync(dir)) return [];

  const issues = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      issues.push(...scanLocalFiles(fullPath));
      continue;
    }
    if (!/\.(mjs|js|ts|tsx)$/.test(entry.name)) continue;

    const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
    const rel = path.relative(process.cwd(), fullPath);
    lines.forEach((line, idx) => {
      const relSelf = rel.endsWith('sonar.mjs');
      if (!relSelf && /\bTODO\b|\bFIXME\b/.test(line)) {
        issues.push({
          key: `local-${rel}-${idx + 1}`,
          severity: 'MINOR',
          type: 'CODE_SMELL',
          rule: 'local:todo-marker',
          component: rel,
          line: idx + 1,
          message: line.trim(),
        });
      }
      if (!relSelf && /eval\s*\(/.test(line)) {
        issues.push({
          key: `local-eval-${rel}-${idx + 1}`,
          severity: 'CRITICAL',
          type: 'VULNERABILITY',
          rule: 'local:no-eval',
          component: rel,
          line: idx + 1,
          message: 'Avoid dynamic eval() calls.',
        });
      }
    });
  }
  return issues;
}
