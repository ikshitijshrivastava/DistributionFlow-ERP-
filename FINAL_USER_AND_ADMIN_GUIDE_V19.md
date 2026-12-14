# DistributionFlow-ERP v19.0 — Quick-Start User & Administrator Guide

## First-Time Distributor Setup (Zero Training Needed)
1. Sign up on `https://distributionflow-erp.pages.dev` -> **Create Account** (leave Staff Invite Code blank to create your company as Owner).
2. Follow the **Guided Go-Live Setup Checklist** on your Dashboard:
   - **Step 1:** Open **Company & GST** -> save Legal Name, 15-character GSTIN, State Code, Bank details, and UPI ID.
   - **Step 2:** Open **Masters** -> add (or Bulk CSV Import) Branches, Retailers, Principals, and Product SKUs.
   - **Step 3:** Open **Purchase & GRN** -> create a Purchase Order and tap **Receive GRN** to record real Batch Numbers and Expiry Dates.
   - **Step 4:** Open **GST Billing & Returns** -> select a Retailer, add SKUs (FEFO batches & Trade Schemes apply automatically), and print/share your GST Invoice.
   - **Step 5:** Open **Collections & Ageing** -> record UPI/Cash/Bank receipts (or confirm Field Receipts submitted by Sales Reps & Delivery Execs).
3. Invite staff via **Team & Invites** -> select their exact role -> share the single-use code (`DF-XXXX-XXXX`).

## Parent Company Vendor Administrator Guide
- Bookmark **`https://distributionflow-erp.pages.dev/?portal=vendor`** on your Lenovo Tab P12.
- Register your UID once in Firebase Console under `/saas_admins/{uid}` with `active: true` and `vendorRole: "vendor_super_admin"`.
- Add Sales, Commercial, Finance, and Support team members under **Vendor Team & Roles** (and activate their UIDs in `/saas_admins/{uid}` with their assigned `vendorRole`).
- Use **Plan Designer & Quotes** to edit pricing/users/simultaneous screens and print branded **Commercial Proposals (PDF)**.
- Use **License Key Studio** to mint single-use activation keys after verifying customer UPI UTRs, and print **SAC 998314 GST Tax Invoices (PDF)** from **Revenue & GST Ledger**.
