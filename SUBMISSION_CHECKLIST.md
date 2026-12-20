# Night Shift Submission Checklist

**Deadline:** Wed, Dec 23, 2026 at 11:59 PM IST

## Fast Execution Timeline (from Mon, Dec 21, 2026)
- **Day 1 (Mon, Dec 21):**
  - [ ] Unzip `nightshift-crew` into a new **public GitHub repo** created during the hackathon.
  - [ ] Install **Tirion** (`curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh`) and **Omega** (`npm i -g @future-agi/omega`, requires Node.js `>= 22.18.0`).
  - [ ] Import the public GitHub repo into **SonarQube Cloud** and update `sonar-project.properties` with your real org & project key.
  - [ ] Add `SONAR_TOKEN` to GitHub repo secrets and confirm the **Quality Gate is PASSED on `main`**.
  - [ ] Run `npm test` and `npm run test:pull-the-plug` locally.
  - [ ] Kick off your **6+ hour unattended run** overnight: `npm start` (leave terminal running with `runs/night-shift.log` appending).
- **Day 2 (Tue, Dec 22):**
  - [ ] Verify `runs/night-shift.log` shows **6+ hours** of uninterrupted timestamped output.
  - [ ] Commit `runs/night-shift.log` and `reports/morning-report.md` / `.html`.
  - [ ] Record your **≤ 3-minute demo video** following `docs/DEMO_SCRIPT.md` (show Tirion build, agents running, pull-the-plug restart, and Morning Report).
- **Day 3 (Wed, Dec 23 — before 11:59 PM IST):**
  - [ ] Star `future-agi/omega` on GitHub (Apple HomeView draw).
  - [ ] Post on **both X and LinkedIn** tagging Sonar, Future AGI, and WeMakeDevs (`docs/SOCIAL_POSTS.md`).
  - [ ] Submit the official **feedback form** with repo link, SonarQube Cloud link, demo video link, and social post URLs.

## Qualification Gate Audit
- [ ] Public GitHub repo started during the hackathon (no employer code/secrets).
- [ ] README includes setup/run docs and discloses secondary AI tools.
- [ ] SonarQube Cloud linked with a **passing quality gate on `main`**.
- [ ] Unattended **6+ hour run** timestamped log saved in `runs/`.
- [ ] **Pull-the-plug test** proven and repeatable via `npm run test:pull-the-plug`.
- [ ] Demo video ≤ 3 minutes.
- [ ] Feedback form submitted before Dec 23, 2026 at 11:59 PM IST.
