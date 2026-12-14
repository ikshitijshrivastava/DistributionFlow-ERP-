# DistributionFlow-ERP v19.0 — Lenovo Tab P12 Deployment, Migration & Rollback Guide

## 1. Zero-Loss Migration from Phase 18.0.1 to Phase 19.0
- 100% backward-compatible with all existing Phase 18 Firestore collections and documents.
- Existing `PaymentReceipt` docs remain readable by Owners, Accountants, and Sales Managers; all new Phase 19 receipts automatically stamp `collectedByUid` for strict field-staff isolation.
- Existing `/saas_admins/{uid}` documents continue working seamlessly (defaulting to `vendor_super_admin`).

## 2. Deploy from Lenovo Tab P12 in 2 Simple Steps (No PC Required)
1. **Publish Phase 19 `firestore.rules` First:**
   - Open `https://console.firebase.google.com` -> your project -> **Build -> Firestore Database -> Rules**.
   - Clear the editor, paste the complete Phase 19 `firestore.rules` (provided in full text and as standalone `firestore-v19.rules`), and tap **Publish**.
2. **Upload `distributionflow-erp-phase19.zip` to GitHub:**
   - Open your `distributionflow-erp` repository in Chrome -> **Add file -> Upload files** -> select `distributionflow-erp-phase19.zip` -> tap **Commit changes**.
   - Open the **Actions** tab and wait ~2–3 minutes for `extract-test-deploy` to pass:
     - `tsc --noEmit`
     - All **27 Vitest suites**
     - **Real Firebase Firestore Emulator Security Rules Suite** (10 live allow/deny tests on Java 17)
     - Production PWA Build + Cloudflare Pages Deploy (`wrangler@3.99.0`)
     - Live HTML (`<div id="root">`) + `/manifest.webmanifest` verification
   - Download `phase19-qa-and-security-reports` from the Actions run to inspect `qa-release-report.md`.

## 3. Instant Rollback Procedure
- **Code Rollback:** Every upload creates an automatic `backup/pre-YYYYMMDD-HHMMSS` branch before extracting files. Open GitHub -> **Branches** -> merge the pre-Phase-19 backup branch into `main` (or re-upload your preserved `distributionflow-erp-phase18-fix1.zip`).
- **Firestore Rules Rollback:** Open Firebase Console -> **Firestore Database -> Rules -> Version History** -> select your previous Phase 18 version -> tap **Restore**.
