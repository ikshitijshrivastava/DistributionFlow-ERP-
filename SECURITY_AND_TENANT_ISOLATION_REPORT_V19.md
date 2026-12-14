# DistributionFlow-ERP v19.0 — Security, Tenant Isolation & Access-Control Matrix

## 1. Phase 18.0.1 Security Audit Findings & Phase 19 Fixes
| ID | Severity | Defect Confirmed in Phase 18.0.1 | Phase 19 Hardening Applied |
| :--- | :--- | :--- | :--- |
| SEC-19-01 | P0 Critical | `tenant_invites` allowed Distributor Owner unrestricted updates (risk of changing `role`, `tenantId`, or `usedByUid`). | Locked owner updates strictly to revocation (`active: true -> false`, `!('usedByUid' in resource.data)`, `affectedKeys().hasOnly(['active'])`). |
| SEC-19-02 | P0 Critical | `audit_logs` allowed omitting `serverTimestamp` and owner bootstrap path lacked `serverTimestamp`. | Enforced MANDATORY `request.resource.data.serverTimestamp == request.time` on EVERY `audit_logs` create path; updated `provisionOwnerTenantInFirestore` to stamp `serverTimestamp()`. |
| SEC-19-03 | P0 Critical | `payments` and `credit_notes` allowed `read: if isTenantMember(tenantId)`, exposing financial receipts to warehouse/retailer/field roles. | Restricted `payments` and `credit_notes` reads strictly by role & ownership (`collectedByUid` for field staff, `retailerId` for retailers); field staff MUST create payments with `reconciliationStatus == 'PENDING_RECONCILIATION'`. |
| SEC-19-04 | P0 Critical | `invoices` payment updates lacked numeric bounds and status-to-balance parity checks at DB layer. | Enforced `amountPaid >= resource.data.amountPaid`, `amountPaid <= grandTotal`, `balanceDue >= 0`, `PAID => balanceDue == 0`, `PARTIAL => balanceDue > 0 && amountPaid > 0`, and `CANCELLED` strictly on unpaid invoices (`amountPaid == 0`). |
| SEC-19-05 | P0 Critical | `journal_entries` validated only declared `totalDebit == totalCredit`, not individual journal lines. | Added `validJournalLine(line)` and `validJournalEntryPayload(data)` validating every line's Chart of Accounts code, single-sided positive Dr/Cr, and exact line-by-line sum parity against `totalDebit`/`totalCredit`. |
| SEC-19-06 | P1 High | `principal_claims` allowed jumping from `SUBMITTED` directly to `SETTLED`. | Enforced finite-state machine `validClaimStateTransition()` (`SUBMITTED -> VERIFIED|REJECTED`, `VERIFIED -> APPROVED|REJECTED`, `APPROVED -> SETTLED|REJECTED`) in both `firestore.rules` and `PrincipalBiPanel.tsx`. |
| SEC-19-07 | P1 High | `bank_reconciliations` lacked type checks and immutable voucher fields on update. | Enforced field type validation (`cleared is bool`, strings) and immutable `id`/`voucherNumber`/`date` via `affectedKeys()`. |
| SEC-19-08 | P1 High | `useTenantData` skipped live retailer `sales_orders`/`invoices` subscriptions and lacked `where()` filters. | Added `subscribeFirestoreCollectionWhere` aligned 1:1 with hardened `firestore.rules` across all 8 roles. |

## 2. Role-Permission Matrix (v19.0)
| Role | Home Screen | Authorized Modules | Database-Enforced Restrictions |
| :--- | :--- | :--- | :--- |
| **Distributor Owner** | Executive Dashboard + Guided Go-Live | All Tenant Operations, Masters, Team & Invites, Company Settings, Backup/Restore, Audit Trail | Cannot access Parent Company Vendor Console; cannot modify plan/quotas/features; invite updates restricted to revocation only |
| **Sales Manager** | Executive Dashboard | Orders, GST Billing, Collections, Party Ledger, Stock, Schemes, SFA, Delivery, BI, Masters | Cannot cancel invoices, cannot view Accounting/Double-Entry/Supplier Payments/Audit, cannot manage Team |
| **Accountant** | Executive Dashboard | Orders, GST Billing (incl. Unpaid Cancellation), Procurement, Payables & GSTR-3B, Collections, Party Ledger, Cashbook & P&L, Double-Entry Books, Stock Audit Approval, ERP Exports, Settings, Audit Trail | Cannot manage Users/Invites or Subscriptions |
| **Warehouse Manager** | Operational Warehouse Dashboard | Procurement & GRN, FEFO Stock, Stock Audit (Submit Requests), Transfers, Delivery Dispatch, Masters | Cannot create/modify GST Invoices, Payments, Credit Notes, Expenses, Journals, or Bank Recon |
| **Sales Representative** | Field Sales Dashboard | SFA Beats & Offline Queue, B2B Orders, Collections (Pending Only), Party Ledger, Stock (read), Territory Retailers | Cannot read Principals/Purchase Bills/Supplier Payments/Credit Notes; payments forced to `PENDING_RECONCILIATION` |
| **Delivery Executive** | Delivery & POD | Assigned Deliveries & Signature POD, Collections (Pending Only), Stock (read), Help | Can update ONLY POD fields on assigned deliveries; payments forced to `PENDING_RECONCILIATION`; no company invoices/ageing |
| **Retailer (B2B)** | B2B Orders | Own B2B Orders, Own Unpaid Invoices (UPI Initiate), Own Account Statement (`Party Ledger`), Stock (read), Help | Locked strictly to linked `retailerId` at Firestore rules & UI layers; zero visibility into competing retailers |
| **Principal Admin** | Principal Portal | Authorized Distributor Network, Claims (`Verify -> Approve -> Settle/Reject`), BI Analytics, Stock (read), Help | Cannot edit distributor books or self-authorize non-approved distributors |
| **Vendor Staff (5 Roles)** | Parent Company Vendor Console (`?portal=vendor`) | Scoped by `vendorRole` (`vendor_super_admin`, `vendor_commercial`, `vendor_sales`, `vendor_finance`, `vendor_support`) | Strictly invisible on public URL; zero client writes to `/saas_admins` |

## 3. Collection-Level Security Matrix (v19.0)
- `/user_directory/{uid}`: Self/Super-Admin read; immutable `tenantId`/`role` after create; no delete.
- `/tenant_invites/{code}`: Signed-in `get`; Owner/Super-Admin `list`; Owner creates active unused invite; Owner update restricted to `active: false` revocation ONLY; Staff single-use atomic redemption.
- `/license_keys/{code}`: Signed-in `get`; Vendor Commercial/Super-Admin mint/revoke; Distributor Owner single-use atomic redemption.
- `/vendor_leads`, `/vendor_tickets`, `/vendor_team`, `/subscription_invoices`, `/saas_config`: Role-scoped via `hasVendorRole(...)`; customers may create `OPEN` `vendor_tickets` & read strictly their own tenant's tickets.
- `/tenants/{tenantId}` & subcollections: Active non-expired subscription (`isTenantSubscriptionActive`) mandatory for all business writes; `audit_logs` mandatory `serverTimestamp == request.time`; `journal_entries` line-by-line Dr=Cr validation; `invoices` strict settlement math & unpaid-only cancellation; `principal_claims` strict state machine.
- Default fallback: `match /{document=**} { allow read, write: if false; }`.
