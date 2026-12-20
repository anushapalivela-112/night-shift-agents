# Demo Video Script (≤ 3 Minutes)

Target runtime: **2:45** (strictly under the 3:00 cap).

## 0:00 – 0:25 | Hook & The Chore
- Show your terminal and the Morning Report (`reports/morning-report.html`).
- Say: *"Every night, repos collect SonarQube issues and flaky test alerts. Night Shift Crew handles that chore overnight—built with Tirion and orchestrated on Omega—and survives a mid-run crash."*

## 0:25 – 0:55 | Built with Tirion (Sonar)
- Show `AGENTS.md`, `sonar-project.properties`, and a short clip of Tirion desktop/CLI reviewing or fixing a file with SonarQube checks connected.
- Show the **passing SonarQube Cloud Quality Gate** on `main`.

## 0:55 – 1:40 | Running on Omega + Pull-the-Plug Test
- Show `omega.config.json` and `runs/night-shift.log` from your 6+ hour unattended run.
- Run the live pull-the-plug test (`SIMULATE_CRASH_AT_STEP=step-3-patch node src/runner.mjs --demo --fresh` or `kill -9` mid-job).
- Restart with `npm run demo:resume` — highlight the log line:
  `Skipping already-completed step: step-1-triage`
  `Skipping already-completed step: step-2-reproduce`

## 1:40 – 2:20 | Morning Report Walkthrough
- Open `reports/morning-report.html` and point out:
  - Quality gate status
  - Tests status
  - Crash recovery count (`resumedCount`)
  - Honest "What Needs Your Attention" items

## 2:20 – 2:45 | Close
- Show public GitHub repo URL, `runs/night-shift.log` timestamp range (6+ hours), and thank Sonar, Future AGI, and WeMakeDevs.
