# Lenovo Tab P12 No-Code Handbook (v73.0 — English & हिंग्लिश)

Everything you need to set up, run daily operations, test safely in Demo Mode, take backups, upload updates, and roll back — **100% from Chrome on your Lenovo Tab P12**, with zero coding, zero terminal commands, and zero credit-card tools.

---

## 1. Demo Mode vs Live Mode (डेमो बनाम लाइव मोड — कभी न घबराएँ)

| Check | Demo Mode (`DEMO`) | Live Mode (`LIVE`) |
| :--- | :--- | :--- |
| **Top Color Banner** | **Amber / Emerald Practice Banner** (`DEMO MODE — Practice Data`) | **Green Banner** (`LIVE PRODUCTION — REAL CUSTOMERS`) |
| **Header Status Dot** | `DEMO_LOCAL` | `CLOUD_LIVE` (or `OFFLINE_QUEUED` when internet is off) |
| **Data Used** | 18 synthetic demo products, 3 demo shops, sample bills | Your real shops, real GST bills, real stock & real Khata |
| **Cloud Safety** | **Never** writes to real Firebase Firestore | Saves locally first, then syncs securely to your tenant in Firestore |
| **Reset & Recovery** | **DEMO RESET** clears only practice data (+ 1-tap **Restore Demo Pack**) | Protected by Safe Confirmations, Audit History & 10-minute Undo |

**Golden Rule:** Before editing a real customer or plan in Vendor Console, glance at the top banner — **Green = Live**, **Amber = Demo**.

---

## 2. First-Time Setup (पहली बार सेटअप — 10 मिनट)

### A. For Each Retail Shopkeeper (`https://retailflow-erp.pages.dev`)
1. Open `https://retailflow-erp.pages.dev` in Chrome on the shop tablet.
2. Tap Chrome menu (`⋮`) → **Add to Home screen** → **Install** (gives a full-screen POS app icon).
3. Sign in with the shop owner account → complete the **10-Minute Setup Wizard** (Shop Type, GST Regular/Composition, 30 top fast-moving items, 4-digit Manager PIN).
4. Tap **Prepare for offline** in the header until the badge turns green (**Ready for offline**).
5. Tap **हिंदी / EN** and **A / A+ / A++** in the header to pick each staff member's preferred language and font size.

### B. For You as Software Vendor (`https://distributionflow-erp.pages.dev/?portal=vendor`)
1. Open `https://distributionflow-erp.pages.dev/?portal=vendor` in Chrome and sign in with your Vendor Admin account.
2. Verify both sites are listed in **Firebase Console → Authentication → Settings → Authorized Domains**:
   * `distributionflow-erp.pages.dev`
   * `retailflow-erp.pages.dev`
3. Verify **`firestore.rules`** (2,220 lines) is published in **Firebase Console → Firestore Database → Rules**.

---

## 3. Daily Use — Minimum Clicks (रोज़मर्रा का उपयोग)

### RetailFlow Shop Counter (5 Steps)
1. **Open Counter (`1. काउंटर`):** Tap **Counter POS** — your 30 fastest-selling picture tiles appear immediately.
2. **Add Item (`2. आइटम`):** Scan an EAN-13 barcode, type in English or Hindi (`sugar` / `चीनी` / `atta` / `आटा`), or tap a picture tile. Loose items open the Weight (grams) or ₹ Amount calculator automatically.
3. **Quantity (`3. मात्रा`):** Tap the big 44px `−` / `+` buttons (MRP guard and quantity-slab offers run automatically).
4. **Payment (`4. पेमेंट`):** Tap **Cash**, **UPI**, **Split (Cash + UPI)**, **Credit (Khata)**, or **Card**.
5. **Receipt (`5. रसीद`):** Tap **Complete Bill & Print Receipt** → saves instantly offline, prints 58mm/80mm slip, or sends on WhatsApp.

### Returns, Day Close & Daily Backup
* **Partial or Full Return:** Open **Bills** → tap **Return** on the bill → adjust per-item remaining quantity (`−` / `+`) → enter short reason + 4-digit Manager PIN (over-returns and duplicate returns are automatically blocked).
* **Day Close (Closing Time):** Tap **Day Close** (auto-loads today's actual Cash, UPI, and Card totals for that shop only, deducting Cash refunds) → enter note counts → tap **Lock Day** → share summary on WhatsApp.
* **Daily Backup (30 Seconds):** Tap **Safety & Backup** → tap **Download Verified Backup JSON**.
* **Staff Practice (Zero Risk):** Tap **3-Shop Demo Pack** → tap **DEMO DATA IMPORT** → practice billing/returns freely → tap **DEMO RESET** when done (real shop data is never touched).

### Vendor Console Daily Check (5 Sections)
Use the top bar or sticky bottom tablet bar (`Home`, `Customers`, `Revenue`, `Support`, `Health`):
* **Home:** Check the 4 KPI cards and **Who to Call This Week** (1-tap WhatsApp).
* **Customers:** Tap **Customer 360°** on any shop to grant RetailFlow/DistributionFlow, change plan, or check sync health.
* **Subscriptions & Revenue:** Track renewals, GST ledger, quotes, and license keys.
* **Support:** Open **Three-Shop Live Operations Monitor** (toggle **Live Shops Only** vs **Demo Simulator**, download Consolidated or per-shop CSV/JSON).
* **System Health & Safety:** Monitor free Spark quota %, download **Audit History CSV**, and approve high-risk changes.

---

## 4. Uploading a New Release ZIP From Lenovo Tab P12

1. Download **`distributionflow-erp-phase73-usability-and-docs-final.zip`** to your tablet's **Downloads** folder.
2. Open Chrome → visit your **`distributionflow-erp`** repository on GitHub (`main` branch).
3. Tap **Add file → Upload files** → choose the ZIP → wait for 100% → tap **Commit changes**.
4. *(Only when `deploy.yml` itself changes)* Open **`.github` → `workflows`** → **Add file → Upload files** → choose **`deploy.yml`** → **Commit changes**.
5. Tap **Actions** (~5 minutes) and confirm every check turns green (Auto-Backup, Strict `npm ci`, `npm audit`, TypeScript, **77 Vitest suites**, **123 live Firestore Emulator tests**, Playwright Offline E2E, dual Cloudflare Pages deploys, and independent live verification of both websites).

---

## 5. Safe Backup & Rollback Guide (बैकअप और रोलबैक — 0 डेटा लॉस)

### Instant 15-Second Website Rollback (Cloudflare Pages)
1. Open [Cloudflare Dashboard](https://dash.cloudflare.com) in Chrome.
2. Tap **Workers & Pages** → select **`retailflow-erp`** or **`distributionflow-erp`**.
3. Open **Deployments** → tap `⋮` on the previous green build → tap **Rollback to this deployment**.

### Full GitHub Repository Rollback
* Every ZIP upload automatically creates a verified remote backup branch (`backup/pre-YYYYMMDD-HHMMSS`) **before** extracting a single file.
* To roll back completely from your tablet, simply upload your saved previous backup ZIP (for example `backup-before-phase73-usability-docs-polish.zip`) via **GitHub → Add file → Upload files → Commit changes**.

### Safe Restore of Shop Data on a Replacement Tablet
1. Open RetailFlow → **Safety & Backup** → paste/load the shop's Verified Backup JSON.
2. Tap **Run Dry-Run Check** first and confirm checksum + bill counts look right.
3. Tap **Apply Verified Restore**. *(Always confirm the header status dot shows **0 pending offline bills** before refreshing a tablet after a rollback.)*
