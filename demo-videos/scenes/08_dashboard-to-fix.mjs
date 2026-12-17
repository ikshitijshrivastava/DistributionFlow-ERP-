import {
  captureCheckpoint,
  humanPause,
  humanTap,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '08',
  slug: 'dashboard-to-fix',
  title: {
    EN: 'Dashboard "To Fix" — Clear Pending Issues Fast',
    HI: 'Dashboard "To Fix" — पेंडिंग काम तुरंत सुधारें'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Quick Mart Express', 'Exceptions'],
    HI: ['DEMO – sample data', 'Quick Mart Express', 'Exceptions']
  },
  cues: {
    EN: [
      { caption: 'Your Dashboard highlights every item that needs attention.', text: 'Open the Dashboard each morning to see your To Fix action card at the top.', durationHintSec: 5 },
      { caption: 'Spots pending party details & unresolved exceptions automatically.', text: 'It automatically flags parties missing details and exceptions older than three days.', durationHintSec: 6 },
      { caption: 'Tap Fix now to jump straight to the exact screen.', text: 'Tap Fix now to jump directly into the Exceptions Register with zero hunting.', durationHintSec: 5 },
      { caption: 'Approve with one tap — stay in total control!', text: 'Approve pending overrides in one tap and keep your books spotless.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'Dashboard पर हर ज़रूरी काम सबसे ऊपर दिखता है।', text: 'सुबह Dashboard खोलते ही आपका To Fix कार्ड सबसे ऊपर दिख जाता है।', durationHintSec: 5 },
      { caption: 'अधूरी party details और पुराने exceptions अपने-आप दिखते हैं।', text: 'यह अधूरी customer details और तीन दिन से पुराने exceptions खुद पकड़ लेता है।', durationHintSec: 6 },
      { caption: 'Fix दबाते ही सीधे सही स्क्रीन पर पहुँचें।', text: 'Fix बटन दबाएँ और बिना ढूँढे सीधे Exceptions रजिस्टर पर पहुँच जाएँ।', durationHintSec: 5 },
      { caption: 'एक tap में Approve करें और पूरा control अपने हाथ में रखें।', text: 'यहाँ एक tap में Approve करें और अपना पूरा हिसाब हमेशा साफ़ रखें।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    const toFixCard = page.locator('[data-testid="dashboard-to-fix-card"]');
    await toFixCard.waitFor({ state: 'visible', timeout: 8000 });
    await toFixCard.scrollIntoViewIfNeeded();
    await humanPause(page, 1200);
    await captureCheckpoint(page, checkpoints, 'to-fix-card-visible');

    await showCaption(page, cues[1].caption);
    await humanPause(page, 1400);

    await showCaption(page, cues[2].caption);
    await humanTap(page, '[data-testid="to-fix-btn-AGED_EXCEPTIONS"]', 1200);
    await captureCheckpoint(page, checkpoints, 'exceptions-opened');

    await showCaption(page, cues[3].caption);
    const approveBtn = page.locator('button', { hasText: /Approve|मंज़ूर/i }).first();
    if (await approveBtn.isVisible().catch(() => false)) {
      await humanTap(page, approveBtn, 1200);
    } else {
      await humanPause(page, 1200);
    }
    await captureCheckpoint(page, checkpoints, 'exception-approved');
  }
};
