# 3-Shop Pilot Playbook (English & हिंग्लिश)

This guide covers the 7-day pilot across **three real shops** running RetailFlow (`retailflow-erp.pages.dev`) and DistributionFlow (`distributionflow-erp.pages.dev`) on the free Firebase Spark + Cloudflare Pages stack.

---

## 1. Day-by-Day Checklist — For the Shopkeeper (दुकानदार के लिए)

| Day | Plain English Steps | सरल हिंग्लिश (Devanagari Hinglish) |
| --- | --- | --- |
| **Day 0 (Prep)** | Install RetailFlow on the shop tablet, finish 10-Min Shop Setup, add photos to 30 top items, test printer/WhatsApp slip, and tap **Prepare for offline** until green. | टैबलेट पर RetailFlow इंस्टॉल करें, 10-मिनट सेटअप पूरा करें, 30 मुख्य आइटम की फोटो जोड़ें, प्रिंटर/WhatsApp रसीद जाँचें और हरा बैज आने तक **ऑफ़लाइन तैयार करें** दबाएँ। |
| **Day 1 (Live Billing)** | Make 15+ real Cash/UPI bills from the 30 picture tiles or barcode scan. Tap **Feedback** at closing time and download the daily verified backup. | 30 फोटो टाइल्स या barcode स्कैन से 15+ असली Cash/UPI बिल बनाएँ। शाम को **फ़ीडबैक** भेजें और दैनिक सत्यापित बैकअप डाउनलोड करें। |
| **Day 2 (Loose & More)** | Bill 3 loose items by weight or ₹ amount. Practice **Hold** and one **Return** (Manager PIN) inside **More**. Check **Owner Today Home** in the evening. | वजन या ₹ से 3 खुले आइटम का bill बनाएँ। **More** मेनू से **Hold** और **वापसी (Return)** आज़माएँ। शाम को मालिक का **Today होम** देखें। |
| **Day 3 (Offline Drill)** | Turn off Wi-Fi/4G for 30 minutes, reload the app, save 5 bills, then reconnect and confirm the header status dot turns green with 0 pending bills. | 30 मिनट इंटरनेट बंद कर रीलोड करें, 5 बिल बनाएँ, फिर नेटवर्क चालू कर जाँचें कि ऊपर का स्टेटस डॉट हरा होकर 0 बाकी बिल दिखाए। |
| **Day 4 (Purchases & Orders)** | Record 1 supplier purchase bill, run one 2-minute Stock Mini-Count, convert 1 customer WhatsApp order in **Order Desk**, and download daily backup. | 1 सप्लायर खरीद बिल दर्ज करें, 2-मिनट स्टॉक मिनी-काउंट करें, **Order Desk** से 1 WhatsApp ऑर्डर का bill बनाएँ और बैकअप डाउनलोड करें। |
| **Day 5 (Day Close)** | Count drawer notes, match Soundbox UPI, lock **Day Close**, send WhatsApp summary to the owner, and run one safe **Dry-Run** check on your backup file. | दराज के नोट गिनें, Soundbox UPI मिलाएँ, **Day Close** लॉक कर मालिक को WhatsApp भेजें और बैकअप फ़ाइल पर सुरक्षित **Dry-Run** जाँच करें। |
| **Days 6–7 (Full Run)** | Run two full days without paper backup and share your final 1–5 rating and top suggestion via **Feedback**. | दो पूरे दिन बिना कागज़ के RetailFlow पर दुकान चलाएँ और **फ़ीडबैक** बटन से अंतिम 1–5 रेटिंग व सुझाव भेजें। |

---

## 2. Day-by-Day Checklist — For Me / Vendor (मेरे लिए — Vendor चेकलिस्ट)

* **Day 0:** Enable RetailFlow for all 3 pilot shops in Vendor Console, set Fair-Use daily read/write limits, save vendor support WhatsApp phone, and verify each shop has a baseline JSON backup. *(तीनों दुकानों पर RetailFlow और Fair-Use सीमा सेट करें तथा पहला बैकअप सेव करवाएँ।)*
* **Day 1 (8 PM IST):** Check **Vendor Console → Support & Tools → 3-Shop Pilot Dashboard** for sessions/day, bills/till, app errors, sync failures, and top 5 confusing screens. Call any shop with 0 bills or > 0 sync errors within 15 minutes. *(शाम 8 बजे पायलट डैशबोर्ड पर सेशन, बिल, एरर और उलझन वाली स्क्रीन देखें।)*
* **Day 2:** Review anonymous `"What confused you?"` notes, verify Spark project-wide quota stays under 70%, and ship small wording/UX fixes if needed. *(गोपनीय फ़ीडबैक पढ़कर सुधार करें और Spark कोटा 70% से नीचे रखें।)*
* **Day 3:** Confirm zero duplicate bill numbers, zero sync failures, and fast Cash bill save (`< 250 ms`) during the 30-minute offline drill. *(ऑफ़लाइन अभ्यास के बाद 0 डुप्लीकेट बिल और 0 sync विफलता सुनिश्चित करें।)*
* **Day 4:** Inspect **Slowest Actions** (especially OCR/purchase scan & PDF reports) and verify daily backup reminders are ticked across all 3 shops. *(सबसे धीमे कामों और तीनों दुकानों के दैनिक बैकअप की जाँच करें।)*
* **Day 5:** Check Customer Health Scores and **Who to Call This Week**; confirm every shop is on the latest build version across both sites. *(तीनों दुकानों का हेल्थ स्कोर और नवीनतम ऐप वर्ज़न जाँचें।)*
* **Days 6–7 (Go / No-Go):** Target **avg rating ≥ 4.0**, **0 sync failures**, and **all top-5 confusing screens resolved** before scaling from 3 shops to 20 shops. *(औसत रेटिंग ≥ 4.0 और 0 sync विफलता के बाद ही आगे विस्तार करें।)*

---

## 3. Safe Rollback Plan (सुरक्षित रोलबैक योजना — Zero Data Loss)

1. **Back Up First (पहले बैकअप लें):** Ask the shopkeeper to tap **Safety & Backup → Download Verified Backup JSON** before making any change.
2. **Switch Back / Rollback Deployment (पिछला स्थिर वर्ज़न लाएँ):** In Vendor Console, move the affected shop to `STABLE`, or click **Rollback to previous deployment** in Cloudflare Pages (1 click, zero downtime).
3. **Refresh Only When Unsynced = 0 (अनसिंक्ड 0 होने पर रीलोड करें):** Once the status dot shows 0 pending offline bills, reload the tablet once online so the stable Service Worker activates cleanly.
4. **Restore Strictly via Dry-Run (सिर्फ़ Dry-Run के बाद रिस्टोर):** If local storage ever needs restoration, run **Dry-Run Check** on the verified JSON backup first, confirm checksum + counts, then restore and confirm on WhatsApp.

---

## 4. Daily Backup Reminder & Support Diagnostics (दैनिक बैकअप व डायग्नोस्टिक्स)

* **Daily Reminder:** Both Help Center and the Vendor Pilot Dashboard display a **Daily Pilot Backup Reminder** whenever no verified backup has been marked in the last 24 hours.
* **Send Diagnostics by WhatsApp:** Any shopkeeper can tap **Send diagnostics** (`डायग्नोस्टिक्स भेजें`) in the RetailFlow header or Help Center to send **App Version, Plan, Last Sync, Cache Status, Daily Quota, and the Last 50 sanitized errors** directly to Vendor Support on WhatsApp — with **zero personal, customer, or financial data**.
