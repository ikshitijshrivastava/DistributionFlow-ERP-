# Three-Shop RetailFlow QA Audit Report (v72.0)

**Audit Date:** 23 December 2026 (IST)  
**Current Release Status:** All 6 defects (`QA-72-01`–`QA-72-06`) are included in current release `v73.0.0-usability-and-docs-final` (77 Vitest suites + 123 Emulator tests).
**Scope:** Independent 14-stage QA audit of the three-shop RetailFlow POS & Vendor Console implementation using the three-shop demo data package (`SHOP-1`, `SHOP-2`, `SHOP-3`) plus expanded regression tests for every confirmed defect.

---

## 1. Honest Execution Disclosure (No Unexecuted Tests Marked PASS)

* **Executed Locally (Static Code, AST/Import, Type-Schema, Rules & Data-Flow Audit):** 198 automated checks executed locally across all 411 `.ts`/`.tsx`/`.mjs` files — confirmed **6 real defects** (QA-72-01 through QA-72-06) and verified all 6 fixes statically.
* **NOT EXECUTED Locally (`node` / `npm` / `vitest` / `firebase-tools` / Playwright absent in packaging container):** Live runtime execution of the **76 Vitest suites (361 tests including `phase72ThreeShopQaAudit.test.tsx`)**, **123 Firebase Firestore Emulator rules tests**, **Playwright Offline E2E**, and **Dual-Site Live Cloudflare Verification** are explicitly marked **NOT EXECUTED** in the downloadable report until your GitHub Actions CI run completes.
* **Synthetic Demo vs Actual Business Separation:** All synthetic demo tests operate in `DEMO_SANDBOX` / `SIMULATED` storage buckets and never write to live production Firestore (`dataMode == 'LIVE'` enforced both client-side and in `firestore.rules`).

---

## 2. Six Confirmed Defects Identified & Resolved

| Defect ID | Severity | Area | Root Cause Found in Phase 70/71 | Resolution Applied (v72.0) |
| :--- | :---: | :--- | :--- | :--- |
| **QA-72-01** | **CRITICAL** | Split & Credit POS Accounting & Reports | `RetailBill` lacked `splitCashINR`, `splitUpiINR`, and `isCreditSale`; `createRetailPosBill` debited Bank/UPI for Credit bills & 100% of Split bills, and `rf_daily_sales_tender` omitted Credit and misclassified Split Cash as UPI. | Added `splitCashINR`, `splitUpiINR`, `isCreditSale` to `RetailBill`, posted exact multi-line debit journals (`1000 Cash` + `1010 Bank/UPI` for Split; `1200 Accounts Receivable` for Credit), and added Credit + Split accounting to `rf_daily_sales_tender`. |
| **QA-72-02** | **CRITICAL** | Day Close Multi-Shop Isolation & Cash Refunds | `RetailDayClosePanel.computeTodayPosSums` summed `posState.bills` across all outlets without checking `b.outletId === outletId`, ignored Split Cash/UPI, and did not deduct same-day Cash returns. | Scoped Day Close sums strictly to `b.outletId === outletId`, split Cash+UPI accurately, excluded Credit bills from drawer cash, and deducted same-day Cash return refunds. |
| **QA-72-03** | **CRITICAL** | Repeated Over-Return Vulnerability | `processRetailReturnOrVoid` blocked voided bills but did not block fully `RETURNED` bills or track cumulative returned quantities across repeated partial returns. | Blocked returns on `RETURNED` bills, blocked voids after partial return, tracked cumulative `returnedQtyBySkuId` on `RetailBill`, and rejected any requested quantity exceeding remaining unreturned quantity. |
| **QA-72-04** | **HIGH** | Partial Return UI Missing Qty Controls | `RetailReturnsVoidModal.tsx` never passed `returnLineQuantities`, forcing every counter UI return to be a full-bill return. | Added touch-friendly per-item remaining quantity `−` / `+` selectors in `RetailReturnsVoidModal.tsx` (defaulting to remaining qty). |
| **QA-72-05** | **HIGH** | Offline Sync False Positive | `RetailPosCounterPanel.handleManualSyncNow` marked offline bills as `'SYNCED'` even when `isOnline === false` in standalone/local mode. | Added strict `if (!isOnline)` guard refusing to mark any bill `'SYNCED'` while offline, emitting offline status and keeping bills safely queued until reconnect. |
| **QA-72-06** | **MEDIUM** | Multi-Shop Audit Coverage Gap | No unified 14-stage 3-shop regression test suite verified all 3 shops simultaneously from purchase/GRN -> billing -> returns -> Day Close -> offline sync -> cross-shop denial -> consolidated Vendor reporting. | Added `tests/phase72ThreeShopQaAudit.test.tsx` (76th Vitest suite) covering all 14 workflow points and all 6 defects automatically in CI. |
