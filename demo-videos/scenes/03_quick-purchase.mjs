import {
  captureCheckpoint,
  humanPause,
  humanTap,
  humanType,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '03',
  slug: 'quick-purchase',
  title: {
    EN: 'Quick Purchase Bill — New Supplier & Item',
    HI: 'Quick Purchase Bill — नया Supplier और Item'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Deccan Spice Traders Demo', 'Demo Cardamom 100g'],
    HI: ['DEMO – sample data', 'Deccan Spice Traders Demo', 'Demo Cardamom 100g']
  },
  cues: {
    EN: [
      { caption: 'Stock arrived without a PO? Open Quick Purchase Bill.', text: 'Goods arrived without a purchase order? Open Quick Purchase Bill directly.', durationHintSec: 5 },
      { caption: 'Create a new supplier right inline — no screen switch.', text: 'Tap New Supplier to add a vendor right on the same screen.', durationHintSec: 6 },
      { caption: 'Add a brand-new item inline with HSN, GST, and price.', text: 'Tap New Item to add a product with H S N, G S T rate, and price in seconds.', durationHintSec: 6 },
      { caption: 'Enter bill number and save — live stock updates at once!', text: 'Enter the supplier bill number and save. Your warehouse stock updates immediately.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'बिना PO के माल आया है? Quick Purchase Bill खोलें।', text: 'बिना PO के नया माल आया है? सीधे Quick Purchase Bill खोलिए।', durationHintSec: 5 },
      { caption: 'यहीं नया Supplier जोड़ें — कोई दूसरी screen नहीं खोलनी।', text: 'New Supplier दबाएँ और बिना screen बदले नया supplier यहीं जोड़ लें।', durationHintSec: 6 },
      { caption: '5 आसान fields में नया Item, HSN और GST जोड़ें।', text: 'अब New Item दबाकर नाम, HSN और GST डालें — नया item तुरंत बिल में जुड़ जाएगा।', durationHintSec: 6 },
      { caption: 'Bill नंबर डालें और save करें — गोदाम का stock तुरंत बढ़ जाएगा!', text: 'Supplier bill नंबर डालकर save करें। आपका stock तुरंत update हो जाता है।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'procurement', format.isPhone, 900);
    await humanTap(page, '[data-testid="tab-quick-purchase-bill"]', 900);
    await captureCheckpoint(page, checkpoints, 'qpb-open');

    await showCaption(page, cues[1].caption);
    await humanTap(page, '[data-testid="toggle-inline-supplier-btn"]', 700);
    await humanType(page, 'input[aria-label="New Supplier Name"]', 'Deccan Spice Traders Demo', 25);
    await humanType(page, 'input[aria-label="New Supplier Phone"]', '9845099001', 25);
    await humanTap(page, '[data-testid="save-inline-supplier-btn"]', 900);
    await captureCheckpoint(page, checkpoints, 'inline-supplier-created');

    await showCaption(page, cues[2].caption);
    await humanTap(page, '[data-testid="toggle-inline-item-btn"]', 700);
    await humanType(page, 'input[aria-label="New Item Name"]', 'Demo Cardamom 100g', 25);
    await humanType(page, 'input[aria-label="New Item HSN"]', '09083110', 25);
    await humanTap(page, '[data-testid="save-inline-item-btn"]', 900);
    await captureCheckpoint(page, checkpoints, 'inline-item-created');

    await showCaption(page, cues[3].caption);
    await humanType(page, '[data-testid="qpb-bill-number-input"]', 'QPB/DEMO/101', 30);
    await humanPause(page, 600);
    await humanTap(page, '[data-testid="save-quick-purchase-btn"]', 1300);
    await captureCheckpoint(page, checkpoints, 'qpb-saved');
    await humanPause(page, 800);
  }
};
