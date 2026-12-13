# DistributionFlow-ERP v14.0 — Security Audit, Role-Permission & Firestore Access Matrix

## 1. Phase 13 Defect & Risk Register (Resolved in Phase 14)
| ID | Severity | Confirmed Phase 13 Defect | Phase 14 Resolution |
| :--- | :--- | :--- | :--- |
| SEC-01 | P0 Critical | `AuthContext` auto-provisioned `distributor_owner` tenants during ordinary login (`onAuthStateChanged`). | Removed auto-provisioning on login; unlinked or suspended (`active === false`) accounts are immediately signed out with clear error messaging. |
| SEC-02 | P0 Critical | `/tenants/{tenantId}` update rule allowed Distributor Owner to alter `customMaxUsers`, `customMaxWarehouses`, `customMaxMonthlyInvoices`, and `featureOverrides`. | Locked tenant updates to `onlySafeTenantProfileFieldsChanged()` allowlist + verified single-use License Key redemption. |
| SEC-03 | P0 Critical | Suspended or expired tenants could still write business collections via owner role. | Added `isTenantSubscriptionActive(tenantId)` enforcing `status in ['TRIAL', 'ACTIVE']` and `request.time.toMillis() <= accessExpiresAtMs` on all business writes. |
| SEC-04 | P0 Critical | `/principals/{principalId}/authorized_distributors/{tenantId}` allowed Distributor Owners to self-approve authorization. | Separated `/authorization_requests/{tenantId}` (`PENDING` submit by Distributor Owner) from `/authorized_distributors/{tenantId}` (write strictly Principal Admin / Super-Admin only). |
| SEC-05 | P0 Critical | `audit_logs` allowed client-forged `actorUid`, `actorRole`, and timestamps. | Enforced `actorUid == request.auth.uid`, `actorRole == userRole(tenantId)`, and `serverTimestamp == request.time` (`serverTimestamp()`). |
| SEC-06 | P1 High | Posted invoices allowed arbitrary updates; delivery execs could overwrite financial fields on deliveries. | Locked posted invoice tax/line fields via `affectedKeys()`; restricted Delivery Exec updates strictly to POD fields on assigned deliveries. |
| SEC-07 | P1 High | `tenant_invites` and `license_keys` lacked `!('usedByUid' in ...)` / `expiresAtMs` replay guards. | Added single-use anti-replay checks, `expiresAtMs`, and atomic `writeBatch` redemption. |
| SYNC-01 | P1 High | Unconditional `audit_logs`/`expenses` subscriptions threw `PERMISSION_DENIED` for field/warehouse roles; multi-doc saves were non-atomic. | Role-gated Firestore listeners, added `commitAtomicTenantBatch`, idempotent `enqueuePendingSyncItems`, and automatic online retry. |

## 2. Role-Permission Matrix
| Role | Landing Screen | Authorised Modules | Restricted Operations |
| :--- | :--- | :--- | :--- |
| **Distributor Owner** | Dashboard | All tenant Operations, Masters, Team & Invites, Company Settings, Backup/Restore, Audit Trail | Cannot access Owner Console (unless in `/saas_admins`), cannot self-approve Principal Claims/Authorizations, cannot alter subscription entitlements |
| **Sales Manager** | Dashboard | Orders, GST Billing, Collections, Party Ledger, Stock, Schemes, SFA, Delivery, BI, Masters | Cannot cancel posted invoices, cannot manage Team/Users, cannot view Accounting/Expenses/Audit |
| **Accountant** | Dashboard | Orders, GST Billing (incl. Cancellation), Procurement, Payables & GSTR-3B, Collections, Party Ledger, Cashbook & P&L, Double-Entry Books, Stock Audit Approval, ERP Exports, Company Settings, Audit Trail | Cannot manage Users/Invites or Subscription/Owner Console |
| **Warehouse Manager** | FEFO Stock | Dashboard, Procurement/GRN, FEFO Stock, Stock Audit (Submit Requests), Transfers, Delivery Dispatch, Masters | Cannot create/modify GST Invoices, Payments, Expenses, Journals, or Bank Recon |
| **Sales Rep** | Field Sales (SFA) | Dashboard, SFA, B2B Orders, Collections, Party Ledger, Stock (read), Masters (contact info only) | Cannot modify Retailer `creditLimit`/`outstandingBalance`, cannot invoice or view Accounting/Audit |
| **Delivery Exec** | Delivery & POD | Delivery & POD (assigned routes only), Collections, Stock (read), Help | Cannot modify invoice totals, cannot view Accounting, Payables, Team, or Masters |
| **Principal Admin** | Principal Portal | Principal Portal (Authorizations & Claims Approval), BI Analytics, Stock (read), Help | Strictly isolated to authorized distributors; cannot bill or modify distributor accounting |
| **SaaS Super-Admin** | Owner Console | Software Owner Console (`/tenants`, `/license_keys`, `/subscription_invoices`, `/saas_config`) | Managed exclusively via Firebase Console `/saas_admins/{uid}` |

## 3. Spark Free-Tier Limitations & Zero-Cost Alternatives
- **Server-Side Cloud Function Triggers (e.g., `onDocumentWritten`):** Firebase Cloud Functions require the paid Blaze plan (credit card). **Free-Tier Alternative Implemented:** Strict Firestore Security Rules (`request.time`, `affectedKeys()`, `isTenantSubscriptionActive()`), atomic client `writeBatch` transactions, and `serverTimestamp()` validation on audit logs.
- **Automated Live IRP / SAP / Bank Feed APIs:** Require paid GSP/SAP/Aggregator subscriptions. **Free-Tier Alternative Implemented:** Validated offline JSON/XML/CSV exports (TallyPrime XML, GSTR-1, NIC E-Invoice v1.1, NIC E-Way Bill v1.03, SAP staging JSON) and manual Bank Statement Reconciliation.
