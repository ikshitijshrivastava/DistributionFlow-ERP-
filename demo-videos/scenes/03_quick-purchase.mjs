import {
  captureCheckpoint,
  humanHover,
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
      { caption: 'Stock arrived without a PO? Open Quick Purchase Bill.', text: 'Goods arrived without a PO? Open Quick Purchase Bill directly.', durationHintSec: 4 },
      { caption: 'Add a new supplier inline — no screen switch.', text: 'Tap New Supplier to add a vendor right on this screen.', durationHintSec: 5 },
      { caption: 'Create a new item inline with HSN and GST.', text: 'Tap New Item to add the product with HSN and GST rate.', durationHintSec: 5 },
      { caption: 'Enter bill number and save — stock updates at once.', text: 'Enter the bill number and save. Your warehouse stock updates instantly.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'बिना PO के माल आया? Quick Purchase Bill खोलें।', text: 'बिना PO के माल आया है? सीधे Quick Purchase Bill खोलिए।', durationHintSec: 4 },
      { caption: 'यहीं नया Supplier जोड़ें — कोई screen बदलनी नहीं।', text: 'New Supplier दबाएँ और नया supplier यहीं जोड़ लें।', durationHintSec: 5 },
      { caption: 'नया Item, HSN और GST तुरंत यहीं जोड़ें।', text: 'New Item दबाकर नाम, HSN और GST डालें।', durationHintSec: 5 },
      { caption: 'Bill नंबर डालें और save करें — stock तुरंत बढ़ जाएगा।', text: 'Bill नंबर डालकर save करें। Stock तुरंत update हो जाता है।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, isPhone: format.isPhone });
    await navigateToTab(page, 'procurement', format.isPhone, 550);
    await humanTap(page, '[data-testid="tab-quick-purchase-bill"]', 550);
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'qpb-open');
        await humanHover(page, '[data-testid="toggle-inline-supplier-btn"]', 550);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="toggle-inline-supplier-btn"]', 350);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await humanType(page, 'input[aria-label="New Supplier Name"]', 'Deccan Spice Traders Demo', 32);
        await humanType(page, 'input[aria-label="New Supplier Phone"]', '9845099001', 32);
        await humanTap(page, '[data-testid="save-inline-supplier-btn"]', 450);
        await captureCheckpoint(page, checkpoints, 'inline-supplier-created');
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="toggle-inline-item-btn"]', 350);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await humanType(page, 'input[aria-label="New Item Name"]', 'Demo Cardamom 100g', 32);
        await humanType(page, 'input[aria-label="New Item HSN"]', '09083110', 32);
        await humanTap(page, '[data-testid="save-inline-item-btn"]', 500);
        await captureCheckpoint(page, checkpoints, 'inline-item-created');
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await humanType(page, '[data-testid="qpb-bill-number-input"]', 'QPB/DEMO/101', 35);
        await humanTap(page, '[data-testid="save-quick-purchase-btn"]', 750);
        await captureCheckpoint(page, checkpoints, 'qpb-saved');
      }
    });
  }
};
