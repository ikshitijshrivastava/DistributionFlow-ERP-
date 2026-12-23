# Lenovo Tab P12 — Complete Setup, Upload, Usage, Backup & Rollback Guide (v73.0)

> **Primary Handbook:** For the simplified all-in-one handbook, see **`LENOVO_TAB_P12_HANDBOOK.md`** and **`README.md`**.

Designed exclusively for **no-code operation in Chrome on your Lenovo Tab P12** (zero terminal commands, zero manual code editing, zero paid services).

---

## 1. GitHub Upload Instructions (Lenovo Tab P12)

1. Download **`distributionflow-erp-phase73-usability-and-docs-final.zip`** to your tablet's **Downloads** folder.
2. Open Chrome → visit your **`distributionflow-erp`** GitHub repository (`main` branch).
3. Tap **Add file** → **Upload files**.
4. Tap **choose your files** → open **Files / Downloads** → select **`distributionflow-erp-phase73-usability-and-docs-final.zip`**.
5. Wait until the upload bar reaches 100% → tap the green **Commit changes** button.
6. Tap the **Actions** tab → open the running **`DistributionFlow-ERP v73 CI/CD`** workflow (~4–5 minutes).
7. Wait for all steps to turn green:
   * Auto-Backup branch created (`backup/pre-YYYYMMDD-HHMMSS`)
   * `npm audit` Security Check
   * TypeScript Strict Type Check
   * 77 Automated Vitest Suites
   * 123 Live Firebase Firestore Emulator Security Tests
   * RetailFlow Playwright Offline E2E Test
   * Production PWA Builds & Bundle Budgets
   * Live Deploy to `distributionflow-erp.pages.dev` and `retailflow-erp.pages.dev`

---

## 2. First-Time Setup & Daily Usage

### For You (Software Vendor Administrator)
1. Open `https://distributionflow-erp.pages.dev/?portal=vendor` in Chrome and sign in with your Vendor Admin account.
2. Check the top **Environment Banner**: Green (`LIVE PRODUCTION`) = real shops; Amber (`DEMO DATA`) = safe practice.
3. Use the **5 sections** (top bar or sticky bottom tablet bar):
   * **Home:** Review 4 KPIs and **Who to Call This Week** (1-tap WhatsApp).
   * **Customers:** Tap **Customer 360°** on any shop to grant RetailFlow/DistributionFlow, extend trial, change plan, or check per-site app versions.
   * **Subscriptions & Revenue:** Track renewals, GST revenue ledger, quotes, and license keys.
   * **Support:** Open **Three-Shop Live Operations Monitor** (switch between **Live Shops Only** and **Demo Simulator**, download Consolidated or per-shop CSV/JSON), view anonymous Feedback & top 5 confusing screens.
   * **System Health & Safety:** Check Spark free quota %, sync errors, searchable **Audit History** (with CSV export), and **Second Vendor-Admin Approvals**.

### For Your Three Pilot Shopkeepers
1. Open `https://retailflow-erp.pages.dev` on the shop tablet → Chrome menu (`⋮`) → **Add to Home screen / Install app**.
2. Complete the **10-Minute Shop Setup** (Shop type, GST status, 30 top items, Manager PIN).
3. Tap **Prepare for offline** in the header until the badge turns green.
4. Everyday billing takes 5 simple steps: **1. Open Counter → 2. Scan/Select item → 3. Quantity → 4. Cash / UPI / Split / Credit / Card → 5. Receipt (Print or WhatsApp)**.
5. At closing time: open **Day Close** (auto-loads today's actual POS totals) → count notes → lock day → send WhatsApp summary → open **Safety & Backup** and tap **Download Verified Backup**.
6. For risk-free staff training: open **3-Shop Demo Pack** → tap **DEMO DATA IMPORT** → practice freely → tap **DEMO RESET** anytime (real business data is never touched).

---

## 3. Backup & Rollback Instructions (Zero Data Loss)

### Shop Data Backup & Dry-Run Restore
1. In RetailFlow, open **Safety & Backup** → tap **Download Verified Backup JSON** (save to tablet Downloads or Google Drive).
2. To restore on a replacement tablet: open **Safety & Backup** → paste/load the backup file → tap **Run Dry-Run Check** first → verify checksum + record counts → tap **Confirm Restore**.

### Instant Release Rollback (If Any Release Has an Issue)
1. **Option A — 1-Click Cloudflare Pages Rollback (Fastest, 15 seconds):**
   * Open Cloudflare Dashboard → **Workers & Pages** → select `retailflow-erp` or `distributionflow-erp` → **Deployments** → tap `⋮` on the previous green deployment → **Rollback to this deployment**.
2. **Option B — Full GitHub Repository Restore From Auto-Backup:**
   * Every ZIP upload automatically creates a `backup/pre-YYYYMMDD-HHMMSS` branch in GitHub (and you also have `backup-before-phase73-usability-docs-polish.zip` saved locally).
   * Simply upload the previous known-good ZIP via **GitHub → Add file → Upload files → Commit changes** to redeploy the exact previous release cleanly.
3. **Tablet Refresh Rule:** Ask the shopkeeper to confirm the header status dot shows **0 pending offline bills**, then reload once online so the rolled-back app version activates safely.
