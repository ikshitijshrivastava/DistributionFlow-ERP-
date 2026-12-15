# DistributionFlow-ERP v20.0 — Zero-Training User Guide, Lenovo Tab P12 Deployment & Rollback

1. **One-Time GitHub Workflow Update:** In your GitHub repo -> `.github/workflows/deploy.yml` -> Edit -> paste Phase 20 `deploy.yml` -> Commit (GitHub blocks `GITHUB_TOKEN` from auto-overwriting workflow files during ZIP extraction).
2. **Publish `firestore-v20.rules`:** Paste all 6 compact parts into Firebase Console -> Firestore Database -> Rules -> Publish.
3. **Upload `distributionflow-erp-phase20.zip`:** Add file -> Upload files -> Commit changes. Verify all 28 unit suites + 15 real Firestore Emulator tests + production build + live HTML/manifest check pass in GitHub Actions.
4. **Instant Rollback:** Merge the auto-created `backup/pre-YYYYMMDD-HHMMSS` branch into `main` (or re-upload `distributionflow-erp-phase19.zip`) and restore the prior rules version in Firebase Console -> Rules -> Version History.
