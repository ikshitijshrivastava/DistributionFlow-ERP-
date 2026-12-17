import {
  captureCheckpoint,
  humanPause,
  humanTap,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '09',
  slug: 'roles-comparison',
  title: {
    EN: 'Role Isolation — Owner, Sales Rep & Delivery User',
    HI: 'हर Role की अलग स्क्रीन — Owner, Sales Rep और Delivery'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Owner', 'Sales Rep', 'Delivery'],
    HI: ['DEMO – sample data', 'Owner', 'Sales Rep', 'Delivery']
  },
  cues: {
    EN: [
      { caption: 'Owner sees full finances, GST, profit, and exception controls.', text: 'Every team member sees only what they need. The Owner gets full billing, G S T, and profit control.', durationHintSec: 6 },
      { caption: 'Sales Rep sees beat visits & orders — zero purchase costs.', text: 'Switch to a Sales Rep: they see their beat orders and customers, with supplier costs strictly hidden.', durationHintSec: 6 },
      { caption: 'Delivery User sees only assigned van stops & POD cash.', text: 'Switch to a Delivery user: only today’s delivery stops, customer signature, and cash collection.', durationHintSec: 6 },
      { caption: 'Strict role safety built into the database — zero leaks.', text: 'Role rules are locked at the database level so your margins stay private.', durationHintSec: 4 }
    ],
    HI: [
      { caption: 'Owner को पूरा हिसाब, GST, Profit और Exception control दिखता है।', text: 'हर staff को सिर्फ़ अपने काम की स्क्रीन दिखती है। Owner को पूरा GST, profit और control मिलता है।', durationHintSec: 6 },
      { caption: 'Sales Rep को सिर्फ़ Beat और Order दिखते हैं — purchase rate छुपा रहता है।', text: 'Sales Rep को सिर्फ़ अपनी beat और orders दिखते हैं, आपकी खरीद का rate पूरी तरह छुपा रहता है।', durationHintSec: 6 },
      { caption: 'Delivery staff को सिर्फ़ आज के Delivery stops और POD दिखता है।', text: 'Delivery staff को केवल आज के van stops, ग्राहक के sign और cash वसूली दिखती है।', durationHintSec: 6 },
      { caption: 'हर role का डेटा database से लॉक — पूरी प्राइवेसी।', text: 'यह सुरक्षा सीधे database में लॉक है, ताकि आपका मुनाफा हमेशा सुरक्षित रहे।', durationHintSec: 4 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];

    // 1. Owner view
    await openDemoApp(page, { langCode, role: 'distributor_owner', isPhone: format.isPhone });
    await showCaption(page, cues[0].caption);
    await humanPause(page, 1800);
    await captureCheckpoint(page, checkpoints, 'role-owner');

    // 2. Sales Rep view
    await openDemoApp(page, { langCode, role: 'sales_rep', isPhone: format.isPhone });
    await showCaption(page, cues[1].caption);
    if (format.isPhone) {
      await humanTap(page, '[data-testid="mobile-bottom-more-btn"]', 1200);
      await captureCheckpoint(page, checkpoints, 'role-sales-rep');
      await humanTap(page, 'button[aria-label="Close All Screens Grid"]', 500);
    } else {
      await humanPause(page, 1800);
      await captureCheckpoint(page, checkpoints, 'role-sales-rep');
    }

    // 3. Delivery Exec view
    await openDemoApp(page, { langCode, role: 'delivery_exec', isPhone: format.isPhone });
    await showCaption(page, cues[2].caption);
    await humanPause(page, 1800);
    await captureCheckpoint(page, checkpoints, 'role-delivery');

    await showCaption(page, cues[3].caption);
    await humanPause(page, 1200);
  }
};
