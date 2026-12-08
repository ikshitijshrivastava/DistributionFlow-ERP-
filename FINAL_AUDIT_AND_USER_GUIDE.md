# DistributionFlow-ERP v6.0 — Final 7-Persona Audit, Known Limitations & User Guide

## 1. 7-Persona End-to-End Audit Summary
1. **Senior Software Architect:** Strict multi-tenant isolation under `/tenants/{tenantId}/...`, cross-tenant Principal authorization boundary under `/principals/{principalId}/authorized_distributors/{tenantId}`, modular engines (`fefoEngine`, `gstEngine`, `orderToCashEngine`, `sfaDeliveryEngine`, `principalBiEngine`, `erpIntegrationEngine`, `saasEngine`), zero secrets in frontend code.
2. **Senior Developer:** TypeScript `strict: true`, Vite PWA with IndexedDB offline cache, Node 24 CI/CD with `@rollup/rollup-linux-x64-gnu` explicit optional dependency, 9 automated Vitest suites.
3. **Quality Assurance Engineer:** Automated test coverage across Indian compliance, FEFO allocation, 8-role RBAC, GST/Schemes, Order-to-Cash/Ageing, SFA/Delivery, Principal Portal/BI, TallyPrime/SAP/NIC E-Invoice, and SaaS Quotas/Backup.
4. **Distributor Business Owner:** Live KPIs, credit limit alerts, near-expiry & reorder alerts, full tenant JSON backup, and immutable audit trail.
5. **Field Salesperson & Delivery Executive:** Mobile-first bottom navigation, day-start attendance, consent-gated GPS check-in, offline order capture & sync queue, POD capture & cash reconciliation.
6. **Warehouse & Accounts User:** Barcode lookup, FEFO batch picking, GRN stock receipt, intra/inter-state GST invoicing, TallyPrime XML export, NIC E-Invoice v1.1 JSON export.
7. **Principal Company Management:** Multi-distributor Primary vs. Secondary sales dashboard, sell-through ratio, stock/expiry monitoring, and scheme/expiry claim approvals.

## 2. Known Limitations & Future Paid Upgrades
- **Live E-Invoice / E-Way Bill IRP API:** Requires paid GSP credentials; currently exports NIC v1.1 JSON for IRP upload.
- **Live SAP B1 / S/4HANA Push:** Requires customer SAP licences & OData/Service Layer endpoints; currently generates validated staging payloads.
- **Live TallyPrime Auto-Sync:** Requires Tally running locally with HTTP/ODBC port exposed; currently exports TallyPrime XML vouchers.
- **Automated Recurring SaaS Billing:** Requires Razorpay/Stripe KYC merchant account; currently supports manual/UPI plan activation.
- **High-Volume POD Photo Storage:** Firebase Storage requires Blaze plan (credit card); POD currently captures receiver name, timestamp, and cash/UPI reconciliation.

## 3. Rollback Instructions
Every ZIP upload automatically creates a `backup/pre-YYYYMMDD-HHMMSS` branch in GitHub before extraction. To roll back, open **Branches** in GitHub, select the desired backup branch, and merge or reset `main` to it.
