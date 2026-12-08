# DistributionFlow-ERP Phase 1 — Lenovo Tab P12 Deployment Guide (Zero PC Required)

## Step 1: Create Your Free GitHub Repository
1. Open Chrome on your Lenovo Tab P12 and go to https://github.com/new.
2. Name the repository `distributionflow-erp` (Private or Public) and tap **Create repository**.

## Step 2: Upload the Phase 1 ZIP
1. On your new repository page, tap **Add file** -> **Upload files**.
2. Select `distributionflow-erp-phase1.zip` from your tablet's Downloads folder.
3. Tap **Commit changes**.

## Step 3: Add the Auto-Extract & Deploy Workflow (One-Time)
Because GitHub only runs workflows from `.github/workflows/`, create `.github/workflows/deploy.yml` once via **Add file -> Create new file** and paste the YAML from inside the ZIP (or extract locally once). From Phase 2 onward, simply uploading the new ZIP triggers automatic backup, extraction, testing, and deployment!

## Step 4: Configure Free Secrets (No Credit Card Required)
Go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `CLOUDFLARE_API_TOKEN` (from Cloudflare Dashboard -> My Profile -> API Tokens -> Edit Cloudflare Workers/Pages)
- `CLOUDFLARE_ACCOUNT_ID` (from Cloudflare Dashboard URL)

## Step 5: View Your Real Test Report
1. Tap the **Actions** tab in GitHub.
2. Open the latest workflow run.
3. Scroll to **Artifacts** and download `phase1-test-report` to verify every automated test passed.

## Rollback Instructions
Every time a new ZIP is uploaded, GitHub Actions automatically creates a `backup/pre-YYYYMMDD-HHMMSS` branch before extracting. To roll back, go to **Branches**, open the backup branch, and merge or reset `main` to it.
