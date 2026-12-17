import {
  captureCheckpoint,
  humanHover,
  humanPause,
  humanTap,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '08',
  slug: 'dashboard-to-fix',
  title: {
    EN: 'Dashboard "To Fix" — Clear Issues Fast',
    HI: 'Dashboard "To Fix" — पेंडिंग काम तुरंत सुधारें'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Quick Mart Express', 'Exceptions'],
    HI: ['DEMO – sample data', 'Quick Mart Express', 'Exceptions']
  },
  cues: {
    EN: [
      { caption: 'Your Dashboard puts urgent tasks right at the top.', text: 'Open your Dashboard each morning to see the To Fix card.', durationHintSec: 4 },
      { caption: 'Flags missing party details & aged exceptions automatically.', text: 'It spots missing customer details and exceptions older than three days.', durationHintSec: 5 },
      { caption: 'Tap Fix now to jump straight to Exceptions Register.', text: 'Tap Fix now to jump directly into the Exceptions Register.', durationHintSec: 5 },
      { caption: 'Approve in one tap — stay in total control.', text: 'Approve pending overrides in one tap and stay in control.', durationHintSec: 4 }
    ],
    HI: [
      { caption: 'Dashboard पर ज़रूरी काम सबसे ऊपर दिखते हैं।', text: 'सुबह Dashboard खोलते ही To Fix कार्ड सबसे ऊपर दिखता है।', durationHintSec: 4 },
      { caption: 'अधूरी party details और पुराने exceptions अपने-आप दिखते हैं।', text: 'अधूरी party details और तीन दिन से पुराने exceptions खुद दिख जाते हैं।', durationHintSec: 5 },
      { caption: 'Fix दबाते ही सीधे Exceptions रजिस्टर पर पहुँचें।', text: 'Fix बटन दबाएँ और सीधे Exceptions रजिस्टर पर पहुँच जाएँ।', durationHintSec: 5 },
      { caption: 'एक tap में Approve करें और पूरा control रखें।', text: 'एक tap में Approve करें और हिसाब हमेशा साफ़ रखें।', durationHintSec: 4 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, isPhone: format.isPhone });
    const toFixCard = page.locator('[data-testid="dashboard-to-fix-card"]');
    await toFixCard.waitFor({ state: 'visible', timeout: 8000 });
    await toFixCard.scrollIntoViewIfNeeded();
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'to-fix-card-visible');
        await humanHover(page, '[data-testid="dashboard-to-fix-card"]', 600);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await humanHover(page, '[data-testid="to-fix-row-PENDING_PARTY_DETAILS"]', 550);
        await humanHover(page, '[data-testid="to-fix-row-AGED_EXCEPTIONS"]', 550);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await humanHover(page, '[data-testid="to-fix-btn-AGED_EXCEPTIONS"]', 450);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="to-fix-btn-AGED_EXCEPTIONS"]', 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'exceptions-opened');
        const approveBtn = page.locator('button', { hasText: /Approve|मंज़ूर/i }).first();
        if (await approveBtn.isVisible().catch(() => false)) {
          await humanTap(page, approveBtn, 700);
        }
        await captureCheckpoint(page, checkpoints, 'exception-approved');
      }
    });
  }
};
