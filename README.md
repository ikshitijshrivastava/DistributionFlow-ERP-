# DistributionFlow-ERP (`v29.0`)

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
2. Tap **Add file → Upload files** → pick `distributionflow-erp-phase29-voice-drafts-refactor.zip` → tap **Commit changes**.
3. Open the **Actions** tab and wait ~2–3 minutes for **`extract-test-deploy`** to turn green:
   * Automatically backs up `main`, extracts the ZIP, runs **`tsc --noEmit`**, runs **all 41 Vitest suites**, runs **all 33 live Firebase Firestore Emulator security tests**, builds the PWA, deploys to **`https://distributionflow-erp.pages.dev`**, and verifies HTTP 200 + PWA manifest.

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
