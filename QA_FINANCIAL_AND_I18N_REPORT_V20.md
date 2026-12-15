# DistributionFlow-ERP v20.0 — Automated QA, Financial Integrity & 4-Language Report

- **28 Unit/UI/Financial/E2E/i18n/A11y Suites (`npm test` -> `vitest.config.ts`)** + **1 Real Firebase Firestore Emulator Rules Suite (`npm run test:rules` -> `vitest.emulator.config.ts`, 15 live allow/deny tests)**.
- **100% 4-Language Parity (`en`, `hi`, `kn`, `ta`):** Programmatically verified across all 70+ operational keys in `src/lib/i18n.ts` with automatic persistence.
- **Integer-Paise Money Math:** `src/lib/moneyMath.ts` eliminates IEEE-754 floating-point drift across GST calculations, payment allocations, and reversals.
