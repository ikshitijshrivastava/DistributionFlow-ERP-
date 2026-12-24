import type { B2bDataMode } from '../types/domain';
import type { B2bCloudBannerState } from './b2bConcurrencyControlEngine';
import { getIstDateTimeIso } from './istDate';

export interface CloudWriteAttemptResult {
  ok: boolean;
  cloudConfirmed: boolean;
  conflict?: boolean;
  error?: string;
}

export async function executeStrictB2bCloudWrite(input: {
  dataMode: B2bDataMode;
  actionLabelEn: string;
  actionLabelHinglish: string;
  runCloudWrite: () => Promise<CloudWriteAttemptResult>;
  onBannerChange?: (state: B2bCloudBannerState) => void;
}): Promise<{ ok: true; cloudConfirmed: boolean } | { ok: false; error: string; conflict?: boolean }> {
  if (input.dataMode !== 'LIVE') {
    input.onBannerChange?.({
      status: 'DEMO_SANDBOX',
      messageEn: `${input.actionLabelEn} saved in isolated Demo Sandbox.`,
      messageHinglish: `${input.actionLabelHinglish} पृथक डेमो सैंडबॉक्स में सेव हुआ।`
    });
    return { ok: true, cloudConfirmed: false };
  }

  input.onBannerChange?.({
    status: 'PENDING_CLOUD',
    messageEn: `Confirming ${input.actionLabelEn} in Firebase Cloud...`,
    messageHinglish: `${input.actionLabelHinglish} को क्लाउड में सेव किया जा रहा है...`
  });

  const res = await input.runCloudWrite();
  if (!res.ok) {
    const errText = res.error || 'Cloud write failed — verify internet connection and permissions.';
    input.onBannerChange?.({
      status: 'SYNC_FAILED',
      conflictDetected: res.conflict,
      messageEn: errText,
      messageHinglish: res.conflict
        ? 'किसी अन्य डिवाइस ने यह रिकॉर्ड अभी बदला है। कृपया ताज़ा डेटा लोड करके फिर सेव करें।'
        : `क्लाउड सेव विफल रहा — डेटा सेव नहीं हुआ। (${errText})`
    });
    return { ok: false, error: errText, conflict: res.conflict };
  }

  const nowIst = getIstDateTimeIso();
  input.onBannerChange?.({
    status: 'CLOUD_SYNCHRONISED',
    lastConfirmedAtIst: nowIst,
    messageEn: `${input.actionLabelEn} confirmed in cloud.`,
    messageHinglish: `${input.actionLabelHinglish} क्लाउड में पक्का सेव हो गया।`
  });
  return { ok: true, cloudConfirmed: res.cloudConfirmed };
}
