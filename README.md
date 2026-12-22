# DistributionFlow-ERP (`v32.0`)

**Free-tier, zero-training Indian Distribution & GST Billing ERP** built for **12-inch Android tablets (Lenovo Tab P12)** and **6-inch Android / iPhone portrait screens** — running 100% on **Firebase Spark (Free)** + **GitHub Actions (Free)** + **Cloudflare Pages (Free)** with **no Cloud Functions, no paid plans, and no credit card**.

---

## Core Features
* **Billing & Sales:** 4-Step Phone Billing Wizard (`Customer → Items → Review → Share`) + Advanced Tablet GST Billing + 1-Screen Quick Sale, Bill of Supply / Composition-Scheme mode, Estimate / Delivery Challan / Sales Order 1-tap Convert to Invoice, Doorstep Challan short/damage edit (auto-creates Credit Note), Same-day unpaid invoice edit with full history, Party-wise **"Set Rate Once"** price lists & last-rate memory, Unit Conversion (`Buy in BOX → Sell in PCS`), A4 GST PDF + 80mm Thermal POS + **Share PDF on WhatsApp**.
* **Purchases & Stock:** Quick Purchase Bill (No PO) with inline Supplier (GSTIN Mod-36 checksum) & inline 5-field Item creation, **Client-side Indian NIC GST e-Invoice QR Code scanner** (live camera + bill photo upload), FEFO batch allocation, Tablet **Physical Stock Count** (`Count by Rack` + weekly reminder), Self-healing negative-stock clearance on purchase/GRN.
* **Payments, Accounting & Governance:** Collections with **Cheque Register** (`Post-Dated → Deposited → Cleared / Bounced + Charges`), Advance / On-Account receipts, Settlement Discounts, FIFO auto-adjust, Overdue Party **1-tap WhatsApp Payment Reminders (Balance + UPI link)**, **Day Close & Cash Lock**, Double-Entry Books, GSTR-1 / GSTR-3B / TallyPrime XML, Universal **Proceed-with-Exception** governance + Exceptions Register + Monthly Owner Summary, **Owner-Accountant (Direct)** role, **Practice Mode** (1-tap wipe), **Simple Hindi / English Voice Search**, **Auto-Save Bill & Purchase Drafts**, **One-Tap Local Backup (JSON / CSV)** + weekly reminder, and **10-Minute Undo for Deletions**.

## Clean Modular Architecture (`src/lib/`)
* `payablesAndGstr3bEngine.ts` — Supplier Payables, GST Debit Notes, GSTR-3B & Backup Validation
* `cashbookAndStockAuditEngine.ts` — Cashbook, P&L, Party Ledger, Warehouse Valuation & Stock Audit
* `grnAndFieldReconciliationEngine.ts` — GRN validation & Field Collection Reconciliation
* `stakeholderIsolationEngine.ts` — Non-cost projections & Multi-role data isolation
* `commercialGrowthEngine.ts` — Onboarding checklist, renewal alerts & SaaS growth metrics
* `idGenerator.ts` & `secureCodeGenerator.ts` — `crypto.randomUUID()` document IDs & `crypto.getRandomValues()` 12-char invite/license codes
* `voiceSearchEngine.ts`, `draftPersistenceEngine.ts`, `localBackupEngine.ts`, `undoDeletionEngine.ts` — Daily resilience tools
* `appNavigationBuilder.ts` & `invoiceWorkflowHelpers.ts` — Extracted navigation & order-to-invoice workflow helpers

---

## One-Page Guide: How to Deploy & Test on Android (Lenovo Tab P12 & 6-Inch Phone)

### Part 1 — Free Cloud Setup (One-Time, ~10 Minutes)
1. **Firebase (Spark Free Plan):**
   * Open [console.firebase.google.com](https://console.firebase.google.com) → **Create project** (stays on free **Spark** plan, no credit card needed).
   * Enable **Authentication → Sign-in method → Email/Password**.
   * Create **Firestore Database** (pick `asia-south1 (Mumbai)`) → open **Rules** tab → paste `firestore.rules` from this repository → tap **Publish**.
   * Go to **Project Settings → General → Your apps → Web (`</>`)** and copy the 6 config values (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
2. **Cloudflare Pages (Free Plan):**
   * Open [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages** → name your project `distributionflow-erp`.
   * Copy your **Account ID** and create an API Token with **Cloudflare Pages: Edit** permission.
3. **GitHub Secrets (Free CI/CD):**
   * In your GitHub repository → **Settings → Secrets and variables → Actions → New repository secret**, add:
     * `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
     * `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`

### Part 2 — Deploy Any New ZIP From Your Android Tablet or Phone (1 Minute)
1. Open your GitHub repository in **Chrome** on your Lenovo Tab P12 or Android phone.
2. Tap **Add file → Upload files** → pick `distributionflow-erp-phase32-demo-videos.zip` → tap **Commit changes**.
3. Open the **Actions** tab and wait ~2–3 minutes for **`extract-test-deploy`** to turn green:
   * Automatically backs up `main`, extracts the ZIP, runs **`tsc --noEmit`**, runs **all 44 Vitest suites**, runs **all 33 live Firebase Firestore Emulator security tests**, builds the PWA, deploys to **`https://distributionflow-erp.pages.dev`**, and verifies HTTP 200 + PWA manifest.

### Part 3 — Install & Test as an Android App (PWA)
1. Open **`https://distributionflow-erp.pages.dev`** in **Android Chrome**.
2. Tap **⋮ → Add to Home screen → Install app** (installs full-screen with offline support on both your Lenovo Tab P12 and 6-inch Android phone).
3. **Quick 5-Minute Smoke Test (Safe in Practice Mode):**
   * Tap **Start Practice Mode (Sample Data)** on the Dashboard (keeps live cloud data 100% untouched).
   * **Voice Search (EN / HI):** On **Bill → Step Billing (Easy)** or **Masters**, tap the **Mic** icon (toggle **EN / HI** beside it), speak an item or customer name, and confirm instant filtering.
   * **Auto-Save Draft:** Add 2 items to a bill or purchase, switch to another Android app or refresh Chrome, return to Billing — confirm your items are still there with the green **Draft auto-saved** badge.
   * **One-Tap Backup:** Tap **Backup JSON** or **Backup CSV** on the Dashboard weekly reminder (or **Backup & Plans**) — confirm the file downloads directly into your Android **Downloads** folder.
   * **10-Minute Undo Delete:** Open **Masters**, tap the red trash icon on a sample customer or item, then tap **Undo Delete** on the dark bottom toast (or **Recently Deleted** card) within 10 minutes — confirm it restores cleanly.
   * **Exit Practice Mode:** Tap **Wipe Practice Data & Exit** on the purple top banner when ready to use live books.

---

## Automated Demo Recording Mode (Free Tools Only)

Open the app directly in **zero-login Demo Mode** inside the isolated Practice tenant (`practice_demo_showcase`) — **real Firebase cloud data is never read or written**, and the exact same deterministic dataset loads on every visit:

| Demo URL | Language | Recording Mode | Best For |
|---|---|---|---|
| `https://distributionflow-erp.pages.dev/?demo=1&lang=en` | English | Off | Interactive sales demos on tablet or phone |
| `https://distributionflow-erp.pages.dev/?demo=1&lang=hinglish` | हिंग्लिश (Devanagari + English) | Off | Hindi-belt distributor demos |
| `https://distributionflow-erp.pages.dev/?demo=1&lang=en&rec=1` | English | **On (`?rec=1`)** | Automated video recording (Playwright / Android Screen Recorder) |
| `https://distributionflow-erp.pages.dev/?demo=1&lang=hinglish&rec=1` | हिंग्लिश (Devanagari + English) | **On (`?rec=1`)** | Hinglish video tutorials & WhatsApp promos |

### What Loads Automatically (Identical Every Load)
* **Fixed Date & Invoice Series:** `2026-12-15` • Invoices `DEMO/26-27/001` through `DEMO/26-27/004` (always identical across reloads).
* **25 Items with Batches & Expiry:** `sku-demo-01`–`sku-demo-25` across 5 racks (`Rack A1`–`Rack E5`), including unit conversions (`BOX → PCS`), 2 near-expiry batches, and **1 zero-stock item** (`DEMO-25` — *Saffron Gold Basmati Rice 5kg*, qty `0`).
* **15 Customers & 4 Suppliers:** Including **1 customer near credit limit** (*Sri Lakshmi Super Mart*, ₹94,500 / ₹1,00,000 = 94.5%), **1 customer with pending details** (*Quick Mart Express*), and **1 customer with saved "Set Rate Once" rates** (*Annapurna Kirana Stores*).
* **2 Cheques & 3 Open Exceptions:** 1 Post-Dated Cheque (`CHQ-441021`), 1 Deposited Cheque (`CHQ-882914`), and 3 open unresolved exceptions (`NEGATIVE_STOCK`, `CREDIT_LIMIT_EXCEEDED`, `BELOW_COST_RATE`) that trigger the red badge and Dashboard **"To Fix"** card immediately.
* **Persistent Ribbon:** Shows **`DEMO – sample data`** (`data-testid="demo-sample-ribbon"`) at the top at all times.

### Recording-Friendly Flag (`?rec=1`) & Stable `data-testid` Selectors
* Suppresses browser PWA install banners (`beforeinstallprompt`) and hides transient toasts/reminders (`data-recording-hide="true"`).
* Enforces readable **minimum `16px` typography** across all screens (`[data-recording-mode="1"]`).
* Draws a clean **animated tap circle** (`data-testid="recording-tap-indicator"`) at every touch/click coordinate so viewers follow each step clearly.
* Key stable `data-testid` selectors for free Playwright recording scripts:
  * Ribbon & Tap Ring: `demo-sample-ribbon`, `recording-tap-indicator`
  * Navigation: `sidebar-nav-<tab>`, `bottom-nav-<tab>`, `mobile-bottom-more-btn`, `more-grid-item-<tab>`, `floating-new-bill-btn`
  * Header & Language: `header-search-btn`, `header-alerts-btn`, `header-profile-btn`, `header-lang-en`, `header-lang-hinglish`, `settings-lang-choice-en`, `settings-lang-choice-hinglish`
  * Step Billing: `step-customer-search-input`, `step-walkin-card`, `step-new-customer-btn`, `step-item-search-input`, `step-add-<skuId>`, `step-goto-review-btn`, `step-paymode-UPI`, `step-save-bill-btn`

### One-Command Automated Video Generation (`npm run demo:videos`)
See [`demo-videos/README.md`](./demo-videos/README.md) or run **Actions → Generate Automated Demo Videos (40 MP4s + SRTs)** on GitHub to download all 40 MP4s + SRTs directly on your Lenovo Tab P12.


---

## Architecture Overview (Dual-Site Suite)

DistributionFlow-ERP and RetailFlow share one Firebase Spark backend (`firestore.rules` + multi-tenant `/tenants/{tenantId}/...` collections) and deploy as two independent, installable PWAs on Cloudflare Pages:

* **Entry & Build Isolation (`src/main.tsx`, `vite.config.ts`):** `VITE_PRODUCT_MODE` (`suite`, `distributionflow`, or `retailflow`) strips cross-product screens at build time so `retailflow-erp.pages.dev` boots under 200 KB gzipped and stays 100% offline-ready for Counter POS, Returns, and Day Close.
* **Domain Types (`src/types/`):** Split into `erpDomain.ts`, `governanceDomain.ts`, `retailBaseDomain.ts`, and `retailOpsDomain.ts`, re-exported from `src/types/domain.ts`.
* **Storage & Atomic Sync (`src/lib/storageService.ts`, `src/lib/storageVendorRetailService.ts`, `src/lib/retailIndexedDbStore.ts`):** Local-first IndexedDB + deterministic atomic batch sync with optimistic concurrency and zero client-side secret exposure.
* **Localization (`src/lib/i18n.ts`, `src/lib/uiTextDictionary.ts`):** Unified English and Devanagari Hinglish dictionary (strictly zero Roman-script Hindi) guarded by automated Vitest checks against hardcoded English JSX text.
* **Modular Feature Panels (`src/components/`, `src/components/retail/`, `src/components/reports/`):** Every source file in `src/` is kept at or below 1,200 lines; Vendor Console panels (`OwnerConsolePanel`, `Vendor*`) stay isolated inside a lazy `vendor-console` chunk.
* **Security & QA (`firestore.rules`, `tests/`):** 69 Vitest unit/UI/E2E suites + 117 live Firebase Firestore Emulator security tests + Playwright Chromium Offline E2E run automatically in GitHub Actions on every upload.
