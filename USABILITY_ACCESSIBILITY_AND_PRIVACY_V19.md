# DistributionFlow-ERP v19.0 — Usability, Accessibility, Privacy & Spark Free-Tier Disclosures

## 1. Zero-Training UX & Accessibility Highlights
- **Simple Mode Default (Progressive Disclosure):** Left Sidebar and Mobile Drawer present everyday essentials first; 1 tap expands **Advanced & Compliance** modules (`Double-Entry Books`, `Stock Audit`, `Schemes`, `Tally / SAP / GSTR-1`, `Principal Portal`, `Audit Trail`).
- **Role-Specific Home Screens:** Plain-language Quick Actions ("What would you like to do right now?") tailored for Owner, Accountant, Warehouse Manager, Sales Manager, Sales Rep, Delivery Exec, Retailer, Principal Admin, and Vendor roles.
- **Contextual Help (`FieldHint`):** Inline accessible `?` tooltips (`role="tooltip"`, `aria-label`) explain GSTIN, FEFO, Receivables, and ITC directly where users work.
- **Persistent 4-Language UI:** English (`EN`), Hindi (`हिन्दी`), Kannada (`ಕನ್ನಡ`), and Tamil (`தமிழ்`) saved automatically to `localStorage`, plus Indian business synonym search (`khata`, `udhaar`, `maal`, `parchi`, `bhada`, `godown`, `gaadi`).
- **Tablet & Mobile Ergonomics:** `<NumericInput>` eliminates Android `0499` leading-zero bugs across 100% of numeric inputs; bundled `192x192` & `512x512` PNG icons enable 1-tap Chrome "Install App" PWA mode on Lenovo Tab P12 and Android phones.

## 2. Privacy, Data Retention, Export & Customer Exit Policy
- **Strict Tenant Isolation:** Every distributor's data resides strictly under `/tenants/{tenantId}/...`. No cross-tenant queries are permitted for customer accounts.
- **Data Portability & Customer Exit:** Distributor Owners can export their entire workspace (all 25 collections) at any time via **Admin → Backup & Plans → Export Full JSON Backup** (plus CSV/XML exports for TallyPrime, GSTR-1, Party Ledgers, and Supplier Ledgers). Upon cancellation, accounts enter read/suspension lock and full backups remain portable in standard JSON/CSV formats.

## 3. Firebase Spark Free-Tier Limitations & Transparent Integration Boundaries
- **Included Free & Live Now:** Offline-exchange TallyPrime XML (Sales, Receipts, Payment/Expense Vouchers), GSTR-1 CSV/JSON, NIC E-Invoice v1.1 JSON, NIC E-Way Bill v1.03 JSON, SAP B1/S4HANA staging JSON, Double-Entry Management Books, Manual Bank Reconciliation, 0%-fee UPI Initiation + single-use License Keys, and real-time Cloud Firestore sync (up to Spark's 50,000 reads/day & 20,000 writes/day free quotas—protected via `limit(250)` pagination and 2-minute cross-device heartbeats).
- **Requires Paid External Services / Firebase Blaze (Not Auto-Connected):**
  1. Server-side Cloud Function triggers (`onDocumentWritten` — requires Firebase Blaze credit card). Mitigated via strict Firestore Security Rules + atomic client `writeBatch`.
  2. Live 1-click IRP E-Invoice / E-Way Bill APIs (requires paid Indian GSP credentials).
  3. Live SAP OData / Local Tally HTTP push (requires customer SAP license or local Windows Tally server).
  4. Automated recurring card/UPI mandate billing or live bank feed APIs (requires Razorpay/Stripe/Account Aggregator KYC).
