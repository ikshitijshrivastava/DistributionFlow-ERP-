# Phase 86 — Live Marketplace Reliability, Data Integrity, Zero-Training Usability & Vendor Governance Report (v86.0)

**Version:** `86.0.0-marketplace-reliability`  
**Infrastructure:** 100% Free Tier (GitHub Free + Firebase Spark No-Credit-Card + Cloudflare Pages)  
**Pre-Change Backup:** `backup-before-phase86-marketplace-reliability.zip`

---

## 1. Honest Commercial Pilot Acceptance Matrix

| # | Acceptance Criterion | Local Static Audit | Automated CI / Emulator Status | Physical Device Status |
|---|---|---|---|---|
| 1 | Two independent distributors & retailers transact across separate accounts | PASS (Code & Rules audited) | PENDING CI RUN (Emulator Test `#177` + `#182`) | **NOT TESTED** — Owner to run Section 6 physical checklist |
| 2 | All marketplace documents synchronise cleanly (add, update, delete) | PASS (`createMultiQueryReconciler` + 0 empty error callbacks) | PENDING CI RUN (Vitest #93 + Emulator `#180`) | **NOT TESTED** |
| 3 | Deleted & expired documents disappear everywhere immediately | PASS (Per-query bucket reconciliation + `expiresAtIso` filter) | PENDING CI RUN (Vitest #93 + Emulator `#180`) | **NOT TESTED** |
| 4 | Zero duplicate orders, invoices, payments, credit notes or negative stock | PASS (Atomic read-before-write transactions + idempotency keys) | PENDING CI RUN (Emulator `#178`) | **NOT TESTED** |
| 5 | Strict tenant, VIP pricing, private doc & Vendor quota isolation | PASS (2,662-line `firestore.rules` audited) | PENDING CI RUN (Emulator `#179`, `#181` — 182 live tests) | **NOT TESTED** |
| 6 | Dual ledgers & reconciliation match (GST, partial & full payments) | PASS (Engine + UI + Emulator `#177`) | PENDING CI RUN | **NOT TESTED** |
| 7 | Multi-distributor simultaneous cart works in LIVE mode with totals & terms | PASS (`cartsByDist` + totals/MOQ/obligations) | PENDING CI RUN (Vitest #93 + Emulator `#177`) | **NOT TESTED** |
| 8 | Application remains responsive (10.5k SKUs, 10 dist, 500 docs, 1k orders) | PASS (Pagination + 1.5 MB cache cap + CI microbenchmark) | PENDING CI RUN (`npm run perf:benchmark`) | **NOT TESTED** on physical Lenovo Tab P12 & Android phone |
| 9 | First-time users complete 8 routine tasks without detailed training | PASS (5-button home strips + natural Hindi/Hinglish) | PENDING CI RUN (Vitest #93) | **NOT TESTED** — Owner to record 8-task usability sheet |
| 10 | Automated CI, Firestore rules deploy, dual Cloudflare Pages deploy & rollback | PASS (`deploy-v86.yml` + pre-change backup) | PENDING CI RUN (`extract-test-deploy`) | **NOT TESTED** until GitHub Actions turns green |

> **Honest Verdict:** **READY FOR GITHUB ACTIONS VERIFICATION & OWNER PHYSICAL PILOT SIGN-OFF — NOT YET DECLARED COMMERCIAL PILOT COMPLETE** until GitHub Actions runs green (all 93 Vitest suites + 182 Firebase Emulator tests + Playwright Offline E2E + live site verification) AND the owner completes the physical 2-account test & 8-task first-time-user checklist in `Phase86-Marketplace-Reliability-And-Readiness-Pack-v86.xlsx`.

---

## 2. Free-Tier Firebase Spark Storage & Quota Analysis (No Credit Card Required)

Firebase Spark Free limits: **50,000 reads/day**, **20,000 writes/day**, **20,000 deletes/day**, **1,024 MiB (1 GiB) storage**.

| Scenario | Est. Daily Reads (% Spark) | Est. Daily Writes (% Spark) | Est. Storage MiB (% Spark) | Spark Free Fit |
|---|---|---|---|---|
| **3 Distributors × 5 Retailers** | ~1,375 (2.8%) | ~128 (0.6%) | ~23.3 MiB (2.3%) | **FITS EASILY** |
| **10 Distributors × 50 Retailers** | ~23,050 (46.1%) | ~1,160 (5.8%) | ~177.2 MiB (17.3%) | **FITS COMFORTABLY** |
| **10 Distributors × 100 Retailers** | ~44,200 (88.4%) | ~2,260 (11.3%) | ~332.9 MiB (32.5%) | **NEEDS QUOTA CARE (Reads approaching 50K/day)** |

### Free Alternative When Scaling Beyond 100 Retailers (Without Credit Card)
If a distributor network exceeds 100 active retailers or needs >340 KB PDF/Excel files, keep Firestore for structured SKUs/orders/invoices/metadata and host **public** brochure/rate-sheet links on **GitHub Releases / Google Drive Public View Links** (100% free, no credit card). Limitation: public links do not enforce Firestore per-retailer VIP access control, so **RETAILER_SPECIFIC private price sheets** must stay inside Firestore (compressed ≤ 240 KB photo / ≤ 340 KB PDF/Excel).

---

## 3. Vendor Console Governance Enhancements (Phase 86)

* **PAN / GSTIN Company Creation Count & Limit:** Extracts 10-char PAN from 15-char GSTIN (or explicit PAN), counts workspaces per legal entity, flags over-limit PANs, and validates new onboarding requests against `maxCompaniesPerPanOrGstin` + allocated `EXTRA_COMPANY_SLOT` add-ons.
* **Cloud Space & Operations Allocation:** Tracks and assigns per-tenant storage (MB) and daily cloud operations limits with live Spark capacity visibility.
* **Hybrid Plan + Additional Facility Billing:** Calculates Monthly/Yearly base plan + itemized facility add-ons (`EXTRA_COMPANY_SLOT`, `CLOUD_STORAGE_100MB`, `CLOUD_OPS_10K_PACK`, `EXTRA_USERS_5`, `EXTRA_OUTLET`, `B2B_DOCS_PACK`) + 18% GST.
* **Server-Side Security Enforcement:** `firestore.rules` blocks tenant self-modification of PAN caps, cloud storage, daily ops, and facility allocations (verified in Emulator Test `#181`).
