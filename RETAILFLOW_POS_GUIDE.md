# RetailFlow Zero-Training POS & 3-Shop Demo Pack Guide (English & हिंग्लिश)

## 1. Simple 5-Step Everyday Billing (5 आसान स्टेप में बिलिंग)

1. **Open Counter (`काउंटर खोलें`):** Opens directly on the clean Counter POS screen with your 30 fastest-selling picture tiles.
2. **Scan or Select Product (`स्कैन करें या आइटम चुनें`):** Scan an EAN-13 barcode, type in English or Hindi (like `sugar` / `चीनी` / `soap` / `साबुन`), or tap a picture tile. Loose items automatically open the Weight (grams) or ₹ Amount calculator.
3. **Quantity (`मात्रा चुनें`):** Tap `+` / `−` to adjust quantity (with automatic MRP guard and quantity-slab offers).
4. **Payment (`पेमेंट चुनें`):** Tap **Cash (`कैश`)**, **UPI**, **Split (`स्प्लिट` — Cash + UPI)**, **Credit (`उधार`)**, or **Card (`कार्ड`)**.
5. **Receipt (`रसीद`):** Tap **Complete Bill & Print Receipt** to save offline-first, print a 58mm/80mm slip, or share on WhatsApp.

---

## 2. Three-Shop Demo Data Package (3-दुकान डेमो डेटा पैक)

Open **RetailFlow → 3-Shop Demo Pack (`3-दुकान डेमो पैक`)**:

* **1-Tap `DEMO DATA IMPORT` (`डेमो डेटा इम्पोर्ट करें`):** Loads 18 realistic Indian retail products (barcodes, MRP, selling price, GST 0%/5%/12%/18%, UOM), 54 opening stock batches across 3 independent shops, 6 suppliers, 9 Khata customers, 6 GRN purchases, 12 sales bills (Cash, UPI, Split, Credit, Loose Weight, ₹ Amount, Discounts), and 3 returns/refunds into an isolated Demo Sandbox.
* **1-Tap `DEMO RESET` (`डेमो रीसेट करें`):** Clears the Demo Sandbox cleanly without ever touching actual shop business data.
* **Download CSV & JSON:** Export `Complete JSON`, `Products CSV`, `Opening Stock CSV`, `Parties CSV`, or `Transactions CSV` for spreadsheet verification or offline training.
* **Live Changing Transactions & 100% Reconciliation:** Generate realistic changing bills, returns, and purchases across Shop 1, Shop 2, and Shop 3 and verify live that Sales, Stock, GST, Payments, and Returns balance 100%.

---

## 3. All 24 Automated End-to-End Scenarios Verified in CI

Executed automatically on every GitHub upload in `tests/phase69RetailPosE2eSuite.test.tsx`:
Barcode scan, Hindi/English search, MRP guard, loose-weight (grams→kg), ₹ amount-based loose billing, Cash, UPI QR, Split Cash+UPI, Credit/Khata limits & payment allocation, quantity-slab & bill-value offers, Hold & Resume bills, Manager-PIN Returns & Voids with hash-chain immutability, Purchases/GRN + Input GST, Stock Mini-Count, Day Close Cash/UPI lock, Offline Billing & Sync, Multi-Till unique series, 58mm/80mm & WhatsApp Receipts, 3-Shop Demo Pack CSV/JSON Import & Reset, Demo-vs-Live isolation, and full 3-shop financial & stock reconciliation.
