# Lenovo Tab P12 No-Code Handbook — Unified B2B Commerce, RetailFlow POS & DistributionFlow-ERP (v90.0 — English & हिंग्लिश)

Everything you need to set up, connect distributors & retailers, test safely in the 3D×5R Demo Sandbox, run daily operations, take backups, upload updates, and roll back — **100% from Chrome on your Lenovo Tab P12**, with zero coding, zero terminal commands, and zero credit-card tools.

---

## 1. Demo Mode vs Live Mode (डेमो बनाम लाइव मोड — कभी न घबराएँ)

| Check | Demo Mode (`DEMO_SANDBOX`) | Live Mode (`LIVE`) |
| :--- | :--- | :--- |
| **Top Color Banner** | **Amber Practice Banner** (`ISOLATED DEMO ENVIRONMENT • ZERO REAL MONEY`) | **Green / Indigo Banner** (`LIVE PRODUCTION` / `LIVE B2B NETWORK`) |
| **Header Status Dot** | `DEMO_LOCAL` | `CLOUD_LIVE` (or `OFFLINE_QUEUED` when internet is off) |
| **Data Used** | 3 fictional distributors, 5 fictional retailers, 108 synthetic Indian products, 15 demo connections | Your real distributors, real kirana shops, real GST bills, real stock & real ledgers |
| **Cloud Safety** | **Never** writes to real Firebase Firestore (blocked by `firestore.rules` `dataMode == 'LIVE'`) | Saves safely and syncs strictly to tenant-isolated Firestore |
| **Reset & Recovery** | **Reset Demo Environment** clears only sandbox data (+ 1-tap **Restore Demo Sandbox** Undo) | Protected by inline Safe Confirmations, Audit History & 10-minute Undo |

---

## 2. First-Time Setup (पहली बार सेटअप — 10 मिनट)

### A. Publish `firestore.rules` Once in Firebase Console
1. After uploading the latest ZIP to GitHub (~1 min), open **`firestore.rules`** in GitHub → tap **Raw** → **Select all** → **Copy**.
2. Open **Firebase Console → Firestore Database → Rules** → **Select all** → **Paste** → tap **Publish** (**2,631 lines** total).
3. Confirm both `distributionflow-erp.pages.dev` and `retailflow-erp.pages.dev` are listed under **Firebase Console → Authentication → Settings → Authorized Domains**.

### B. Retail Shopkeeper Setup (`https://retailflow-erp.pages.dev`)
1. Open `https://retailflow-erp.pages.dev` in Chrome → menu (`⋮`) → **Add to Home screen** → **Install**.
2. Sign in → complete the **10-Minute Setup Wizard** → tap **Prepare for offline** until green.
3. Tap **हिंदी / EN** and **A / A+ / A++** to set language and comfortable tablet font size.

### C. Distributor Setup (`https://distributionflow-erp.pages.dev`)
1. Open `https://distributionflow-erp.pages.dev` in Chrome → sign in as Distributor Owner.
2. Open **Orders (`Sales Order Portal`)** — the top **Distributor Trade Portal** strip gives 1-tap access to **Manage Connected Retailers**, **Catalogue, Price Lists & Schemes**, **Incoming B2B Orders & Dispatch**, **B2B Invoices, Payments & Recon**, **Claims, Consolidation & Alerts**, and **B2B Demo Sandbox (3D×5R)**.

---

## 3. Try the Complete 16-Step B2B Commerce Demo in 60 Seconds (Zero Risk)

1. Open **DistributionFlow → Orders → `B2B Demo Sandbox (3D×5R)`** OR **RetailFlow → `Buy from Distributor` → `B2B Demo (3D×5R)`**.
2. Tap **`Import Demo Data`** — loads 3 distributors (6 warehouses), 5 retailers, 108 realistic Indian products (324 listings across 0%/5%/12%/18%/28% GST), 15 approved connections, 6 price lists, and 9 schemes into the isolated sandbox.
3. Tap **`Run Guided Commerce Demo (16 Steps)`** — executes all 16 real workflows end-to-end and lets you download the Markdown/JSON test report.
4. Tap **`Generate Sample Transactions`** (Partial + Backorder, Inter-State IGST, Damage Claim → Credit Note, Replacement, Renegotiated Price) or **`Download Demo Data`** (4 CSV files + Complete JSON).
5. Tap **`Reset Demo Environment`** anytime when done (your LIVE business data is never touched).

---

## 4. Everyday Operations — Minimum Clicks

* **Retailer Buying from Distributors (`Buy from Distributor`):** Browse connected distributors → compare MRP, Trade Rate + GST & **BEST PRICE** → tap **Add to Cart** → **Place B2B Order Now** → track in **My B2B Orders** (1-tap Repeat Order shows price-change alerts before confirmation) → tap **Confirm Goods Received (POD)** → record partial/full payments in **Invoices & Recon** → raise photo-backed claims in **Claims & Alerts**.
* **Distributor Trade Portal (`Orders`):** Approve incoming orders in 1 tap (locks Price Protection) or **Bulk Approve** → **Allocate Warehouse Stock** (multi-warehouse + auto Backorders) → **Pack & Dispatch** → **Generate Linked GST Invoice** → review **Claims, Consolidation & Alerts** (Split/Combine route batches & approve Credit Notes / Replacements).
* **RetailFlow Counter POS:** 5-step billing (`Open → Item → Qty → Cash/UPI/Split/Credit/Card → Receipt`) → **Day Close** → **Safety & Backup → Download Verified Backup JSON**.

---

## 5. Uploading a Release ZIP on Lenovo Tab P12

1. Download **`distributionflow-erp-phase88-live-b2b-workflow-enhancements.zip`** to your tablet's **Downloads** folder.
2. Open **`distributionflow-erp`** on GitHub in Chrome (`main` branch) → tap **Add file → Upload files** → choose **`distributionflow-erp-phase88-live-b2b-workflow-enhancements.zip`** → tap **Commit changes**.
3. *(Optional, when updating workflow step titles)* Upload **`deploy.yml`** into **`.github/workflows/`** → tap **Commit changes**.
4. Open **Actions** (~5 minutes) and verify **`DistributionFlow-ERP v88 CI/CD`** finishes green through Auto-Backup, strict `npm ci`, `npm audit`, TypeScript strict check, **95 Vitest suites**, **189 live Firestore Emulator security tests**, Playwright Offline E2E, dual Cloudflare deploys, and independent live verification of both websites.

---

## 6. Safe Backup & Rollback Guide (बैकअप और रोलबैक — 0 डेटा लॉस)

### Option A — Instant 15-Second Website Rollback (Cloudflare Pages)
1. Open [Cloudflare Dashboard](https://dash.cloudflare.com) in Chrome.
2. Tap **Workers & Pages** → choose **`distributionflow-erp`** or **`retailflow-erp`**.
3. Tap **Deployments** → tap `⋮` on the previous green build → tap **Rollback to this deployment**.

### Option B — Full GitHub Repository Rollback (Zero Terminal Commands)
* Every ZIP upload automatically creates a verified remote backup branch (`backup/pre-YYYYMMDD-HHMMSS`) **before** extracting any file.
* You also have complete local restore backups saved from every stage, including the pre-B2B standalone baseline (`COMPLETE-BACKUP-PRE-B2B-COMMERCE-v73.0.1.zip` / `distributionflow-erp-phase73-usability-and-docs-final.zip`) and `backup-before-phase88-live-b2b-workflow-enhancements.zip`. Simply upload the desired backup ZIP via **GitHub → Add file → Upload files → Commit changes** to restore cleanly.
* *Shopkeeper Tablet Safety Rule:* Before reloading a shop tablet after a rollback, confirm the top status dot shows **0 pending offline bills**, then reload once online.

---

## Automatic `deploy.yml` Updates from Uploaded ZIP (One-Time 2-Minute Setup — 100% Free)

GitHub blocks the default `GITHUB_TOKEN` from modifying `.github/workflows/deploy.yml`. To let future ZIP uploads update `deploy.yml` automatically without ever copy-pasting YAML again:

1. In Chrome on your Lenovo Tab P12, open **GitHub → Profile icon (top-right) → Settings → Developer settings (bottom-left) → Personal access tokens → Tokens (classic) → Generate new token (classic)**.
2. Set Note: `DistributionFlow Workflow Sync`, Expiration: **No expiration** (or 1 year), and tick **ONLY** `repo` and `workflow` → tap **Generate token** → copy the `ghp_...` token.
3. Open your **`distributionflow-erp`** repository → **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: **`WORKFLOW_SYNC_PAT`**
   - Secret: paste your `ghp_...` token → tap **Add secret**.
4. Paste **`deploy-v90.yml`** once into `.github/workflows/deploy.yml` and commit.
5. From every future ZIP onward, simply upload the ZIP to `main` — GitHub Actions backs up the old commit (including old `deploy.yml`), validates the new workflow, updates `.github/workflows/deploy.yml`, and automatically launches a fresh run with the new workflow!
