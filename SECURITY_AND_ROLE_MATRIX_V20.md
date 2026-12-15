# DistributionFlow-ERP v20.0 — Security Audit, Role-Permission & Collection Matrix

- Dedicated `vitest.config.ts` (28 unit/UI/E2E/financial/i18n/a11y suites) + `vitest.emulator.config.ts` (15 real Firebase Firestore Emulator allow/deny tests).
- Exact `balanceDue == grandTotal - amountPaid` (`isMoneyBalanced`) enforced in `firestore.rules` + integer-paise arithmetic (`src/lib/moneyMath.ts`) + audited `RECONCILED -> REVERSED` payment reversal.
- Strict Delivery Exec isolation: empty/missing `assignedUid` exception removed completely (`resource.data.assignedUid is string && resource.data.assignedUid == request.auth.uid`).
- Product cost protection: `products` & `inventory_batches` restricted to internal stock/finance roles; `sales_rep`, `delivery_exec`, and `retailer` subscribe only to non-cost `product_catalog` & `stock_availability`.
- Strict state-transition allowlists on `sales_orders` (`validSalesOrderTransition`), `principal_claims` (`validClaimStateTransition`), and `authorization_requests` (`PENDING -> APPROVED | REJECTED`).
- Transparent append-only Audit Logs: mandatory `serverTimestamp == request.time`, `tenantId == tenantId`, `validAuditEntityType`, and `verificationSource: 'CLIENT_VERIFIED_SESSION'`.
