# DistributionFlow-ERP v21.1 — Security Hardening & Data Integrity Summary

## Security Vulnerabilities Closed in Phase 21 Security Build
1. **Trial & License Expiry Forgery Blocked (`firestore.rules`):** Bounded `accessExpiresAtMs` on new `TRIAL` creation and on `license_keys` redemption strictly to the key's `durationDays + 2` days, and enforced `saas_config/global.allowPublicSignups` at the database layer.
2. **Monotonic Sequential Invoice Counter (`firestore.rules`):** Locked `settings/counters.lastInvoiceSeq` to exact `+1` increments (prevents counter rollback or sequence skipping by staff).
3. **Purchase Order Double-GRN Reversal Lock (`firestore.rules`):** Once `status == 'RECEIVED'`, a Purchase Order cannot be reverted back to `ORDERED`.
4. **Atomic Single-Use Invite & License Key Redemption (`storageService.ts`, `firestore.rules`):** Added `expiresAtMs` validation on invite redemption updates and upgraded both `joinTenantWithInviteCode` and `redeemLicenseKeyInFirestore` to Firestore `runTransaction`.
5. **POD Signature URI & Size Validation (`firestore.rules`, `sfaDeliveryEngine.ts`, `SfaDeliveryPanel.tsx`):** Strictly allows only base64 PNG/JPEG data URIs `<= 250KB` (blocks remote tracking URLs, SVG/JS payloads, and oversized blobs).
6. **CSV Formula Injection Neutralization (`principalBiEngine.ts`):** Prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` string cells with `'` across all CSV exports while preserving numeric values and standalone dashes.
7. **HTTP Security Headers & Tabnabbing Defense (`public/_headers`, all 11 external links):** Added Cloudflare Pages free-tier security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`) and upgraded every `target="_blank"` link to `rel="noopener noreferrer"`.
8. **Sales Rep Create Bounds & Visit Ownership (`firestore.rules`):** Requires `outstandingBalance == 0` on `sales_rep` retailer creation and restricts `sales_rep` visit edits to `salespersonUid == request.auth.uid`.
