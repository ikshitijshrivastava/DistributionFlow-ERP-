import type { AppLanguage } from '../types/domain';

export interface FriendlyErrorMessage {
  sentenceEn: string;
  sentenceHinglish: string;
  category: 'NETWORK' | 'PERMISSION' | 'MRP' | 'CONFLICT' | 'DEVICE' | 'QUOTA' | 'STORAGE' | 'VALIDATION' | 'UNKNOWN';
}

/**
 * Translates any technical or validation error into ONE plain sentence
 * that clearly states what happened AND the exact next step — zero jargon!
 */
export function toFriendlyOneSentenceError(
  rawError: unknown,
  lang: AppLanguage = 'en'
): { text: string; details: FriendlyErrorMessage } {
  const raw = rawError instanceof Error ? rawError.message : String(rawError ?? '');
  const low = raw.toLowerCase();

  let details: FriendlyErrorMessage;

  if (/offline|network|failed to fetch|timeout|unavailable/.test(low)) {
    details = {
      category: 'NETWORK',
      sentenceEn: 'Internet is unavailable right now, so keep billing normally and your saved bills will sync automatically when online.',
      sentenceHinglish: 'अभी इंटरनेट बंद है, इसलिए बेफिक्र होकर bill बनाते रहें और नेटवर्क आते ही सब अपने-आप sync हो जाएगा।'
    };
  } else if (/mrp/.test(low)) {
    details = {
      category: 'MRP',
      sentenceEn: 'This price is higher than the printed MRP, so lower the rate or add a short reason note to proceed.',
      sentenceHinglish: 'यह दाम छपे हुए MRP से ज़्यादा है, इसलिए दाम कम करें या आगे बढ़ने के लिए छोटा कारण लिखें।'
    };
  } else if (/version|conflict|another device/.test(low)) {
    details = {
      category: 'CONFLICT',
      sentenceEn: 'Another device just updated this item, so tap Reload Latest before saving your changes.',
      sentenceHinglish: 'किसी दूसरे डिवाइस ने इसे अभी बदला है, इसलिए सेव करने से पहले ताज़ा डेटा लोड करें।'
    };
  } else if (/unregistered|another device|till.*lock|device/.test(low)) {
    details = {
      category: 'DEVICE',
      sentenceEn: 'This tablet is not registered as a billing till yet, so ask the Owner or Manager to register it in Tills & Sync.',
      sentenceHinglish: 'यह टैबलेट अभी बिलिंग Till के रूप में रजिस्टर नहीं है, इसलिए Owner या Manager से इसे Tills & Sync में रजिस्टर करवाएँ।'
    };
  } else if (/quota|resource-exhausted|limit/.test(low)) {
    details = {
      category: 'QUOTA',
      sentenceEn: 'Today’s free cloud limit is nearly full, so keep billing on this device and sync will resume automatically tomorrow.',
      sentenceHinglish: 'आज की मुफ़्त क्लाउड लिमिट लगभग पूरी हो गई है, इसलिए इस डिवाइस पर बिलिंग जारी रखें और कल अपने-आप sync होगा।'
    };
  } else if (/storage|quotaexceeded|indexeddb/.test(low)) {
    details = {
      category: 'STORAGE',
      sentenceEn: 'Device storage is nearly full, so tap Download Verified Backup in Safety & Backup right now.',
      sentenceHinglish: 'डिवाइस की मेमोरी लगभग भर गई है, इसलिए अभी Safety & Backup में जाकर बैकअप डाउनलोड करें।'
    };
  } else if (/permission|denied|unauthorized|role/.test(low)) {
    details = {
      category: 'PERMISSION',
      sentenceEn: 'Your current login does not have permission for this action, so ask your Owner or Manager to approve it.',
      sentenceHinglish: 'आपके लॉगिन को इस काम की अनुमति नहीं है, इसलिए कृपया अपने Owner या Manager से इसकी मंज़ूरी लें।'
    };
  } else if (/empty|required|invalid|missing|gstin|mobile|phone|pin/.test(low)) {
    details = {
      category: 'VALIDATION',
      sentenceEn: 'A required field is missing or incorrect, so check the highlighted box and tap Save again.',
      sentenceHinglish: 'कोई ज़रूरी जानकारी छूटी या गलत है, इसलिए हाइलाइट किया हुआ बॉक्स जाँचकर फिर से Save दबाएँ।'
    };
  } else {
    details = {
      category: 'UNKNOWN',
      sentenceEn: 'Something did not save cleanly, so your work is kept in a draft and you can tap Retry now.',
      sentenceHinglish: 'सेव करने में थोड़ी दिक्कत आई, लेकिन आपका काम ड्राफ्ट में सुरक्षित है और आप फिर से प्रयास कर सकते हैं।'
    };
  }

  const isHi = lang === 'hinglish' || lang === 'hi';
  return {
    text: isHi ? details.sentenceHinglish : details.sentenceEn,
    details
  };
}
