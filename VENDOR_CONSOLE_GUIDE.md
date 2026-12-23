# Vendor Console Guide (No-Code Tablet Handbook — Lenovo Tab P12)

This guide explains how to operate the **DistributionFlow-ERP Vendor Console** entirely from Chrome on your **Lenovo Tab P12** (or Android phone) without writing or editing any code.

---

## 1. Live Data vs Demonstration Data (लाइव बनाम डेमो डेटा)

Look at the full-width color banner at the very top of the Vendor Console before clicking any button:

* **Green Banner — `LIVE PRODUCTION — REAL CUSTOMERS` (`लाइव प्रोडक्शन — असली ग्राहक डेटा`):** You are connected to real Firebase Firestore data. Changes update real shops immediately.
* **Amber Banner — `DEMO DATA — PRACTICE ONLY` (`डेमो डेटा — केवल अभ्यास के लिए`):** You are in safe practice mode with sample shops and sample revenue. Nothing you tap here changes real shops.

---

## 2. Five Simple Sections (5 आसान सेक्शन)

On tablets and phones, you can switch sections from the top bar OR the sticky **Bottom Quick-Nav Bar** (`Home`, `Customers`, `Revenue`, `Support`, `Health`):

1. **Home (`होम`):** Four big summary tiles (**Customers needing attention**, **Trials ending**, **Requests to answer**, **Revenue this month**) plus **Who to Call This Week** with 1-tap WhatsApp buttons.
2. **Customers (`ग्राहक`):** Fast virtualized list of all shops. Tap **Customer 360°** on any shop to see its plan, quota bars, per-site app versions (`DistributionFlow` & `RetailFlow`), sync errors, support notes, and guided wizards (**Grant Product / Trial**, **Change Plan**, **Suspend / Reactivate**). Dense legacy controls stay hidden under **Advanced Customer & Suite Controls (Optional)**.
3. **Subscriptions & Revenue (`सदस्यता व आय`):** Renewals Calendar with 1-tap WhatsApp reminders, Revenue & GST Ledger (Taxable, 18% GST, Collected, CSV export), Plan Designer & Quotes, and License Key Studio.
4. **Support (`सपोर्ट`):** 3-Shop Pilot Dashboard (sessions/day, bills/till, errors, sync failures, slowest actions, top 5 confusing screens), Help Diagnostics Viewer, Targeted Announcements, Scheduled Maintenance, and Support Tickets.
5. **System Health & Safety (`सिस्टम हेल्थ व सुरक्षा`):**
   * **System Health Overview:** Live traffic-light check of Firebase Spark free quota (50,000 reads / 20,000 writes), sync errors, unsynced bills, outdated app versions, and Maintenance Mode status.
   * **Sensitive Action Audit History:** Searchable, filterable timeline of every sensitive change (who changed what, old → new value, IST timestamp, and reason) with 1-tap **Export Audit CSV**.
   * **Fair-Use Guard & Second Vendor-Admin Approval Queue:** 70%/90% Spark quota alerts and two-admin approval for price changes, plan deletes, and kill-switch actions.
   * **Vendor Team & Roles** and **Global Controls & UPI**.

---

## 3. Safe Confirmations, 10-Minute Undo & Audit History (सुरक्षित पुष्टि और 10-मिनट Undo)

* Every sensitive action (suspending a customer, revoking a license key, publishing global platform settings or Maintenance Mode) opens a touch-friendly **Safe Confirmation Dialog** showing whether you are in **LIVE** or **DEMO** mode, what will change, **1-tap Quick Reason chips** (no slow tablet typing required), and a safety checkbox for high-impact actions.
* Every confirmed change is automatically saved to the append-only **Audit History** (`vendor_change_logs`) and triggers a **10-minute Undo** banner at the top of the screen.

---

## 4. Zero-Code Deployment From Your Lenovo Tab P12 (सिर्फ़ ZIP अपलोड करें)

1. Download the release ZIP (`distributionflow-erp-phase73-usability-and-docs-final.zip`) on your tablet.
2. Open your **`distributionflow-erp`** repository in Chrome → tap **Code → Add file → Upload files** → choose the ZIP → tap **Commit changes**.
3. Open the **Actions** tab (~4–5 minutes): GitHub automatically backs up your previous version to a `backup/pre-...` branch, extracts the ZIP, runs TypeScript strict checks, all **77 automated Vitest suites**, all **123 live Firebase Firestore Emulator tests**, Playwright Offline E2E, and deploys both Cloudflare Pages sites (`distributionflow-erp` and `retailflow-erp`) on the free tier.
4. No Firebase Console rules edits or terminal commands are required for this release.
