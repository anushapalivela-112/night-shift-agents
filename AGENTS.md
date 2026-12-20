# AGENTS.md — Instructions for Tirion

## Project Goal
`nightshift-crew` is a small, crash-safe multi-agent crew built for the **Night Shift** hackathon (WeMakeDevs × Sonar × Future AGI). It runs overnight to triage SonarQube issues, reproduce flaky tests, route minimal patches through Tirion, verify checks, and generate an honest Morning Report.

## Coding Standards
- Pure Node.js ES modules (`.mjs`), zero external runtime dependencies.
- Use explicit `node:` import specifiers (`node:fs`, `node:path`, `node:child_process`).
- Never swallow errors silently; log structured error details to `runs/night-shift.log`.
- Keep all state mutations atomic via temp-file + rename in `src/checkpoint.mjs`.
- Validate every change with `npm test` and `npm run test:pull-the-plug`.

## Security & Quality Rules
- Never hardcode API keys, tokens, or secrets. Read only from environment variables.
- Prefer safe, minimal patches; never bypass SonarQube quality gates or weaken assertions.
- In CI / unattended runs, always invoke Tirion with `--prompt-permission-mode fail-on-ask --format result-json`.
