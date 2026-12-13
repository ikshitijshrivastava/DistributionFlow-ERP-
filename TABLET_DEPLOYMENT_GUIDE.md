# Lenovo Tab P12 Deployment, Phase 13 -> 14 Migration & Rollback Guide

## 1. Safe Migration for Existing Phase 13 Users (Zero Data Loss)
All Phase 13 Firestore collections and documents remain 100% backward-compatible:
1. Existing `/tenants/{tenantId}` documents without `accessExpiresAtMs` continue working seamlessly; once updated in Owner Console or renewed via License Key, `accessExpiresAtMs` is stamped automatically.
2. Existing Phase 13 staff accounts with `/user_directory/{uid}` and `/tenants/{tenantId}/users/{uid}` continue signing in normally. Any orphaned Auth user without a tenant profile will be safely prompted instead of auto-creating an empty company.
3. No existing invoices, batches, retailers, or ledgers need manual migration.

## 2. Step-by-Step Deployment on Lenovo Tab P12 (Zero PC Required)
1. **Publish Phase 14 Firestore Rules First:**
   - Open `https://console.firebase.google.com` -> your project -> **Build -> Firestore Database -> Rules**.
   - Select All -> Delete -> Paste the complete Phase 14 `firestore.rules` -> Tap **Publish**.
2. **Upload Phase 14 ZIP to GitHub:**
   - Open your `distributionflow-erp` GitHub repository in Chrome.
   - Tap **Add file -> Upload files**, select **`distributionflow-erp-phase14.zip`**, and tap **Commit changes**.
3. **Verify Automated QA Gate (21 Suites):**
   - Open the **Actions** tab and wait ~2 minutes for **`extract-test-deploy`** to turn green.
   - Open the run summary to read the auto-generated **`qa-release-report.md`** (Pass/Fail counts across all 21 suites) and verify the post-deploy HTTP 200 check on `https://distributionflow-erp.pages.dev`.

## 3. Instant Rollback Procedure (If Ever Needed)
Every upload automatically saves your prior working version in a `backup/pre-YYYYMMDD-HHMMSS` branch BEFORE extracting the new ZIP:
1. Open your GitHub repository -> tap **Branches**.
2. Locate the latest `backup/pre-...` branch created immediately before the Phase 14 upload.
3. Open a Pull Request from that backup branch into `main` (or re-upload your saved `distributionflow-erp-phase13.zip`) and commit to automatically re-deploy Phase 13.
4. If rolling back rules too, open Firebase Console -> Firestore -> **Rules -> Version History** and click **Restore** on the previous Phase 13 rules version.
