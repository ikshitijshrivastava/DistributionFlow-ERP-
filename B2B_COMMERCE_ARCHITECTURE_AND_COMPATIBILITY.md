# DistributionFlow-ERP + RetailFlow Unified B2B Commerce Ecosystem
## Phase A: Codebase Inspection, Compatibility Assessment, Shared Data Model & Migration Plan (v74.0)

**Date:** 23 December 2026 (IST)  
**Pre-B2B Restore Backup:** `COMPLETE-BACKUP-PRE-B2B-COMMERCE-v73.0.1.zip` (460 files, 100% verified v73.0.1 baseline)  
**Infrastructure Constraint:** 100% Free Tier — GitHub Free (Actions CI/CD), Firebase Spark Free Tier (Auth + Firestore), Cloudflare Pages Free Tier (`distributionflow-erp.pages.dev` & `retailflow-erp.pages.dev`), zero credit-card registration, zero paid APIs.

---

## 1. Existing Applications Inspection Summary

Both **DistributionFlow-ERP** and **RetailFlow** already reside inside one unified TypeScript + React 18 + Vite 8 repository and build cleanly into two isolated Cloudflare Pages PWAs (`VITE_PRODUCT_MODE=suite` / `distributionflow` and `VITE_PRODUCT_MODE=retailflow`) sharing Firebase Auth, Firestore, and core Indian GST/accounting libraries.

| Layer | DistributionFlow-ERP (Existing) | RetailFlow POS (Existing) | Reuse Decision for Shared B2B Commerce |
| :--- | :--- | :--- | :--- |
| **Auth & Tenancy** | `AuthContext.tsx`, `/tenants/{tenantId}/users/{uid}`, `/user_directory/{uid}`, `rbac.ts` | Same Firebase Auth + tenant membership model + per-till PIN lock (`retailPinAuth.ts`) | **REUSE 100%** — No parallel auth or duplicate user directory. |
| **Products & Stock** | `ProductSKU`, `InventoryBatch`, `StockMovement`, `fefoEngine.ts`, `StockAuditPanel.tsx` | Same `ProductSKU`, `InventoryBatch`, `StockMovement`, `retailStockControlEngine.ts` | **REUSE 100%** — B2B catalogues reference `ProductSKU` and allocate existing `InventoryBatch` stock. |
| **Pricing & Schemes** | `TradeScheme`, `partyPricingEngine.ts`, `SchemesAndTransferPanel.tsx` | `RetailOffer`, `retailOffersEngine.ts` | **EXTEND** — Shared B2B Price Lists & Scheme Profitability layer wraps existing `TradeScheme` / GST rules with immutable price-lock snapshots. |
| **Orders & Fulfilment** | `SalesOrder`, `SalesOrderPortalPanel.tsx`, `orderToCashEngine.ts`, `SfaDeliveryPanel.tsx` | `RetailDistributorLinkPanel.tsx`, `retailDistributorLinkEngine.ts`, `RetailPurchasesPanel.tsx` | **EXTEND** — Shared B2B Order State Machine links Distributor `SalesOrder` & Retailer `RetailPurchaseBill` via one common `transactionRef`. |
| **GST & Accounting** | `gstEngine.ts`, `accountingEngine.ts`, `payablesAndGstr3bEngine.ts`, `JournalEntry` | Same `JournalEntry`, `gstEngine.ts`, `retailPurchasesEngine.ts`, `retailPaymentsEngine.ts` | **REUSE 100%** — Confirmed B2B delivery/invoicing posts balanced `JournalEntry` + `StockMovement` into each tenant's own existing ledger. |
| **Offline & Budgets** | Lazy chunks (`vendor-console`, `firebase-firestore`), `boot-core <= 250 KB gz` | Strict cashier offline bundle (`<= 200 KB gz`, 0 static `firebase/firestore` imports) | **PRESERVE STRICTLY** — All B2B UI components (`src/components/b2b/*`) and Firestore adapters (`storageB2bCommerceService.ts`) are lazy-loaded and excluded from RetailFlow's offline cashier precache. |

---

## 2. Shared B2B Commerce Data Model (`src/types/b2bCommerceDomain.ts`)

Instead of building a disconnected marketplace or parallel ERP database, the Shared Commerce Layer introduces **tenant-isolated, cross-party collections** carrying a common `transactionRef`, `idempotencyKey`, and strict `dataMode: 'LIVE' | 'DEMO_SANDBOX'`:

1. **`b2b_invitations/{inviteCode}` (Phase B — Implemented in v74.0):**
   * Two-way invites (`DISTRIBUTOR_TO_RETAILER` or `RETAILER_TO_DISTRIBUTOR`) with cryptographically random invite code (`B2B-XXXX-XXXXXX`), secure token, 7-day expiry (configurable), QR & WhatsApp share URL, and strict two-party approval states (`PENDING_INVITEE` → `AWAITING_INITIATOR_APPROVAL` → `APPROVED` / `REJECTED` / `EXPIRED` / `CANCELLED`).
2. **`b2b_connections/{connectionId}` (Phase B — Implemented in v74.0):**
   * Deterministic composite ID `${distributorTenantId}__${retailerTenantId}` preventing duplicate relationships.
   * Stores commercial terms (price list ID, credit limit INR, payment terms days, allowed payment modes, delivery territory, min order value INR), relationship status (`ACTIVE` / `SUSPENDED` / `TERMINATED`), and append-only `history[]`.
   * Firestore rules restrict reads strictly to `isTenantMember(distributorTenantId)` or `isTenantMember(retailerTenantId)` (zero third-party visibility into confidential pricing or credit terms).
3. **`b2b_catalog_items/{itemId}`, `b2b_price_lists/{priceListId}`, `b2b_schemes/{schemeId}` (Phase C):**
   * Published catalog items (photos, barcode, HSN, GST, MRP, selling price, MOQ, pack size, order multiple, stock status, launch/discontinued flags), general + retailer-specific price lists with version history, and BOGO / free-qty / volume-slab schemes.
4. **`b2b_orders/{orderId}` (Phases D, E & F):**
   * Shared state machine: `DRAFT → SUBMITTED → ACCEPTED → ALLOCATED → DISPATCHED → DELIVERED → INVOICED → PARTIALLY_PAID / PAID → CLOSED` (plus controlled `REJECTED` and `CANCELLED`).
   * Embeds immutable **Price Protection** line snapshots (agreed unit rate, scheme version, GST rate) at acceptance so subsequent price-list edits never silently alter accepted orders.
   * Carries common `transactionRef` linking Distributor Sales Order + Sales Invoice (`GSTInvoice`) + Dispatch/POD with Retailer Purchase Order + Goods Receipt (GRN) + Purchase Invoice (`RetailPurchaseBill`).
5. **`b2b_claims/{claimId}` (Phase F):**
   * Digital claims (`DAMAGED`, `EXPIRED`, `SHORT_DELIVERY`, `WRONG_ITEM`, `MISSING_SCHEME`, `INVOICE_DISCREPANCY`) with photos, quantities, and controlled approval generating credit notes / replacements.
6. **`b2b_reconciliation_records/{transactionRef}` (Phase E & F):**
   * Common reconciliation view matching PO, SO, Dispatch, GRN, Sales Invoice, Purchase Invoice, Payments, Credit Notes, and Outstanding Balances for both parties with automatic mismatch detection.
7. **`b2b_audit_logs/{auditId}` (Phase B — Implemented in v74.0):**
   * Append-only (`allow update, delete: if false`) cross-party audit trail recording invitations, approvals, pricing/credit changes, suspensions, order transitions, and claim resolutions.

---

## 3. Backward Compatibility & Zero-Breakage Migration Plan

* **Zero Destructive Schema Changes:** All existing `/tenants/{tenantId}/*` collections, legacy `RetailDistributorLinkRecord` records, `SalesOrder` documents, `GSTInvoice` ledgers, `RetailBill` chains, and `RetailPurchaseBill` stores remain 100% untouched and operational.
* **Additive Shared Layer:** Existing distributors and retailers continue using their current workflows with zero forced migration. When they create or accept a B2B Invitation in **Phase B**, the new `B2bConnection` activates alongside their existing masters.
* **Demo vs Live Guarantee:** Every B2B entity carries `dataMode: 'LIVE' | 'DEMO_SANDBOX'`. Client storage keeps `DEMO_SANDBOX` strictly in `localStorage` (`distflow_b2b_demo_sandbox_v74`), and `firestore.rules` strictly rejects any B2B write where `dataMode != 'LIVE'`.
* **Firebase Spark Free-Tier Budget Discipline:**
  * 1 invitation = 1 write; 2-party approval = 1 batched commit (3 writes: invitation + connection + audit).
  * 1 full B2B order lifecycle uses ~6–8 document writes total across both tenants, keeping 3 distributors + 5 retailers well under 5% of Spark's 20,000 daily writes / 50,000 daily reads free limit.

---

## 4. Phased Delivery Roadmap (Controlled Stages)

* **Phase A (Complete in v74.0):** Full inspection, pre-B2B backup (`COMPLETE-BACKUP-PRE-B2B-COMMERCE-v73.0.1.zip`), architecture assessment, shared data model & migration plan.
* **Phase B (Complete in v74.0):** Shared B2B Commerce Layer types, two-way invitations (QR, WhatsApp, code, expiry, token), two-party approvals, multi-distributor / multi-retailer connections, commercial terms, suspend/terminate governance, dual-app UI (`B2bConnectionsHub`), strict `firestore.rules`, Emulator tests #124–#127, and Vitest suite #78.
* **Phase C (Next):** Distributor Trade Portal Catalogue (CSV/Excel upload, photos, MOQ/pack sizes, new launches), General & Retailer-Specific Price Lists (with version history), BOGO/Free-Qty/Slab Schemes, and RetailFlow "Buy from Distributor" discovery & price comparison.
* **Phase D (Next):** End-to-end B2B Ordering, One-Tap Repeat Order, Distributor Incoming Orders Dashboard (Approve/Reject/Modify), Multi-Warehouse Allocation, Partial Fulfilment/Backorders, Dispatch & Proof of Delivery.
* **Phase E (Next):** Automatic Linked GST Sales & Purchase Invoicing, Verified GRN Inventory Updates, Double-Entry Accounting Postings, Credit/Partial Payments & Automatic Ledger Sync.
* **Phase F (Next):** Price Protection Enforcement, Scheme Profitability Calculator (`Buy 10 Get 1 Free` effective cost & margin), Smart Order Consolidation, Digital Claims & Disputes, Shared Reconciliation View, and Explainable Business Intelligence Alerts.
* **Phase G & H (Next):** Isolated 3-Distributor × 5-Retailer × 100+ Product Demo Network (CSV/JSON download, import, guided demo, reset) + 30+ Automated End-to-End Scenarios, Full Emulator Security Matrix & Commercial Acceptance Report.
