import { AppLanguage } from '../types/domain';
import { AppTabId } from './helpIndex';

export type HowDoICategory =
  | 'Sell'
  | 'Buy'
  | 'Stock'
  | 'Money'
  | 'Field'
  | 'Reports'
  | 'Settings';

export interface HowDoIGuideItem {
  id: string;
  number: number;
  category: HowDoICategory;
  questionEn: string;
  questionHinglish: string;
  keywords: string[];
  stepsEn: string[];
  stepsHinglish: string[];
  targetTab: AppTabId;
  ctaEn: string;
  ctaHinglish: string;
}

export const HOW_DO_I_CATEGORIES: readonly HowDoICategory[] = [
  'Sell',
  'Buy',
  'Stock',
  'Money',
  'Field',
  'Reports',
  'Settings'
] as const;

export const HOW_DO_I_GUIDES: readonly HowDoIGuideItem[] = [
  {
    id: 'hdi-01-quick-bill',
    number: 1,
    category: 'Sell',
    questionEn: 'How do I make a quick GST bill on my phone?',
    questionHinglish: 'मैं फ़ोन पर तुरंत GST bill कैसे बनाऊँ?',
    keywords: ['bill', 'invoice', 'gst', 'quick sale', 'sell', 'phone'],
    stepsEn: [
      'Tap "Bill" on the bottom bar (or the floating "+ New Bill" button).',
      'Pick a customer (or tap Walk-In Cash) and tap items to add quantity.',
      'Check GST total and tap "Create Bill" to save and get the PDF.'
    ],
    stepsHinglish: [
      'नीचे के बार से "Bill" (या "+ New Bill") बटन दबाएँ।',
      'Customer चुनें (या Walk-In Cash) और आइटम पर tap करके मात्रा डालें।',
      'GST कुल देखें और "Create Bill" दबाकर bill सेव करें।'
    ],
    targetTab: 'billing',
    ctaEn: 'Open Sell & Bills',
    ctaHinglish: 'Sell और Bill खोलें'
  },
  {
    id: 'hdi-02-whatsapp-pdf',
    number: 2,
    category: 'Sell',
    questionEn: 'How do I share a bill PDF with UPI QR on WhatsApp?',
    questionHinglish: 'मैं UPI QR के साथ bill PDF को WhatsApp पर कैसे भेजूँ?',
    keywords: ['whatsapp', 'pdf', 'upi', 'qr', 'share', 'print'],
    stepsEn: [
      'Open "Sell & Bills" and scroll to Recent Invoices.',
      'Tap "Download PDF" or "Share on WhatsApp" next to any bill.',
      'Your buyer receives the A4 GST invoice PDF and a scan-to-pay UPI QR.'
    ],
    stepsHinglish: [
      '"Sell और GST Bill" खोलें और Recent Invoices में जाएँ।',
      'किसी भी bill के सामने "Download PDF" या "Share on WhatsApp" दबाएँ।',
      'Customer को A4 GST bill PDF और स्कैन करने वाला UPI QR मिल जाएगा।'
    ],
    targetTab: 'billing',
    ctaEn: 'Open Recent Bills',
    ctaHinglish: 'हाल के Bills देखें'
  },
  {
    id: 'hdi-03-edit-cancel-bill',
    number: 3,
    category: 'Sell',
    questionEn: 'How do I fix a mistake on a bill or issue a Credit Note?',
    questionHinglish: 'मैं bill की गलती कैसे सुधारूँ या Credit Note कैसे बनाऊँ?',
    keywords: ['edit', 'cancel', 'mistake', 'credit note', 'return', 'same day'],
    stepsEn: [
      'For an unpaid bill created today (India time), tap "Edit" or "Cancel" and enter a reason.',
      'For older or paid bills, tap "Credit Note" so GST compliance stays intact.',
      'Stock and customer balance update automatically with a full audit trail.'
    ],
    stepsHinglish: [
      'आज बने unpaid bill के लिए "Edit" या "Cancel" दबाकर कारण लिखें।',
      'पुराने या paid bill के लिए "Credit Note" बनाएँ ताकि GST नियम सही रहें।',
      'Stock और customer बकाया अपने आप सही हो जाएँगे।'
    ],
    targetTab: 'billing',
    ctaEn: 'Open Bills',
    ctaHinglish: 'Bills खोलें'
  },
  {
    id: 'hdi-04-record-payment',
    number: 4,
    category: 'Money',
    questionEn: 'How do I record a customer payment (Cash, UPI, or Cheque)?',
    questionHinglish: 'मैं customer से आया payment (Cash, UPI या Cheque) कैसे दर्ज करूँ?',
    keywords: ['payment', 'collect', 'cash', 'upi', 'cheque', 'pdc', 'receipt'],
    stepsEn: [
      'Tap "Collect" on the bottom bar.',
      'Choose the customer, enter the amount, and pick Cash, UPI, Bank, or Cheque.',
      'Tap "Save Receipt" — open bills settle automatically in oldest-first order.'
    ],
    stepsHinglish: [
      'नीचे के बार से "Collect" बटन दबाएँ।',
      'Customer चुनें, रकम डालें और Cash, UPI, Bank या Cheque चुनें।',
      '"Save Receipt" दबाएँ — पुराने bills अपने आप चुकता हो जाएँगे।'
    ],
    targetTab: 'collections',
    ctaEn: 'Open Collect Money',
    ctaHinglish: 'Payment वसूली खोलें'
  },
  {
    id: 'hdi-05-overdue-reminder',
    number: 5,
    category: 'Money',
    questionEn: 'How do I check who owes me money and send a WhatsApp reminder?',
    questionHinglish: 'मैं किसका उधार बकाया है यह कैसे देखूँ और WhatsApp रिमाइंडर कैसे भेजूँ?',
    keywords: ['overdue', 'udhar', 'reminder', 'whatsapp', 'ledger', 'outstanding'],
    stepsEn: [
      'Open "Reports & Charts" → select #19 "Overdue & Follow-Up" (or open Party Khata).',
      'Review customers sorted by overdue amount.',
      'Tap the 1-tap Call or WhatsApp button beside any customer.'
    ],
    stepsHinglish: [
      '"Reports और Charts" खोलें और #19 "Overdue & Follow-Up" (या Party खाता) चुनें।',
      'बकाया रकम के हिसाब से ग्राहकों की लिस्ट देखें।',
      'किसी भी customer के सामने Call या WhatsApp बटन दबाकर रिमाइंडर भेजें।'
    ],
    targetTab: 'ledger',
    ctaEn: 'Open Party Khata',
    ctaHinglish: 'Party खाता खोलें'
  },
  {
    id: 'hdi-06-scan-purchase-qr',
    number: 6,
    category: 'Buy',
    questionEn: 'How do I enter a supplier purchase bill by scanning e-Invoice QR?',
    questionHinglish: 'मैं e-Invoice QR स्कैन करके supplier का खरीद bill कैसे चढ़ाऊँ?',
    keywords: ['purchase', 'buy', 'grn', 'qr', 'einvoice', 'supplier', 'scan'],
    stepsEn: [
      'Open "Buy Bills & GRN" from the More menu.',
      'Tap "Scan e-Invoice QR" to fill supplier GSTIN, bill number, date, and amount.',
      'Verify item quantities and batch expiry dates, then tap "Save Purchase Bill".'
    ],
    stepsHinglish: [
      'More मेन्यू से "खरीद Bill (GRN)" खोलें।',
      '"Scan e-Invoice QR" दबाएँ — supplier GSTIN, bill नंबर और कुल अपने आप भर जाएगा।',
      'आइटम की मात्रा और expiry तारीख़ जाँचकर "Save Purchase Bill" दबाएँ।'
    ],
    targetTab: 'procurement',
    ctaEn: 'Open Buy Bills',
    ctaHinglish: 'खरीद Bill खोलें'
  },
  {
    id: 'hdi-07-check-expiry-fefo',
    number: 7,
    category: 'Stock',
    questionEn: 'How do I check near-expiry stock and FEFO batches?',
    questionHinglish: 'मैं जल्दी expire होने वाला stock और FEFO batches कैसे देखूँ?',
    keywords: ['expiry', 'fefo', 'batch', 'stock', 'near expiry', 'low stock'],
    stepsEn: [
      'Tap "Stock" on the bottom bar to view all items and batch expiry dates.',
      'Items expiring soon are highlighted automatically; billing picks the earliest batch first (FEFO).',
      'Open Reports #24 "Expiry & Near-Expiry" for a 1m / 3m / 6m rupee value split.'
    ],
    stepsHinglish: [
      'नीचे के बार से "Stock" दबाएँ और सभी आइटम व expiry तारीख़ देखें।',
      'जल्दी expire होने वाले batches अलग रंग में दिखते हैं और billing में पहले निकलते हैं (FEFO)।',
      '1 से 6 महीने के expiry मूल्य के लिए Report #24 खोलें।'
    ],
    targetTab: 'inventory',
    ctaEn: 'Open Stock & Batches',
    ctaHinglish: 'Stock खोलें'
  },
  {
    id: 'hdi-08-stock-count',
    number: 8,
    category: 'Stock',
    questionEn: 'How do I do a physical rack stock count and fix shortages?',
    questionHinglish: 'मैं गोदाम के rack की गिनती (Stock Count) करके कमी कैसे ठीक करूँ?',
    keywords: ['stock count', 'audit', 'rack', 'shortage', 'damage', 'variance'],
    stepsEn: [
      'Open "Stock Count" under the Stock group.',
      'Filter by Rack or Brand, enter the actual counted quantity, and pick a reason (e.g. Damage).',
      'Tap "Submit Adjustment" — Owner approves in 1 tap to update live stock.'
    ],
    stepsHinglish: [
      'Stock ग्रुप से "Stock गिनती" खोलें।',
      'Rack या Brand चुनें, असली गिनी हुई मात्रा डालें और कारण (जैसे Damage) चुनें।',
      '"Submit Adjustment" दबाएँ — Owner की मंजूरी मिलते ही stock सही हो जाएगा।'
    ],
    targetTab: 'stockAudit',
    ctaEn: 'Open Stock Count',
    ctaHinglish: 'Stock गिनती खोलें'
  },
  {
    id: 'hdi-09-day-close',
    number: 9,
    category: 'Money',
    questionEn: 'How do I close the cash counter at night (Day Close)?',
    questionHinglish: 'मैं रात को गल्ले का हिसाब (Day Close) कैसे बंद करूँ?',
    keywords: ['day close', 'cash', 'counter', 'reconcile', 'lock', 'night'],
    stepsEn: [
      'Open "Day Close" under the Money group.',
      'Count the physical cash in your drawer and type the exact amount.',
      'Review any cash difference and tap "Lock Day Close" to seal today\'s books.'
    ],
    stepsHinglish: [
      'Money ग्रुप से "Day Close (हिसाब)" खोलें।',
      'गल्ले का असली cash गिनकर उसकी सही रकम दर्ज करें।',
      'Cash का अंतर जाँचें और "Lock Day Close" दबाकर आज का हिसाब लॉक करें।'
    ],
    targetTab: 'dayClose',
    ctaEn: 'Open Day Close',
    ctaHinglish: 'Day Close खोलें'
  },
  {
    id: 'hdi-10-add-customer',
    number: 10,
    category: 'Settings',
    questionEn: 'How do I add a new customer and set their credit limit?',
    questionHinglish: 'मैं नया customer कैसे जोड़ूँ और उसकी credit limit कैसे सेट करूँ?',
    keywords: ['customer', 'retailer', 'shop', 'credit limit', 'add', 'gstin'],
    stepsEn: [
      'Open "Customers & Items" (Masters) and tap "+ Add Retailer".',
      'Enter shop name, phone, area, optional GSTIN, and Credit Limit.',
      'Tap "Save" — the customer is immediately ready for billing and beats.'
    ],
    stepsHinglish: [
      '"Customers और Items" खोलें और "+ Add Retailer" दबाएँ।',
      'दुकान का नाम, फ़ोन, इलाका, GSTIN (यदि हो) और Credit Limit भरें।',
      '"Save" दबाएँ — अब आप तुरंत इस customer का bill बना सकते हैं।'
    ],
    targetTab: 'masters',
    ctaEn: 'Open Customers & Items',
    ctaHinglish: 'Customers और Items खोलें'
  },
  {
    id: 'hdi-11-add-product-units',
    number: 11,
    category: 'Settings',
    questionEn: 'How do I add a product with HSN, GST rate, and Box-to-Piece units?',
    questionHinglish: 'मैं HSN, GST दर और Box-to-Piece यूनिट के साथ नया product कैसे जोड़ूँ?',
    keywords: ['product', 'sku', 'item', 'hsn', 'gst', 'box', 'case', 'unit'],
    stepsEn: [
      'Open "Customers & Items" → switch to Products → tap "+ Add Product".',
      'Enter item name, HSN code, GST %, MRP, purchase & selling price.',
      'Optional: set Purchase Unit (e.g. BOX) and pieces per box (e.g. 12) for automatic conversion.'
    ],
    stepsHinglish: [
      '"Customers और Items" → Products में जाएँ और "+ Add Product" दबाएँ।',
      'आइटम नाम, HSN कोड, GST %, MRP और खरीद/बिक्री दर भरें।',
      'ज़रूरत हो तो BOX और प्रति बॉक्स पीस (जैसे 12) सेट करें — stock अपने आप पीस में बदल जाएगा।'
    ],
    targetTab: 'masters',
    ctaEn: 'Open Products Master',
    ctaHinglish: 'Products लिस्ट खोलें'
  },
  {
    id: 'hdi-12-schemes',
    number: 12,
    category: 'Sell',
    questionEn: 'How do I create a free-item or slab discount scheme?',
    questionHinglish: 'मैं फ्री आइटम या स्लैब discount scheme कैसे बनाऊँ?',
    keywords: ['scheme', 'offer', 'free', 'discount', 'slab', 'promo'],
    stepsEn: [
      'Open "Offers & Schemes" under the Sell group.',
      'Choose a product, set Minimum Quantity, and pick Free Qty (e.g. Buy 10 Get 1) or Discount %.',
      'Save the scheme — billing applies it automatically whenever quantity qualifies.'
    ],
    stepsHinglish: [
      'Sell ग्रुप से "Offers और Schemes" खोलें।',
      'Product चुनें, कम से कम मात्रा डालें और Free Qty (जैसे 10 पर 1 फ्री) या Discount % चुनें।',
      'Scheme सेव करें — bill बनाते समय सही मात्रा पर यह अपने आप लग जाएगी।'
    ],
    targetTab: 'schemes',
    ctaEn: 'Open Offers & Schemes',
    ctaHinglish: 'Offers और Schemes खोलें'
  },
  {
    id: 'hdi-13-beats-visits',
    number: 13,
    category: 'Field',
    questionEn: 'How do I set up daily beats and track field staff visits?',
    questionHinglish: 'मैं रोज़ के beats कैसे बनाऊँ और field staff की visits कैसे देखूँ?',
    keywords: ['beat', 'route', 'fos', 'visit', 'field', 'sales rep'],
    stepsEn: [
      'Open "Field Visits & Beats" under the Field group.',
      'Create a weekday beat, assign a sales rep (FOS), and add shop stops in order.',
      'Reps check in on their phone even offline; orders and visit outcomes sync automatically.'
    ],
    stepsHinglish: [
      'Field ग्रुप से "Field Visits और Beats" खोलें।',
      'दिन के अनुसार Beat बनाएँ, FOS चुनें और दुकानों की लिस्ट जोड़ें।',
      'FOS फ़ोन पर offline भी visit दर्ज कर सकते हैं और नेट आते ही डेटा sync हो जाएगा।'
    ],
    targetTab: 'sfa',
    ctaEn: 'Open Field Visits & Beats',
    ctaHinglish: 'Field Visits खोलें'
  },
  {
    id: 'hdi-14-attendance-targets',
    number: 14,
    category: 'Field',
    questionEn: 'How do I track FOS attendance and working-day monthly targets?',
    questionHinglish: 'मैं FOS की attendance और working-day मासिक target कैसे देखूँ?',
    keywords: ['attendance', 'target', 'pace', 'holiday', 'incentive', 'fos'],
    stepsEn: [
      'Sales reps tap Day Start / Day End inside "Field Visits & Beats".',
      'Add your shop holidays in "Shop Settings" so Sundays and holidays are excluded from target pace.',
      'Open Report #3 "Target vs Achievement" to see exact working-day pace.'
    ],
    stepsHinglish: [
      'FOS "Field Visits और Beats" में जाकर Day Start / Day End दबाते हैं।',
      '"दुकान Settings" में छुट्टियों की तारीख़ जोड़ें ताकि रविवार और छुट्टियाँ pace से बाहर रहें।',
      'सही working-day रफ़्तार देखने के लिए Report #3 "Target vs Achievement" खोलें।'
    ],
    targetTab: 'sfa',
    ctaEn: 'Open Attendance & Targets',
    ctaHinglish: 'Attendance और Targets खोलें'
  },
  {
    id: 'hdi-15-delivery-pod',
    number: 15,
    category: 'Field',
    questionEn: 'How do I dispatch a delivery van and take a customer signature (POD)?',
    questionHinglish: 'मैं वैन डिलीवरी कैसे भेजूँ और customer का डिजिटल साइन (POD) कैसे लूँ?',
    keywords: ['delivery', 'van', 'pod', 'signature', 'dispatch', 'driver'],
    stepsEn: [
      'Open "Van Delivery" under the Field group and assign billed invoices to a driver.',
      'The driver sees only their assigned stops and collects cash/signature on their phone.',
      'Delivered status and cash collected update live for evening reconciliation.'
    ],
    stepsHinglish: [
      'Field ग्रुप से "Van डिलीवरी" खोलें और bills को ड्राइवर के नाम असाइन करें।',
      'ड्राइवर को फ़ोन पर सिर्फ़ अपनी दुकानें दिखती हैं जहाँ वे साइन (POD) और cash दर्ज करते हैं।',
      'डिलीवरी स्थिति और cash वसूली शाम के हिसाब के लिए तुरंत अपडेट हो जाती है।'
    ],
    targetTab: 'delivery',
    ctaEn: 'Open Van Delivery',
    ctaHinglish: 'Van डिलीवरी खोलें'
  },
  {
    id: 'hdi-16-principal-claims',
    number: 16,
    category: 'Reports',
    questionEn: 'How do I submit and track Principal company scheme or damage claims?',
    questionHinglish: 'मैं कंपनी (Principal) के scheme या damage claims कैसे दर्ज व ट्रैक करूँ?',
    keywords: ['claim', 'principal', 'company', 'scheme', 'damage', 'settled'],
    stepsEn: [
      'Open "Company Claims" under the Reports group.',
      'Tap "+ Raise Claim", choose Principal, type (Scheme / Damage / Expiry / Freight), and amount.',
      'Track ageing and settlement status in Report #14 "Pending Claim Settlement".'
    ],
    stepsHinglish: [
      'Reports ग्रुप से "Company Claims" खोलें।',
      '"+ Raise Claim" दबाकर कंपनी, प्रकार (Scheme / Damage / Expiry) और रकम डालें।',
      'बकाया व सेटलमेंट के लिए Report #14 "Pending Claim Settlement" देखें।'
    ],
    targetTab: 'principal',
    ctaEn: 'Open Company Claims',
    ctaHinglish: 'Company Claims खोलें'
  },
  {
    id: 'hdi-17-gst-tally',
    number: 17,
    category: 'Reports',
    questionEn: 'How do I download GSTR-1 / GSTR-3B or export bills to TallyPrime?',
    questionHinglish: 'मैं GSTR-1 / GSTR-3B या TallyPrime XML फाइल कैसे डाउनलोड करूँ?',
    keywords: ['gst', 'gstr1', 'gstr3b', 'tally', 'xml', 'ca', 'filing'],
    stepsEn: [
      'Open "GST & Tally Export" under the Reports group.',
      'Pick your filing period and tap "Export GSTR-1 JSON/CSV" for your CA.',
      'Tap "Download TallyPrime XML" to import sales & purchase vouchers directly into Tally.'
    ],
    stepsHinglish: [
      'Reports ग्रुप से "GST और Tally Export" खोलें।',
      'महीना चुनें और अपने CA के लिए "Export GSTR-1 JSON/CSV" दबाएँ।',
      'Tally में सीधे इम्पोर्ट करने के लिए "Download TallyPrime XML" दबाएँ।'
    ],
    targetTab: 'erp',
    ctaEn: 'Open GST & Tally Export',
    ctaHinglish: 'GST और Tally Export खोलें'
  },
  {
    id: 'hdi-18-custom-report-health',
    number: 18,
    category: 'Reports',
    questionEn: 'How do I build my own report or run the Owner Data Health Check?',
    questionHinglish: 'मैं अपनी खुद की report कैसे बनाऊँ या Data Health जाँच कैसे चलाऊँ?',
    keywords: ['report', 'custom', 'chart', 'health', 'reconcile', 'mismatch'],
    stepsEn: [
      'Open "Reports & Charts" and tap "Custom Report Builder" (3 simple steps on phone!).',
      'Pick data, columns, and chart type, then save or export as PDF/WhatsApp image.',
      'Tap "Data Health Check" in the top bar anytime to reconcile bills, stock, payments, claims & GST.'
    ],
    stepsHinglish: [
      '"Reports और Charts" खोलें और "Custom Report Builder" दबाएँ (फ़ोन पर आसान 3 स्टेप)।',
      'डेटा, कॉलम और Chart चुनें, फिर सेव करें या PDF/WhatsApp पर भेजें।',
      'सभी लेजर व GST मिलाने के लिए ऊपर "Data Health जाँच" बटन दबाएँ।'
    ],
    targetTab: 'analytics',
    ctaEn: 'Open Reports & Charts',
    ctaHinglish: 'Reports और Charts खोलें'
  },
  {
    id: 'hdi-19-invite-staff',
    number: 19,
    category: 'Settings',
    questionEn: 'How do I invite my staff and restrict what they can see?',
    questionHinglish: 'मैं अपने staff को कैसे जोड़ूँ और उनकी पहुँच कैसे सीमित करूँ?',
    keywords: ['staff', 'team', 'invite', 'role', 'password', 'fos', 'accountant'],
    stepsEn: [
      'Open "Staff & Roles" under Settings and tap "Create Staff Invite Code".',
      'Choose their exact role (Accountant, Warehouse Mgr, Sales Rep, Delivery Exec) and share the code.',
      'Sales reps automatically see only their assigned customers & never see purchase costs.'
    ],
    stepsHinglish: [
      'Settings के अंदर "Staff और Roles" खोलें और "Create Staff Invite Code" दबाएँ।',
      'सही रोल (Accountant, Warehouse Mgr, Sales Rep, Delivery Exec) चुनकर कोड शेयर करें।',
      'Sales Rep को अपने आप सिर्फ़ अपने assigned customers दिखते हैं और खरीद लागत छुपी रहती है।'
    ],
    targetTab: 'team',
    ctaEn: 'Open Staff & Roles',
    ctaHinglish: 'Staff और Roles खोलें'
  },
  {
    id: 'hdi-20-backup-offline-size',
    number: 20,
    category: 'Settings',
    questionEn: 'How do I take a backup, work offline, or change my Business Size?',
    questionHinglish: 'मैं डेटा backup कैसे लूँ, offline काम कैसे करूँ, या Business Size कैसे बदलूँ?',
    keywords: ['backup', 'offline', 'sync', 'business size', 'small shop', 'show everything'],
    stepsEn: [
      'Open "Backup & Plan" under Settings to download a full JSON or CSV backup to Downloads anytime.',
      'If internet drops, keep billing/taking orders — the top Sync bar queues and syncs when back online.',
      'Tap your Business Size badge in the More menu or Sidebar anytime to switch presets or Show everything.'
    ],
    stepsHinglish: [
      'Settings से "Backup और Plan" खोलकर कभी भी पूरा JSON या CSV backup डाउनलोड करें।',
      'इंटरनेट जाने पर भी काम जारी रखें — ऊपर का Sync बार नेट आने पर डेटा अपने आप भेज देगा।',
      'More मेन्यू या Sidebar से कभी भी Business Size बदलें या "सब कुछ दिखाएँ" चुनें।'
    ],
    targetTab: 'saas',
    ctaEn: 'Open Backup & Plan',
    ctaHinglish: 'Backup और Plan खोलें'
  }
] as const;

export function filterHowDoIGuides(
  query: string,
  category: 'ALL' | HowDoICategory,
  allowedTabs?: Set<AppTabId>
): HowDoIGuideItem[] {
  const q = query.trim().toLowerCase();
  return HOW_DO_I_GUIDES.filter((item) => {
    if (allowedTabs && !allowedTabs.has(item.targetTab)) return false;
    if (category !== 'ALL' && item.category !== category) return false;
    if (!q) return true;
    const hay = `${item.questionEn} ${item.questionHinglish} ${item.category} ${item.keywords.join(' ')} ${item.stepsEn.join(' ')} ${item.stepsHinglish.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function getHowDoIGuideText(item: HowDoIGuideItem, lang: AppLanguage): {
  question: string;
  steps: string[];
  cta: string;
} {
  const isHi = lang === 'hinglish' || lang === 'hi';
  return {
    question: isHi ? item.questionHinglish : item.questionEn,
    steps: isHi ? item.stepsHinglish : item.stepsEn,
    cta: isHi ? item.ctaHinglish : item.ctaEn
  };
}
