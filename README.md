# DistributionFlow-ERP & RetailFlow POS — Master Documentation (v73.0)

**Commercial-Grade Indian Distribution ERP, Offline-First Retail POS & Vendor SaaS Console**  
Built for non-technical shopkeepers, distributors, and administrators operating on a **Lenovo Tab P12** (or Android phone) using **100% genuinely free, zero-credit-card infrastructure** (GitHub Free, Firebase Spark Free Tier, Cloudflare Pages Free Tier).

---

## Live Production Websites & Practice Links

* **DistributionFlow-ERP (Distributors & Suite):** `https://distributionflow-erp.pages.dev`
* **RetailFlow POS (Indian Retail Shopkeepers):** `https://retailflow-erp.pages.dev`
* **Parent Company Vendor Console:** `https://distributionflow-erp.pages.dev/?portal=vendor`
* **Safe Practice / Recording Demo Links (`DEMO – sample data` — never touches real customer data):**
  * English Demo: `/?demo=1&lang=en&rec=1`
  * Devanagari Hinglish Demo: `/?demo=1&lang=hinglish&rec=1`

---

## Complete Feature Matrix (Verified Implemented)

1. **DistributionFlow-ERP (Wholesale & FMCG Distribution):**
   * GST Invoicing (B2B/B2C, HSN, CGST/SGST/IGST, E-Invoice QR), Quick Sale, Quick Purchase, Supplier Payables & GSTR-3B (`payablesAndGstr3bEngine.ts`), FEFO Stock Batches, Physical Stock Audit (with inline safe confirmation), SFA & Delivery POD, Principal Claims & BI, Double-Entry Accounting, Day Close, Custom Report Builder, and Role-Locked Team Management (with inline safe suspend confirmation).
2. **RetailFlow POS (Zero-Training Indian Retail Counter):**
   * 5-Step Guided Counter (`1. Open → 2. Item → 3. Qty → 4. Pay → 5. Slip`), 30 Picture Tiles, EAN-13 Barcode + English/Hindi Search, Loose-Weight (g→kg) & ₹ Amount Billing, Cash / UPI / Split (Cash+UPI) / Credit (Khata) / Card, Exact 2%/5% Quick Bill Discounts & Quantity-Slab Offers, Hold & Resume Bills, Partial & Full Returns with Manager PIN + Over-Return Guard, Purchases/GRN, Outlet-Isolated Day Close, Offline-First IndexedDB Sync, Multi-Till Series, 58mm/80mm & WhatsApp Receipts, and 3-Shop Demo Data Pack (`DEMO DATA IMPORT` / `DEMO RESET` with 1-tap Undo).
3. **Parent Company Vendor Console (5 Simple Sections):**
   * **Home** (4 KPIs + Who to Call This Week), **Customers** (Customer 360° + Guided Wizards), **Subscriptions & Revenue** (Renewals, GST Ledger, Quotes, License Keys), **Support** (Three-Shop Live Operations Monitor + Demo Simulator + CSV/JSON Exports + Anonymous Feedback), and **System Health & Safety** (Spark 70%/90% Fair-Use Guard, Searchable Audit History CSV, Second Vendor-Admin Approvals).
4. **Tablet-First Usability, Bilingual i18n & Safety:**
   * English & natural Devanagari Hinglish across all screens (`uiTextDictionary.ts`), per-user `A / A+ / A++` text size, 44px–48px touch targets, `text-base` inputs (no Android Chrome auto-zoom), plain-language single-sentence shopkeeper error messages (`friendlyErrorEngine.ts`), inline safe confirmations for destructive actions, 10-minute Undo, and strict Demo vs Live data separation.

---

## Architecture Overview

* **Frontend & Offline PWA:** React 18, TypeScript (strict), Tailwind CSS, Vite 8 (Rolldown chunk isolation pinning `boot-core` + `vite/preload-helper`, lazy-loading `vendor-console` and `firebase-firestore`), Workbox PWA service worker (`vite-plugin-pwa`), and IndexedDB atomic sync bundles.
* **Key Domain Engines (`src/lib/`):**
  * Retail POS & Reconciliation: `retailFlowEngine.ts`, `retailOfflineStore.ts`, `retailPaymentsEngine.ts`, `retailOffersEngine.ts`, `retailPurchasesEngine.ts`, `retailStockControlEngine.ts`, `retailDayCloseEngine.ts`, `retailReportsEngine.ts`, `retailHardeningEngine.ts`, `retailThreeShopDemoPack.ts`.
  * Distribution & GST Accounting: `gstEngine.ts`, `transactionEngine.ts`, `accountingEngine.ts`, `payablesAndGstr3bEngine.ts`, `fefoEngine.ts`, `cashbookAndStockAuditEngine.ts`.
  * Monitoring, Governance & UX: `pilotMonitoringEngine.ts`, `pilotTelemetryEngine.ts`, `vendorSystemHealthEngine.ts`, `entitlementsEngine.ts`, `friendlyErrorEngine.ts`, `uiTextDictionary.ts`, `sparkQuotaEngine.ts`.
* **Security & Multi-Tenant Isolation (`firestore.rules`):** Strict tenant membership (`isTenantMember`), role-based permissions, outlet isolation (`hasOutletAccess`), zero card credentials (`hasNoCardCredentials`), zero PII in pilot telemetry/monitoring (`hasNoPilotPersonalData`), append-only ledgers, and strict `dataMode == 'LIVE'` enforcement so demo/simulated data can never enter production Firestore.
* **CI/CD & Live Verification (`scripts/` & `.github/workflows/deploy.yml`):** Automated pre-extract remote backup branch, reproducible `npm ci` (`check-lockfile-reproducibility.mjs`), `npm audit`, `tsc --noEmit`, **77 Vitest suites**, **123 live Firebase Firestore Emulator rules tests**, Playwright Offline E2E, dual bundle-budget verification, strict zero-suppression Cloudflare deploy of both sites, independent live HTTP/PWA verification of both sites (`verify-live-deployments.mjs`), and downloadable release/QA reports (`generate-deployment-report.mjs`, `generate-qa-report.mjs`).

---

## How to Deploy & Test on Android (Lenovo Tab P12 — Zero Terminal Commands)

See **`LENOVO_TAB_P12_HANDBOOK.md`** for the complete step-by-step illustrated tablet guide covering First-Time Setup, Daily Use, Demo vs Live Mode, Backup, and 15-Second Rollback.

1. Download **`distributionflow-erp-phase73-usability-and-docs-final.zip`** to your Lenovo Tab P12 Downloads folder.
2. Open Chrome → visit your **`distributionflow-erp`** GitHub repository (`main` branch).
3. Tap **Add file → Upload files** → choose **`distributionflow-erp-phase73-usability-and-docs-final.zip`** → tap **Commit changes**.
4. *(If updating the workflow file directly)* Upload the standalone **`deploy.yml`** into **`.github/workflows/`** → tap **Commit changes**.
5. Open the **Actions** tab (~5 minutes) and verify **`DistributionFlow-ERP v73 CI/CD`** passes every check green and deploys both `distributionflow-erp.pages.dev` and `retailflow-erp.pages.dev`.

---

## Documentation Index

* **`LENOVO_TAB_P12_HANDBOOK.md`** — Primary all-in-one no-code handbook (Setup, Daily Use, Demo vs Live, Backup & Rollback).
* **`RETAILFLOW_POS_GUIDE.md`** — Shopkeeper 5-step counter billing & 3-Shop Demo Data Pack guide.
* **`VENDOR_CONSOLE_GUIDE.md`** — Vendor Admin operations, Safe Confirmations & Audit History guide.
* **`PILOT_PLAYBOOK.md`** — 3-Shop Pilot Day 0–14 field checklist & WhatsApp diagnostics.
* **`DEVOPS_DEPLOYMENT_AND_ROLLBACK_GUIDE.md`** — CI/CD workflow verification, artifact download & rollback steps.
* **`CLOUDFLARE_DUAL_SITE_SETUP.md`** — Free dual Cloudflare Pages site configuration.
* **`COMMERCIAL_LAUNCH_AUDIT_REPORT_V70.md`** & **`THREE_SHOP_QA_AUDIT_REPORT_V72.md`** — Historical audit trails & defect logs.
