/**
 * Pronunciation bridge for TTS engines:
 * - For `EN` with neural TTS (`edge-tts` `en-IN-NeerjaNeural` / `piper`): keeps GST, UPI, PDF, etc.
 *   natural so the Indian English neural voice never slurs "a G S T" into "AGST".
 * - For `EN` with offline `espeak-ng`: spaces acronyms so espeak-ng spells them clearly.
 * - For `HI` (Hinglish): converts mixed English terms inside Hindi sentences into Devanagari
 *   phonetics strictly for the spoken TTS track while on-screen captions and SRT subtitles stay
 *   in natural Hinglish (Devanagari Hindi + standard English words).
 */

export const HINGLISH_TTS_PHONETIC_PAIRS = [
  ['DistributionFlow-ERP', 'डिस्ट्रीब्यूशनफ्लो ईआरपी'],
  ['Proceed with Exception', 'प्रोसीड विद एक्सेप्शन'],
  ['Quick Purchase Bill', 'क्विक परचेज़ बिल'],
  ['Cheque Register', 'चेक रजिस्टर'],
  ['Credit Limit', 'क्रेडिट लिमिट'],
  ['Count by Rack', 'काउंट बाय रैक'],
  ['Bill of Supply', 'बिल ऑफ सप्लाई'],
  ['Pending Sync', 'पेंडिंग सिंक'],
  ['Basmati Rice', 'बासमती राइस'],
  ['Sales Rep', 'सेल्स रेप'],
  ['Delivery Exec', 'डिलीवरी एग्ज़ेक्यूटिव'],
  ['Owner Note', 'ओनर नोट'],
  ['Post-Dated', 'पोस्ट डेटेड'],
  ['Mark Cleared', 'मार्क क्लियर्ड'],
  ['Mark Deposited', 'मार्क डिपॉज़िटेड'],
  ['Day Close', 'डे क्लोज़'],
  ['Lock Day', 'लॉक डे'],
  ['To Fix', 'टू फिक्स'],
  ['To fix', 'टू फिक्स'],
  ['Rack A1', 'रैक ए वन'],
  ['WhatsApp', 'व्हाट्सएप'],
  ['Dashboard', 'डैशबोर्ड'],
  ['Downloads', 'डाउनलोड्स'],
  ['Download', 'डाउनलोड'],
  ['Deposited', 'डिपॉज़िटेड'],
  ['Duplicate', 'डुप्लिकेट'],
  ['Exceptions', 'एक्सेप्शन्स'],
  ['Exception', 'एक्सेप्शन'],
  ['Customers', 'कस्टमर्स'],
  ['Customer', 'कस्टमर'],
  ['Suppliers', 'सप्लायर्स'],
  ['Supplier', 'सप्लायर'],
  ['Invoices', 'इनवॉइसेज़'],
  ['Invoice', 'इनवॉइस'],
  ['Payments', 'पेमेंट्स'],
  ['Payment', 'पेमेंट'],
  ['Collections', 'कलेक्शन्स'],
  ['Collection', 'कलेक्शन'],
  ['Overdue', 'ओवरड्यू'],
  ['Pending', 'पेंडिंग'],
  ['Parties', 'पार्टीज़'],
  ['Party', 'पार्टी'],
  ['Cheques', 'चेक्स'],
  ['Cheque', 'चेक'],
  ['Cleared', 'क्लियर्ड'],
  ['Bounced', 'बाउंस्ड'],
  ['Approve', 'अप्रूव'],
  ['Review', 'रिव्यू'],
  ['Closing', 'क्लोज़िंग'],
  ['Control', 'कंट्रोल'],
  ['Privacy', 'प्राइवेसी'],
  ['Database', 'डेटाबेस'],
  ['Business', 'बिज़नेस'],
  ['Accountant', 'अकाउंटेंट'],
  ['Delivery', 'डिलीवरी'],
  ['Counter', 'काउंटर'],
  ['Offline', 'ऑफलाइन'],
  ['Online', 'ऑनलाइन'],
  ['Restore', 'रिस्टोर'],
  ['Backup', 'बैकअप'],
  ['Update', 'अपडेट'],
  ['Adjust', 'एडजस्ट'],
  ['Delete', 'डिलीट'],
  ['System', 'सिस्टम'],
  ['Record', 'रिकॉर्ड'],
  ['Safety', 'सेफ्टी'],
  ['Profit', 'प्रॉफिट'],
  ['Purchase', 'परचेज़'],
  ['Network', 'नेटवर्क'],
  ['Ledger', 'लेजर'],
  ['Credit', 'क्रेडिट'],
  ['Debit', 'डेबिट'],
  ['Orders', 'ऑर्डर्स'],
  ['Order', 'ऑर्डर'],
  ['Batches', 'बैचेज़'],
  ['Batch', 'बैच'],
  ['Expiry', 'एक्सपायरी'],
  ['Items', 'आइटम्स'],
  ['Item', 'आइटम'],
  ['Stock', 'स्टॉक'],
  ['Audit', 'ऑडिट'],
  ['Entry', 'एंट्री'],
  ['Owner', 'ओनर'],
  ['Total', 'टोटल'],
  ['Share', 'शेयर'],
  ['Print', 'प्रिंट'],
  ['Clear', 'क्लियर'],
  ['Check', 'चेक'],
  ['Screen', 'स्क्रीन'],
  ['Button', 'बटन'],
  ['Bills', 'बिल्स'],
  ['Bill', 'बिल'],
  ['Racks', 'रैक्स'],
  ['Rack', 'रैक'],
  ['Role', 'रोल'],
  ['Roles', 'रोल्स'],
  ['Sync', 'सिंक'],
  ['Undo', 'अंडू'],
  ['Cash', 'कैश'],
  ['Rate', 'रेट'],
  ['Safe', 'सेफ'],
  ['Save', 'सेव'],
  ['Lock', 'लॉक'],
  ['Data', 'डेटा'],
  ['Mode', 'मोड'],
  ['Note', 'नोट'],
  ['Zero', 'ज़ीरो'],
  ['Step', 'स्टेप'],
  ['Steps', 'स्टेप्स'],
  ['Auto', 'ऑटो'],
  ['Beat', 'बीट'],
  ['Stop', 'स्टॉप'],
  ['Stops', 'स्टॉप्स'],
  ['Box', 'बॉक्स'],
  ['Pcs', 'पीस'],
  ['Tap', 'टैप'],
  ['Fix', 'फिक्स'],
  ['New', 'न्यू'],
  ['App', 'ऐप'],
  ['Van', 'वैन'],
  ['ID', 'आईडी'],
  ['GSTIN', 'जीएसटीआईएन'],
  ['GSTR-1', 'जीएसटीआर वन'],
  ['GSTR-3B', 'जीएसटीआर थ्री बी'],
  ['GST', 'जीएसटी'],
  ['UPI', 'यूपीआई'],
  ['PDF', 'पीडीएफ'],
  ['JSON', 'जेसन'],
  ['CSV', 'सीएसवी'],
  ['POD', 'पीओडी'],
  ['GRN', 'जीआरएन'],
  ['PDC', 'पीडीसी'],
  ['HSN', 'एचएसएन'],
  ['MRP', 'एमआरपी'],
  ['SKU', 'एसकेयू'],
  ['PO', 'पीओ']
];

const ROMAN_HINDI_FORBIDDEN = /\b(?:banao|banaye|banaiye|chuno|chunein|dabaayein|dabayein|vasooli|udhaar|khata|kharid|ginti|maal|dukaan|baad|pehle|pahle|sab|theek|kijiye|karo|karein|hisaab|bakaya|bina|apne|aapka|nayi|naya|sasta|aasan)\b/i;

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Prepares clean text for the TTS synthesizer.
 */
export function prepareTtsText(text, langCode, engineHint = 'edge-tts') {
  let out = String(text || '').trim();
  if (langCode !== 'HI') {
    out = out.replace(/DistributionFlow-ERP/g, 'DistributionFlow ERP');
    // Only space out acronyms for offline espeak-ng; neural edge-tts/piper handle them naturally!
    if (engineHint === 'espeak-ng') {
      out = out
        .replace(/\bGST\b/g, 'G S T')
        .replace(/\bUPI\b/g, 'U P I')
        .replace(/\bPDF\b/g, 'P D F')
        .replace(/\bHSN\b/g, 'H S N')
        .replace(/\bPDC\b/g, 'P D C')
        .replace(/\bPOD\b/g, 'P O D')
        .replace(/\bGRN\b/g, 'G R N')
        .replace(/\bCSV\b/g, 'C S V')
        .replace(/\bJSON\b/g, 'Jason');
    }
    return out;
  }

  for (const [eng, dev] of HINGLISH_TTS_PHONETIC_PAIRS) {
    const pattern = new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(eng)}(?![A-Za-z0-9])`, 'gi');
    out = out.replace(pattern, dev);
  }
  return out;
}

export function hasDevanagariScript(text) {
  return /[\u0900-\u097F]/.test(String(text || ''));
}

export function hasRomanHindiWords(text) {
  return ROMAN_HINDI_FORBIDDEN.test(String(text || ''));
}
