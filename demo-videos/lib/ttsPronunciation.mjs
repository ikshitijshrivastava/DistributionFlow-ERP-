/**
 * Pronunciation bridge for Hindi neural TTS (`hi-IN-SwaraNeural` via edge-tts, fallback `espeak-ng -v hi`).
 *
 * On-screen captions and SRT subtitles stay in natural Devanagari Hinglish (e.g. "नया GST bill बनाएँ").
 * ONLY the spoken TTS input converts English words/acronyms inside Hindi sentences into Devanagari
 * phonetics so the Hindi voice pronounces them smoothly without robotic letter-by-letter spelling
 * or clipped syllables.
 */

export const HINGLISH_TTS_PHONETIC_PAIRS = [
  ['DistributionFlow-ERP', 'डिस्ट्रीब्यूशनफ्लो ईआरपी'],
  ['Proceed with Exception', 'प्रोसीड विद एक्सेप्शन'],
  ['Quick Purchase Bill', 'क्विक परचेज़ बिल'],
  ['Cheque Register', 'चेक रजिस्टर'],
  ['Credit Limit', 'क्रेडिट लिमिट'],
  ['Sales Rep', 'सेल्स रेप'],
  ['Delivery Exec', 'डिलीवरी एग्ज़ेक्यूटिव'],
  ['Day Close', 'डे क्लोज़'],
  ['Bill of Supply', 'बिल ऑफ सप्लाई'],
  ['Count by Rack', 'काउंट बाय रैक'],
  ['To Fix', 'टू फिक्स'],
  ['To fix', 'टू फिक्स'],
  ['WhatsApp', 'व्हाट्सएप'],
  ['Dashboard', 'डैशबोर्ड'],
  ['Customers', 'कस्टमर्स'],
  ['Customer', 'कस्टमर'],
  ['Suppliers', 'सप्लायर्स'],
  ['Supplier', 'सप्लायर'],
  ['Exceptions', 'एक्सेप्शन्स'],
  ['Exception', 'एक्सेप्शन'],
  ['Invoices', 'इनवॉइसेज़'],
  ['Invoice', 'इनवॉइस'],
  ['Payments', 'पेमेंट्स'],
  ['Payment', 'पेमेंट'],
  ['Collections', 'कलेक्शन्स'],
  ['Collection', 'कलेक्शन'],
  ['Cheques', 'चेक्स'],
  ['Cheque', 'चेक'],
  ['Offline', 'ऑफलाइन'],
  ['Online', 'ऑनलाइन'],
  ['Backup', 'बैकअप'],
  ['Restore', 'रिस्टोर'],
  ['Delivery', 'डिलीवरी'],
  ['Accountant', 'अकाउंटेंट'],
  ['Owner', 'ओनर'],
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
  ['Lock', 'लॉक'],
  ['Data', 'डेटा'],
  ['Mode', 'मोड'],
  ['Zero', 'ज़ीरो'],
  ['Step', 'स्टेप'],
  ['Auto', 'ऑटो'],
  ['Box', 'बॉक्स'],
  ['Pcs', 'पीस'],
  ['App', 'ऐप'],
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
 * For Hinglish ('HI'), converts mixed English tokens into Devanagari phonetics for natural Hindi speech.
 */
export function prepareTtsText(text, langCode) {
  let out = String(text || '').trim();
  if (langCode !== 'HI') {
    return out
      .replace(/DistributionFlow-ERP/g, 'Distribution Flow E R P')
      .replace(/\bGST\b/g, 'G S T')
      .replace(/\bUPI\b/g, 'U P I')
      .replace(/\bPDF\b/g, 'P D F')
      .replace(/\bPDC\b/g, 'P D C')
      .replace(/\bPOD\b/g, 'P O D')
      .replace(/\bGRN\b/g, 'G R N')
      .replace(/\bCSV\b/g, 'C S V')
      .replace(/\bJSON\b/g, 'Jason');
  }

  // Apply longest phrases first to avoid partial replacements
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
