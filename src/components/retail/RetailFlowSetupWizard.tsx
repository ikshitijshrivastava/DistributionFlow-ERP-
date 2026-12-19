import React, { useState } from 'react';
import { CheckCircle2, Store, X } from 'lucide-react';
import type {
  AppLanguage,
  RetailGstStatus,
  RetailShopConfig,
  RetailShopSize,
  RetailShopType
} from '../../types/domain';
import {
  buildRetailShopConfig,
  RETAIL_GST_STATUS_OPTIONS,
  RETAIL_SHOP_SIZES,
  RETAIL_SHOP_TYPES,
  resolveRetailDocumentType,
  rText
} from '../../lib/retailFlowConfig';

interface Props {
  initialConfig: RetailShopConfig;
  lang: AppLanguage;
  onComplete: (nextConfig: RetailShopConfig) => void;
  onCancel?: () => void;
}

export const RetailFlowSetupWizard: React.FC<Props> = ({
  initialConfig,
  lang,
  onComplete,
  onCancel
}) => {
  const [shopType, setShopType] = useState<RetailShopType>(initialConfig.shopType);
  const [shopSize, setShopSize] = useState<RetailShopSize>(initialConfig.shopSize);
  const [gstStatus, setGstStatus] = useState<RetailGstStatus>(initialConfig.gstStatus);
  const [wizLang, setWizLang] = useState<'en' | 'hinglish'>(
    initialConfig.language === 'hinglish' || lang === 'hinglish' || lang === 'hi' ? 'hinglish' : 'en'
  );

  const isHi = wizLang === 'hinglish';
  const docType = resolveRetailDocumentType(gstStatus);

  const handleSave = () => {
    const cfg = buildRetailShopConfig({
      shopType,
      shopSize,
      gstStatus,
      language: wizLang,
      wizardCompleted: true
    });
    onComplete(cfg);
  };

  return (
    <div
      data-testid="retailflow-setup-wizard"
      className="mx-auto max-w-3xl rounded-2xl border-2 border-emerald-200 bg-white p-4 shadow-sm space-y-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
              {rText(wizLang, 'RetailFlow Quick Setup', 'RetailFlow आसान सेटअप')}
            </span>
            <h2 className="mt-0.5 text-base font-extrabold text-slate-900 sm:text-lg">
              {rText(wizLang, 'Set up your shop counter in 30 seconds', '30 सेकंड में अपनी दुकान का काउंटर सेट करें')}
            </h2>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            data-testid="retail-wizard-cancel-btn"
            onClick={onCancel}
            aria-label="Close setup wizard"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* 1. Language */}
      <div className="space-y-2">
        <p className="text-xs font-extrabold text-slate-800">
          {rText(wizLang, '1. Language (भाषा)', '1. भाषा चुनें (Language)')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ['en', 'English'],
            ['hinglish', 'हिंग्लिश (Devanagari Hinglish)']
          ] as const).map(([code, lbl]) => (
            <button
              key={code}
              type="button"
              data-testid={`retail-wiz-lang-${code}`}
              onClick={() => setWizLang(code)}
              className={`min-h-[48px] rounded-xl border-2 px-3 py-2 text-xs font-extrabold ${
                wizLang === code
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Shop Type */}
      <div className="space-y-2">
        <p className="text-xs font-extrabold text-slate-800">
          {rText(wizLang, '2. Shop Type (switches matching screens ON/OFF)', '2. दुकान का प्रकार (सही स्क्रीन अपने आप चालू होंगी)')}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {RETAIL_SHOP_TYPES.map((st) => {
            const active = shopType === st.id;
            return (
              <button
                key={st.id}
                type="button"
                data-testid={`retail-wiz-type-${st.id}`}
                onClick={() => setShopType(st.id)}
                className={`min-h-[68px] rounded-xl border-2 p-3 text-left text-xs transition ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <p className="font-extrabold">{isHi ? st.labelHinglish : st.labelEn}</p>
                <p className="mt-0.5 text-[11px] text-slate-600">{isHi ? st.descHinglish : st.descEn}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Shop Size */}
      <div className="space-y-2">
        <p className="text-xs font-extrabold text-slate-800">
          {rText(wizLang, '3. Shop Size', '3. दुकान का आकार (Size)')}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {RETAIL_SHOP_SIZES.map((sz) => {
            const active = shopSize === sz.id;
            return (
              <button
                key={sz.id}
                type="button"
                data-testid={`retail-wiz-size-${sz.id}`}
                onClick={() => setShopSize(sz.id)}
                className={`min-h-[60px] rounded-xl border-2 p-2.5 text-left text-xs ${
                  active
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <p className="font-extrabold">{isHi ? sz.labelHinglish : sz.labelEn}</p>
                <p className="text-[10px] text-slate-500">{isHi ? sz.hintHinglish : sz.hintEn}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. GST Status -> Document Type */}
      <div className="space-y-2">
        <p className="text-xs font-extrabold text-slate-800">
          {rText(wizLang, '4. GST Status (auto-selects receipt document type)', '4. GST स्थिति (बिल का प्रकार अपने आप तय होगा)')}
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {RETAIL_GST_STATUS_OPTIONS.map((opt) => {
            const active = gstStatus === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`retail-wiz-gst-${opt.id}`}
                onClick={() => setGstStatus(opt.id)}
                className={`min-h-[64px] rounded-xl border-2 p-3 text-left text-xs ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <p className="font-extrabold">{isHi ? opt.labelHinglish : opt.labelEn}</p>
                <p className="mt-1 inline-block rounded bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-100">
                  → {isHi ? opt.docLabelHinglish : opt.docLabelEn}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
        <span className="font-bold text-slate-700">
          {rText(wizLang, `Auto Bill Format: ${docType} (changeable anytime later)`, `बिल प्रारूप: ${docType} (बाद में कभी भी बदलें)`)}
        </span>
        <button
          type="button"
          data-testid="retail-wizard-save-btn"
          onClick={handleSave}
          className="flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{rText(wizLang, 'Start Counter Billing', 'काउंटर Billing शुरू करें')}</span>
        </button>
      </div>
    </div>
  );
};
