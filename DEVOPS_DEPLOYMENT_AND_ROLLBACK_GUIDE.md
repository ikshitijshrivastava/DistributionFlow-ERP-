# DistributionFlow-ERP & RetailFlow — DevOps Deployment, Live Verification & Rollback Guide (v73.0)

Designed 100% for **Lenovo Tab P12 (Chrome browser)** using only **free, zero-credit-card tools** (GitHub Free, Firebase Spark Free Tier, Cloudflare Pages Free Tier).

---

## 1. Important One-Time Workflow Activation Note (Why GitHub Requires 1 Extra Upload)

GitHub's built-in Actions security policy prevents the automated ZIP-extraction bot from modifying `.github/workflows/deploy.yml` itself (`unzip -o ... -x ".github/workflows/*"`). That is why your previous GitHub Actions logs still showed older step names.

To activate the hardened current v73 pipeline on your Lenovo Tab P12 (**2 minutes, zero coding**):

### Step A — Update `.github/workflows/deploy.yml` Directly in GitHub (One-Time)
1. Download the standalone **`deploy.yml`** file provided with this release onto your Lenovo Tab P12.
2. Open your **`distributionflow-erp`** repository in Chrome → tap the **`.github`** folder → tap **`workflows`**.
3. Tap **Add file** → **Upload files** → choose **`deploy.yml`** → wait for upload → tap **Commit changes** (GitHub replaces `.github/workflows/deploy.yml` cleanly).

### Step B — Upload the Complete current v73 Release ZIP
1. Return to the main repository root (`Code` tab) → tap **Add file** → **Upload files**.
2. Choose **`distributionflow-erp-phase73-usability-and-docs-final.zip`** → tap **Commit changes**.
3. Open **Actions** (~5 minutes) and confirm **`DistributionFlow-ERP v73 CI/CD`** passes every gate green:
   * Remote backup branch `backup/pre-YYYYMMDD-HHMMSS` created & verified **before** extracting the ZIP
   * Strict lockfile check (`check-lockfile-reproducibility.mjs`) + reproducible **`npm ci`** (zero fallback to `npm install`)
   * `npm audit` (production dependencies) & TypeScript strict type check
   * All **77 Vitest suites** + **123 live Firebase Firestore Emulator tests** + **Playwright Offline E2E** + dual bundle-budget checks
   * Strict deployment of **both** `distributionflow-erp.pages.dev` AND `retailflow-erp.pages.dev` (zero failure suppression!)
   * Independent live post-deploy verification of **both** websites (`HTTP 200`, `<div id="root">`, primary JS bundle `200`, valid PWA `manifest.webmanifest` JSON, and RetailFlow `offline-cashier-manifest.json`)
   * Downloadable artifact **`phase73-usability-and-docs-final-qa-reports`** containing `deployment-release-report.md`, `deployment-release-report.json`, `live-deployment-verification.md`, `live-deployment-verification.json`, `qa-release-report.md`, `test-report.json`, `emulator-test-report.json`, `npm-audit-report.json`, `bundle-size-report*.md`, and `offline-e2e-report.json`.

---

## 2. How to Download Test & Deployment Reports on Your Tablet

1. Open your GitHub repository → tap **Actions** → open the completed **`DistributionFlow-ERP v73 CI/CD`** run.
2. Read the instant executive tables right inside the **Summary** page (QA Report + Dual-Site Live Verification + Deployment Release Verdict).
3. Scroll down to **Artifacts** → tap **`phase73-usability-and-docs-final-qa-reports`** to download all Markdown & JSON reports as a single ZIP.

---

## 3. Clear Rollback Instructions (Zero Data Loss, Zero Terminal Commands)

### Option A — 15-Second Instant Website Rollback (Cloudflare Pages)
Use this if either live website shows an issue right after deployment:
1. Open [Cloudflare Dashboard](https://dash.cloudflare.com) in Chrome on your tablet.
2. Tap **Workers & Pages** → select **`distributionflow-erp`** or **`retailflow-erp`**.
3. Open **Deployments** → find the previous green deployment → tap the three dots (`⋮`) → tap **Rollback to this deployment**.
4. Confirm both sites return to the previous live build immediately (no code upload needed).

### Option B — Full GitHub Repository Rollback (Using Auto-Backup Branch or Backup ZIP)
Every ZIP upload automatically pushes a verified backup branch `backup/pre-YYYYMMDD-HHMMSS` to GitHub **before** extracting a single file:
1. **Easiest Tablet Method:** Upload your saved local backup ZIP (`backup-before-phase73-usability-docs-polish.zip`) via **GitHub → Add file → Upload files → Commit changes** to redeploy the exact previous release cleanly.
2. **Or via GitHub Web Branch Switch:** Open `deployment-release-report.md` from the failed run's Artifacts to see the exact `backupBranch` name (`backup/pre-...`), download that branch as a ZIP from GitHub (**Code → Switch branch → Download ZIP**), and upload it back to `main`.

### Shopkeeper Tablet Refresh Safety Rule
Before asking a shopkeeper to reload after a rollback, verify the top status dot in RetailFlow shows **0 pending offline bills** (so no unsynced local bills are interrupted), then reload once while online.
