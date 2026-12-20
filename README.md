# NightShift Crew

An overnight AI developer crew built for the **Night Shift** hackathon (**WeMakeDevs × Sonar × Future AGI**). It triages SonarQube Cloud issues, reproduces failing/flaky tests, routes minimal fixes through **Tirion** (Sonar's coding agent), verifies quality gates, and writes an honest **Morning Report**—while surviving mid-run crashes with zero duplicate work.

## Architecture

```mermaid
flowchart LR
  A["1. Triage Agent<br/>(SonarQube Cloud API)"] --> B["2. Reproducer Agent<br/>(Test Suite)"]
  B --> C["3. Patcher Agent<br/>(Tirion CLI fail-on-ask)"]
  C --> D["4. Verifier Agent<br/>(Tests + Quality Gate)"]
  D --> E["5. Watch Cycles<br/>(6+ Hour Unattended Run)"]
  E --> F["6. Reporter Agent<br/>(Morning Report MD + HTML)"]
  CP[("Atomic Checkpoint<br/>state/checkpoint.json")] -. "crash-safe resume" .- A
  CP -. "crash-safe resume" .- C
  CP -. "crash-safe resume" .- E
```

## Quick Setup (Node.js ≥ 22.18.0)

1. **Install Tirion** (desktop + CLI) and **Omega**:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh
   npm i -g @future-agi/omega
   omega setup
   ```
2. **Configure environment**:
   ```bash
   cp .env.example .env
   # Fill in SONAR_ORG, SONAR_PROJECT_KEY, SONAR_TOKEN, and your model API key
   ```
3. **Run unit tests & the pull-the-plug crash recovery test**:
   ```bash
   npm test
   npm run test:pull-the-plug
   ```
4. **Run the fast demo & inspect the Morning Report**:
   ```bash
   npm run demo
   # Generates runs/night-shift.log and reports/morning-report.{md,html}
   ```
5. **Kick off the 6+ hour unattended run**:
   ```bash
   npm start
   # If interrupted or killed mid-job, resume safely without repeating work:
   npm run resume
   ```

## Pull-the-Plug Test (Crash-Safe Resume)

`src/checkpoint.mjs` writes state to a sibling temp file, calls `fs.fsyncSync`, and atomically renames it into `state/checkpoint.json`.

To verify recovery manually:
```bash
SIMULATE_CRASH_AT_STEP=step-3-patch node src/runner.mjs --demo --fresh
npm run demo:resume
```
Steps 1 and 2 are skipped because they are already committed in `state/checkpoint.json`; execution resumes cleanly at `step-3-patch`.

## SonarQube Cloud Integration

1. Import this public GitHub repository into [SonarQube Cloud](https://sonarcloud.io).
2. Update `sonar-project.properties` with your `sonar.organization` and `sonar.projectKey`.
3. Add `SONAR_TOKEN` to GitHub repository secrets so `.github/workflows/ci.yml` runs scans and checks the quality gate on `main`.

## Hackathon Submission Docs
- `docs/DEMO_SCRIPT.md` — ≤ 3-minute video storyboard
- `docs/SOCIAL_POSTS.md` — X and LinkedIn bonus drafts
- `docs/SUBMISSION_CHECKLIST.md` — step-by-step checklist through **Wed, Dec 23, 2026 (11:59 PM IST)**

## Secondary AI Tools Disclosure
- Initial project scaffold drafted with Gemini; reviewed, wired to live SonarQube Cloud + Tirion + Omega credentials, and verified locally before submission.
- **Note:** No employer code, data, or secrets are included.
