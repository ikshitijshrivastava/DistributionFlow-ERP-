import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Copy,
  Database,
  Download,
  FileText,
  Home,
  MessageCircle,
  Plus,
  Save,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Upload
} from 'lucide-react';
import { AppLanguage, BeatDayOfWeek } from '../../types/domain';
import { AppTabId } from '../../lib/helpIndex';
import { generateDocumentId } from '../../lib/idGenerator';
import { BEAT_DAYS, pickLabel } from '../../lib/fieldForceEngine';
import {
  biText,
  ReportDataset,
  ReportId,
  ReportSortOrder
} from '../../lib/reports/reportTypes';
import { getReportFilterOptions, REPORT_CATALOG } from '../../lib/reports/reportsEngine';
import {
  COLOR_THEMES,
  createBlankCustomReport,
  createCustomReportFromTemplate,
  DATA_SOURCE_SCHEMAS,
  executeCustomReport,
  exportCustomReportJson,
  FORMULA_PRESETS,
  getPermittedColumnsForSource,
  getPermittedSourcesForUser,
  importCustomReportJson
} from '../../lib/reports/customReportEngine';
import {
  CustomCalculatedColumn,
  CustomChartColorTheme,
  CustomChartConfig,
  CustomChartViewType,
  CustomFormulaPreset,
  CustomReportAggregate,
  CustomReportAudienceRole,
  CustomReportDataSource,
  CustomReportDefinition
} from '../../lib/reports/customReportTypes';
import {
  downloadReportPdfWithChart,
  shareReportOnWhatsAppAsImage,
  triggerReportCsvDownload
} from '../../lib/reports/reportExportEngine';
import { NumericInput } from '../NumericInput';
import { ReportChartRenderer } from './ReportCharts';

interface Props {
  dataset: ReportDataset;
  lang: AppLanguage;
  companyName: string;
  darkMode: boolean;
  initialDraft: CustomReportDefinition;
  historyWindowDays?: number | null;
  hasOlderHistory?: boolean;
  onLoadOlderHistory?: () => void;
  onSaveReport: (report: CustomReportDefinition) => void;
  onDeleteReport?: (report: CustomReportDefinition) => void;
  onBack: () => void;
  onNavigateTab: (tab: AppTabId) => void;
  onNotify: (msg: string) => void;
}

type BuilderStep = 'DATA' | 'FILTERS' | 'FORMULAS' | 'CHARTS' | 'SAVE';

const CHART_TYPE_CHOICES: ReadonlyArray<{ id: CustomChartViewType; en: string; hinglish: string }> = [
  { id: 'bar', en: 'Bar', hinglish: 'Bar चार्ट' },
  { id: 'horizontal_bar', en: 'Horizontal Bar', hinglish: 'Horizontal Bar' },
  { id: 'line', en: 'Line', hinglish: 'Line चार्ट' },
  { id: 'donut', en: 'Donut', hinglish: 'Donut चार्ट' },
  { id: 'progress_gauge', en: 'Progress Bar', hinglish: 'Progress बार' },
  { id: 'table', en: 'Table Only', hinglish: 'सिर्फ़ Table' }
];

const AUDIENCE_ROLES: ReadonlyArray<{ id: CustomReportAudienceRole; en: string; hinglish: string }> = [
  { id: 'OWNER', en: 'Owner', hinglish: 'Owner (मालिक)' },
  { id: 'MANAGER', en: 'Sales Manager', hinglish: 'Manager' },
  { id: 'ACCOUNTANT', en: 'Accountant', hinglish: 'Accountant' },
  { id: 'FOS', en: 'FOS (own data only)', hinglish: 'FOS (सिर्फ़ अपना डेटा)' }
];

export const CustomReportBuilder: React.FC<Props> = ({
  dataset,
  lang,
  companyName,
  darkMode,
  initialDraft,
  historyWindowDays = 90,
  hasOlderHistory = false,
  onLoadOlderHistory,
  onSaveReport,
  onDeleteReport,
  onBack,
  onNavigateTab,
  onNotify
}) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const [draft, setDraft] = useState<CustomReportDefinition>(initialDraft);
  const [step, setStep] = useState<BuilderStep>('DATA');
  const [isPhoneViewport, setIsPhoneViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [phoneSimpleMode, setPhoneSimpleMode] = useState<boolean>(true);
  const [phoneStep, setPhoneStep] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsPhoneViewport(window.innerWidth < 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showPhoneWizard = isPhoneViewport && phoneSimpleMode;
  const [activeChartIdx, setActiveChartIdx] = useState<number>(0);
  const [drillKey, setDrillKey] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState<'pdf' | 'wa' | null>(null);

  // Formula builder pickers (zero code typing!)
  const [formulaLabel, setFormulaLabel] = useState('Achievement %');
  const [formulaPreset, setFormulaPreset] = useState<CustomFormulaPreset>('RATIO_PCT');
  const [formulaFieldA, setFormulaFieldA] = useState('');
  const [formulaFieldB, setFormulaFieldB] = useState('');

  const mainSvgRef = useRef<SVGSVGElement>(null);
  const secondSvgRef = useRef<SVGSVGElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const permittedSources = useMemo(() => getPermittedSourcesForUser(dataset.user), [dataset.user]);
  const permittedCols = useMemo(
    () => getPermittedColumnsForSource(draft.source, dataset.user),
    [draft.source, dataset.user]
  );
  const groupableCols = useMemo(() => permittedCols.filter((c) => c.groupable), [permittedCols]);
  const numericCols = useMemo(() => permittedCols.filter((c) => c.aggregatable), [permittedCols]);
  const filterOptions = useMemo(() => getReportFilterOptions(dataset), [dataset]);

  const execution = useMemo(
    () => executeCustomReport(draft, dataset, lang),
    [draft, dataset, lang]
  );

  const activeChart = draft.charts[activeChartIdx] ?? draft.charts[0];
  const cardCls = darkMode
    ? 'border-slate-800 bg-slate-900 text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const inputCls = darkMode
    ? 'border-slate-700 bg-slate-800 text-white'
    : 'border-slate-200 bg-white text-slate-900';

  const handleSourceChange = (nextSource: CustomReportDataSource) => {
    const fresh = createBlankCustomReport(dataset.user, nextSource);
    setDraft((prev) => ({
      ...fresh,
      id: prev.id,
      name: prev.name,
      description: prev.description,
      allowedRoles: prev.allowedRoles,
      pinnedToHome: prev.pinnedToHome,
      addedToMorningBrief: prev.addedToMorningBrief,
      reminder: prev.reminder
    }));
    setActiveChartIdx(0);
    setDrillKey(null);
  };

  const handleLoadTemplate = (templateId: ReportId) => {
    const found = REPORT_CATALOG.find((r) => r.id === templateId);
    if (!found) return;
    const tpl = createCustomReportFromTemplate(
      templateId,
      isHi ? found.titleHinglish : found.titleEn,
      dataset.user
    );
    setDraft((prev) => ({ ...tpl, id: prev.id }));
    setActiveChartIdx(0);
    setDrillKey(null);
    onNotify(biText(lang, `Loaded template: ${found.titleEn}`, `टेम्पलेट लोड हुआ: ${found.titleHinglish}`));
  };

  const toggleColumn = (key: string) => {
    setDraft((prev) => {
      const exists = prev.selectedColumns.includes(key);
      const next = exists
        ? prev.selectedColumns.filter((k) => k !== key)
        : [...prev.selectedColumns, key];
      return { ...prev, selectedColumns: next.length > 0 ? next : prev.selectedColumns };
    });
  };

  const handleAddCalculatedColumn = () => {
    const chosenA = formulaFieldA || numericCols[0]?.key || draft.metricField;
    const chosenB = formulaFieldB || numericCols[1]?.key || '__COUNT__';
    const presetMeta = FORMULA_PRESETS.find((p) => p.preset === formulaPreset);
    const col: CustomCalculatedColumn = {
      id: generateDocumentId('calc'),
      label: formulaLabel.trim() || (presetMeta ? biText(lang, presetMeta.labelEn, presetMeta.labelHinglish) : 'Calculated'),
      preset: formulaPreset,
      fieldA: chosenA,
      fieldB: chosenB,
      format: presetMeta?.format ?? 'NUMBER',
      requiresCostPermission: Boolean(presetMeta?.requiresCostPermission)
    };
    setDraft((prev) => ({
      ...prev,
      calculatedColumns: [...prev.calculatedColumns.slice(0, 4), col]
    }));
    onNotify(biText(lang, `Added formula column "${col.label}".`, `फ़ॉर्मूला कॉलम "${col.label}" जुड़ गया।`));
  };

  const updateActiveChart = (patch: Partial<CustomChartConfig>) => {
    setDraft((prev) => ({
      ...prev,
      charts: prev.charts.map((c, idx) => (idx === activeChartIdx ? { ...c, ...patch } : c))
    }));
  };

  const handleAddMiniDashboardChart = () => {
    if (draft.charts.length >= 3) return;
    const nextIdx = draft.charts.length;
    const nextType: CustomChartViewType = nextIdx === 1 ? 'donut' : 'line';
    const nextChart: CustomChartConfig = {
      id: `chart-${nextIdx + 1}`,
      title: `${draft.name || DATA_SOURCE_SCHEMAS[draft.source].labelEn} #${nextIdx + 1}`,
      type: nextType,
      metricField: draft.metricField,
      showValues: true,
      topN: 10,
      comparePreviousPeriod: false,
      colorTheme: nextIdx === 1 ? 'EMERALD' : 'AMBER'
    };
    setDraft((prev) => ({ ...prev, charts: [...prev.charts, nextChart] }));
    setActiveChartIdx(nextIdx);
  };

  const handleRemoveChart = (idx: number) => {
    if (draft.charts.length <= 1) return;
    setDraft((prev) => ({ ...prev, charts: prev.charts.filter((_, i) => i !== idx) }));
    setActiveChartIdx((prev) => Math.max(0, prev - 1));
  };

  const finalizeAndSave = (asCopy: boolean) => {
    const cleanName = draft.name.trim() || `${biText(lang, DATA_SOURCE_SCHEMAS[draft.source].labelEn, DATA_SOURCE_SCHEMAS[draft.source].labelHinglish)} Report`;
    const schema = DATA_SOURCE_SCHEMAS[draft.source];
    const hasCost =
      Boolean(schema.requiresCostPermission) ||
      draft.selectedColumns.some((k) => schema.columns.find((c) => c.key === k)?.isCostOrMargin) ||
      draft.calculatedColumns.some((cc) => cc.requiresCostPermission || cc.preset === 'MARGIN_PCT');
    const safeRoles = hasCost
      ? draft.allowedRoles.filter((r) => r !== 'FOS')
      : draft.allowedRoles;

    const nowIso = new Date().toISOString();
    const toSave: CustomReportDefinition = {
      ...draft,
      id: asCopy ? generateDocumentId('crpt') : draft.id,
      name: asCopy ? `${cleanName} (Copy)` : cleanName,
      containsCostOrMargin: hasCost,
      allowedRoles: safeRoles.length > 0 ? safeRoles : ['OWNER'],
      updatedAt: nowIso,
      ...(asCopy ? { createdAt: nowIso } : {})
    };
    onSaveReport(toSave);
    setDraft(toSave);
    onNotify(
      asCopy
        ? biText(lang, `Saved copy "${toSave.name}".`, `"${toSave.name}" कॉपी सेव हो गई।`)
        : biText(lang, `Saved report "${toSave.name}".`, `"${toSave.name}" सेव हो गई।`)
    );
  };

  const handleExportJsonFile = () => {
    const json = exportCustomReportJson(draft);
    const fn = `custom-report-${(draft.name || draft.source).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fn;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(biText(lang, `Exported portable report file: ${fn}`, `रिपोर्ट फ़ाइल Export हो गई: ${fn}`));
  };

  const handleImportJsonFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importCustomReportJson(String(reader.result || ''), dataset.user, lang);
      if (!res.ok) {
        onNotify(res.error);
        return;
      }
      setDraft(res.report);
      setActiveChartIdx(0);
      onNotify(biText(lang, `Imported report "${res.report.name}" cleanly.`, `"${res.report.name}" इम्पोर्ट हो गई।`));
    };
    reader.readAsText(file);
    ev.target.value = '';
  };

  const handleExportPdf = async () => {
    setBusyExport('pdf');
    try {
      const fn = await downloadReportPdfWithChart({
        report: execution.asComputedReport,
        companyName,
        mainChartSvg: mainSvgRef.current,
        secondaryChartSvg: secondSvgRef.current
      });
      onNotify(biText(lang, `PDF with chart ready: ${fn}`, `Chart सहित PDF डाउनलोड हो गई: ${fn}`));
    } finally {
      setBusyExport(null);
    }
  };

  const handleShareWhatsApp = async () => {
    setBusyExport('wa');
    try {
      await shareReportOnWhatsAppAsImage({
        report: execution.asComputedReport,
        companyName,
        mainChartSvg: mainSvgRef.current
      });
      onNotify(biText(lang, 'Report chart image ready for WhatsApp.', 'WhatsApp के लिए रिपोर्ट इमेज तैयार है।'));
    } finally {
      setBusyExport(null);
    }
  };

  const previewRows = useMemo(() => {
    if (!drillKey || drillKey === '__others__') return execution.rows;
    const matched = execution.rows.filter((r) => r.drillKey === drillKey);
    return matched.length > 0 ? matched : execution.rows;
  }, [execution.rows, drillKey]);

  const stepTabs: Array<{ id: BuilderStep; label: string }> = [
    { id: 'DATA', label: biText(lang, '1. Data', '1. डेटा') },
    { id: 'FILTERS', label: biText(lang, '2. Filters & Group', '2. फ़िल्टर व ग्रुप') },
    { id: 'FORMULAS', label: biText(lang, '3. Formulas & Colors', '3. फ़ॉर्मूला व रंग') },
    { id: 'CHARTS', label: biText(lang, `4. Charts (${draft.charts.length}/3)`, `4. चार्ट (${draft.charts.length}/3)`) },
    { id: 'SAVE', label: biText(lang, '5. Save & Share', '5. सेव व शेयर') }
  ];

  return (
    <div data-testid="custom-report-builder" className="min-w-0 max-w-full space-y-4">
      {/* Header Bar */}
      <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-4 shadow-sm ${cardCls}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="builder-back-btn"
            onClick={onBack}
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> {biText(lang, 'Reports', 'Reports')}
          </button>
          <div>
            <h2 className="text-sm font-extrabold sm:text-base">
              {biText(lang, 'No-Code Custom Report Builder', 'No-Code कस्टम रिपोर्ट बिल्डर')}
            </h2>
            <p className="text-[11px] opacity-75">
              {biText(lang, 'Build phone-ready mini-dashboards with up to 3 charts — zero coding', 'बिना कोडिंग के 3 चार्ट वाला मिनी-डैशबोर्ड बनाएँ')}
            </p>
          </div>
        </div>

        {/* Template Picker + Import JSON */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            data-testid="builder-template-select"
            aria-label="Start from any default report template"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) handleLoadTemplate(e.target.value as ReportId);
            }}
            className={`min-h-[44px] max-w-[230px] rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
          >
            <option value="">{biText(lang, 'Start from Template (31)...', 'टेम्पलेट से शुरू करें (31)...')}</option>
            {REPORT_CATALOG.map((r) => (
              <option key={r.id} value={r.id}>
                #{r.number} {isHi ? r.titleHinglish : r.titleEn}
              </option>
            ))}
          </select>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
          <button
            type="button"
            data-testid="builder-import-json-btn"
            onClick={() => importInputRef.current?.click()}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800"
          >
            <Upload className="h-4 w-4" /> {biText(lang, 'Import JSON', 'इम्पोर्ट JSON')}
          </button>
        </div>
      </div>

      {/* Spark-Quota-Safe "Rows Scanned" + "Load Older" Bar */}
      <div
        data-testid="builder-rows-scanned-bar"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs font-semibold text-emerald-950"
      >
        <span data-testid="builder-data-covered-text" className="flex items-center gap-1.5">
          <Database className="h-4 w-4 shrink-0 text-emerald-700" />
          {biText(
            lang,
            `Data covered: ${execution.asComputedReport.dataCovered?.dateRangeLabel ?? 'Loaded range'} • ${execution.rowsScanned} of ${execution.totalSourceRows} records used (${historyWindowDays ? `last ${historyWindowDays} days loaded` : 'full history'})`,
            `कवर डेटा: ${execution.asComputedReport.dataCovered?.dateRangeLabel ?? 'लोड रेंज'} • ${execution.rowsScanned} / ${execution.totalSourceRows} records (${historyWindowDays ? `पिछले ${historyWindowDays} दिन` : 'पूरा इतिहास'})`
          )}
          {execution.fosScopedOnly && ` • ${biText(lang, 'Own FOS data only', 'सिर्फ़ अपना FOS डेटा')}`}
        </span>
        {(hasOlderHistory || historyWindowDays !== null) && onLoadOlderHistory && (
          <button
            type="button"
            data-testid="builder-load-older-btn"
            onClick={onLoadOlderHistory}
            className="min-h-[44px] rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            {biText(lang, 'Load older records', 'पुराने records लोड करें')}
          </button>
        )}
      </div>

      {/* Friendly Formula / Permission Warnings */}
      {execution.friendlyWarnings.length > 0 && (
        <div data-testid="builder-friendly-warnings" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950 space-y-1">
          {execution.friendlyWarnings.map((w, i) => (
            <p key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* Phone 3-Step Simple Wizard (<768px) vs Tablet/Desktop Advanced Editor (>=768px) */}
      {isPhoneViewport && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs">
          <span className="font-extrabold text-indigo-950">
            {showPhoneWizard
              ? biText(lang, 'Simple 3-Step Phone Builder', 'आसान 3-स्टेप फ़ोन बिल्डर')
              : biText(lang, 'Advanced Tablet Editor', 'एडवांस एडिटर')}
          </span>
          <button
            type="button"
            data-testid="builder-toggle-phone-wizard-btn"
            onClick={() => setPhoneSimpleMode((v) => !v)}
            className="min-h-[40px] rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800"
          >
            {showPhoneWizard
              ? biText(lang, 'Advanced Editor', 'एडवांस एडिटर')
              : biText(lang, '3-Step Wizard', 'आसान 3-स्टेप')}
          </button>
        </div>
      )}

      {showPhoneWizard ? (
        <div data-testid="phone-report-wizard" className="space-y-4">
          {/* 3-Step Progress Bar */}
          <div className="grid grid-cols-3 gap-1.5">
            {([
              [1, biText(lang, '1. What data?', '1. कौन सा डेटा?')],
              [2, biText(lang, '2. Columns?', '2. कौन से कॉलम?')],
              [3, biText(lang, '3. Chart?', '3. कौन सा Chart?')]
            ] as const).map(([num, label]) => (
              <button
                key={num}
                type="button"
                data-testid={`phone-wizard-step-tab-${num}`}
                onClick={() => setPhoneStep(num)}
                className={`min-h-[44px] rounded-xl border px-2 py-2 text-center text-xs font-extrabold transition ${
                  phoneStep === num
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={`rounded-2xl border p-4 shadow-sm space-y-4 ${cardCls}`}>
            {phoneStep === 1 && (
              <div data-testid="phone-wizard-step-1" className="space-y-3">
                <p className="text-sm font-extrabold">
                  {biText(lang, 'Step 1: What data do you want to see?', 'स्टेप 1: आप कौन सा डेटा देखना चाहते हैं?')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {permittedSources.map((src) => {
                    const active = draft.source === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        data-testid={`phone-wizard-source-${src.id}`}
                        onClick={() => handleSourceChange(src.id)}
                        className={`min-h-[48px] rounded-xl border-2 px-3 py-2.5 text-left text-xs font-bold transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                            : 'border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        {isHi ? src.labelHinglish : src.labelEn}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Report Name', 'रिपोर्ट का नाम')}</label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                    placeholder={biText(lang, 'e.g. Monthly Customer Sales', 'जैसे: मासिक Customer Sales')}
                    className={`w-full rounded-xl border px-3 py-2.5 text-base font-bold ${inputCls}`}
                  />
                </div>
                <button
                  type="button"
                  data-testid="phone-wizard-next-1"
                  onClick={() => setPhoneStep(2)}
                  className="min-h-[48px] w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white"
                >
                  {biText(lang, 'Next: Choose Columns →', 'आगे: कॉलम चुनें →')}
                </button>
              </div>
            )}

            {phoneStep === 2 && (
              <div data-testid="phone-wizard-step-2" className="space-y-3">
                <p className="text-sm font-extrabold">
                  {biText(lang, 'Step 2: Which columns & grouping?', 'स्टेप 2: कौन से कॉलम और ग्रुप चाहिए?')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {permittedCols.map((col) => {
                    const checked = draft.selectedColumns.includes(col.key);
                    return (
                      <button
                        key={col.key}
                        type="button"
                        data-testid={`phone-wizard-col-${col.key}`}
                        onClick={() => toggleColumn(col.key)}
                        className={`min-h-[44px] rounded-xl border-2 px-3 py-2 text-xs font-bold ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {isHi ? col.labelHinglish : col.labelEn}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Group By', 'किसके अनुसार ग्रुप करें')}</label>
                  <select
                    value={draft.groupBy1}
                    onChange={(e) => setDraft((p) => ({ ...p, groupBy1: e.target.value }))}
                    className={`w-full rounded-xl border px-3 py-2.5 text-base font-bold ${inputCls}`}
                  >
                    <option value="">{biText(lang, 'No grouping (detail rows)', 'बिना ग्रुप (सभी पंक्तियाँ)')}</option>
                    {groupableCols.map((c) => (
                      <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="phone-wizard-back-2"
                    onClick={() => setPhoneStep(1)}
                    className="min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-xs font-extrabold text-slate-800"
                  >
                    {biText(lang, '← Back', '← वापस')}
                  </button>
                  <button
                    type="button"
                    data-testid="phone-wizard-next-2"
                    onClick={() => setPhoneStep(3)}
                    className="min-h-[48px] rounded-xl bg-indigo-600 px-4 py-3 text-xs font-extrabold text-white"
                  >
                    {biText(lang, 'Next: Pick Chart →', 'आगे: Chart चुनें →')}
                  </button>
                </div>
              </div>
            )}

            {phoneStep === 3 && (
              <div data-testid="phone-wizard-step-3" className="space-y-3">
                <p className="text-sm font-extrabold">
                  {biText(lang, 'Step 3: Which chart & save?', 'स्टेप 3: कौन सा Chart चुनें और सेव करें?')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['bar', biText(lang, 'Bar Chart', 'Bar Chart')],
                    ['horizontal_bar', biText(lang, 'Ranked Bars', 'रैंक बार')],
                    ['line', biText(lang, 'Trend Line', 'ट्रेंड लाइन')],
                    ['donut', biText(lang, 'Donut Share', 'डोनट चार्ट')],
                    ['table', biText(lang, 'Table Only', 'सिर्फ़ टेबल')]
                  ] as const).map(([ctype, clabel]) => {
                    const selected = activeChart.type === ctype;
                    return (
                      <button
                        key={ctype}
                        type="button"
                        data-testid={`phone-wizard-chart-${ctype}`}
                        onClick={() => setDraft((p) => ({ ...p, charts: p.charts.map((ch, idx) => (idx === 0 ? { ...ch, type: ctype } : ch)) }))}
                        className={`min-h-[48px] rounded-xl border-2 px-3 py-2.5 text-xs font-bold ${
                          selected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        {clabel}
                      </button>
                    );
                  })}
                </div>
                {numericCols.length > 0 && (
                  <div>
                    <label className="mb-1 block text-xs font-bold">{biText(lang, 'Value / Metric', 'कौन सी रकम / संख्या दिखाएँ')}</label>
                    <select
                      value={draft.metricField}
                      onChange={(e) => {
                        const mf = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          metricField: mf,
                          charts: p.charts.map((ch, idx) => (idx === 0 ? { ...ch, metricField: mf } : ch))
                        }));
                      }}
                      className={`w-full rounded-xl border px-3 py-2.5 text-base font-bold ${inputCls}`}
                    >
                      {numericCols.map((c) => (
                        <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="phone-wizard-back-3"
                    onClick={() => setPhoneStep(2)}
                    className="min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-xs font-extrabold text-slate-800"
                  >
                    {biText(lang, '← Back', '← वापस')}
                  </button>
                  <button
                    type="button"
                    data-testid="phone-wizard-save-btn"
                    onClick={() => finalizeAndSave(false)}
                    className="min-h-[48px] rounded-xl bg-emerald-600 px-4 py-3 text-xs font-extrabold text-white"
                  >
                    {biText(lang, 'Save Report', 'Report सेव करें')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Preview on Phone Wizard */}
          <div data-testid="builder-live-preview" className={`rounded-2xl border p-4 shadow-sm space-y-3 ${cardCls}`}>
            <p className="text-xs font-extrabold text-indigo-700">
              {biText(lang, 'Live Preview', 'लाइव प्रीव्यू')} ({execution.rows.length} {biText(lang, 'rows', 'पंक्तियाँ')})
            </p>
            {execution.charts[0] && execution.charts[0].config.type !== 'table' && (
              <ReportChartRenderer
                spec={execution.charts[0].spec}
                lang={lang}
                darkMode={darkMode}
                activeDrillKey={drillKey}
                onSelectDrill={(k) => setDrillKey((cur) => (cur === k ? null : k))}
                emptyStateMessage={execution.asComputedReport.emptyStateMessage}
                emptyStateActionLabel={execution.asComputedReport.emptyStateActionLabel}
                onEmptyAction={() => onNavigateTab('dashboard')}
                svgRef={mainSvgRef}
              />
            )}
          </div>
        </div>
      ) : (
      <>
      {/* 5 Phone-First Step Pills */}
      <div className="flex flex-wrap gap-1.5">
        {stepTabs.map((st) => (
          <button
            key={st.id}
            type="button"
            data-testid={`builder-step-${st.id}`}
            onClick={() => setStep(st.id)}
            className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              step === st.id
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                : darkMode
                  ? 'border-slate-700 bg-slate-900 text-slate-200'
                  : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Responsive Split: Left = Builder Controls, Right = Live Preview */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN: STEP CONTROLS */}
        <div className={`rounded-2xl border p-4 shadow-sm space-y-4 lg:col-span-5 ${cardCls}`}>
          {/* STEP 1: DATA SOURCE & COLUMNS */}
          {step === 'DATA' && (
            <div data-testid="builder-panel-DATA" className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold">{biText(lang, 'Report Name', 'रिपोर्ट का नाम')}</label>
                <input
                  type="text"
                  data-testid="builder-name-input"
                  aria-label="Custom Report Name"
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  placeholder={biText(lang, 'e.g. Monthly FOS Sales vs Target', 'जैसे: महीने की FOS Sales बनाम Target')}
                  className={`w-full rounded-xl border px-3 py-2.5 text-base font-semibold ${inputCls}`}
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold">{biText(lang, '1. Choose Data Source (8 Sources)', '1. डेटा स्रोत चुनें (8 विकल्प)')}</p>
                <div className="grid grid-cols-2 gap-2">
                  {permittedSources.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      data-testid={`builder-source-${src.id}`}
                      onClick={() => handleSourceChange(src.id)}
                      className={`min-h-[46px] rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                        draft.source === src.id
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : darkMode
                            ? 'border-slate-700 bg-slate-800 text-slate-100'
                            : 'border-slate-200 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {isHi ? src.labelHinglish : src.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold">{biText(lang, '2. Tick Columns to Include', '2. कॉलम चुनें (Tick करें)')}</p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {permittedCols.map((col) => {
                    const checked = draft.selectedColumns.includes(col.key);
                    return (
                      <label
                        key={col.key}
                        className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          checked
                            ? 'border-indigo-400 bg-indigo-50/70 text-indigo-950'
                            : darkMode
                              ? 'border-slate-700 bg-slate-800 text-slate-200'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          data-testid={`builder-col-${col.key}`}
                          checked={checked}
                          onChange={() => toggleColumn(col.key)}
                          className="h-4 w-4 accent-indigo-600"
                        />
                        <span className="truncate">{isHi ? col.labelHinglish : col.labelEn}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: FILTERS, 2-LEVEL GROUPING, TOTALS & SORT */}
          {step === 'FILTERS' && (
            <div data-testid="builder-panel-FILTERS" className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'From Date', 'शुरू तारीख')}</label>
                  <input
                    type="date"
                    data-testid="builder-filter-from"
                    value={draft.filters.fromDate}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, fromDate: e.target.value } }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'To Date', 'आखिरी तारीख')}</label>
                  <input
                    type="date"
                    data-testid="builder-filter-to"
                    value={draft.filters.toDate}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, toDate: e.target.value } }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">FOS</label>
                  <select
                    data-testid="builder-filter-fos"
                    value={draft.filters.fosUid}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, fosUid: e.target.value } }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="ALL">{biText(lang, 'All FOS', 'सभी FOS')}</option>
                    {filterOptions.fosOptions.map((o) => (
                      <option key={o.uid} value={o.uid}>{o.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Beat</label>
                  <select
                    data-testid="builder-filter-beat"
                    value={draft.filters.beatId}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, beatId: e.target.value } }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="ALL">{biText(lang, 'All Beats', 'सभी Beats')}</option>
                    {filterOptions.beatOptions.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Retailer', 'ग्राहक')}</label>
                  <select
                    data-testid="builder-filter-retailer"
                    value={draft.filters.retailerId}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, retailerId: e.target.value } }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="ALL">{biText(lang, 'All Retailers', 'सभी ग्राहक')}</option>
                    {dataset.retailers.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Product', 'आइटम')}</label>
                  <select
                    data-testid="builder-filter-product"
                    value={draft.filters.productId}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, productId: e.target.value } }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="ALL">{biText(lang, 'All Products', 'सभी आइटम')}</option>
                    {dataset.products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Status', 'स्थिति')}</label>
                  <input
                    type="text"
                    data-testid="builder-filter-status"
                    value={draft.filters.status === 'ALL' ? '' : draft.filters.status}
                    onChange={(e) => setDraft((p) => ({ ...p, filters: { ...p.filters, status: e.target.value.trim() || 'ALL' } }))}
                    placeholder="ALL"
                    className={`w-full rounded-xl border px-2.5 py-2 text-base ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Min ₹', 'न्यूनतम ₹')}</label>
                  <NumericInput
                    min={0}
                    value={draft.filters.minAmount ?? 0}
                    onChange={(v) => setDraft((p) => ({ ...p, filters: { ...p.filters, minAmount: v > 0 ? v : undefined } }))}
                    className={`w-full rounded-xl border px-2.5 py-2 text-base font-bold ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Max ₹', 'अधिकतम ₹')}</label>
                  <NumericInput
                    min={0}
                    value={draft.filters.maxAmount ?? 0}
                    onChange={(v) => setDraft((p) => ({ ...p, filters: { ...p.filters, maxAmount: v > 0 ? v : undefined } }))}
                    className={`w-full rounded-xl border px-2.5 py-2 text-base font-bold ${inputCls}`}
                  />
                </div>
              </div>

              <hr className="border-slate-200" />

              {/* Group By (Up to 2 Fields) + Totals + Sort */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Group By (Level 1)', 'ग्रुप करें (पहला)')}</label>
                  <select
                    data-testid="builder-groupby-1"
                    value={draft.groupBy1}
                    onChange={(e) => setDraft((p) => ({ ...p, groupBy1: e.target.value }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="">{biText(lang, 'No Grouping (Detail Rows)', 'बिना ग्रुप (सभी लाइन)')}</option>
                    {groupableCols.map((c) => (
                      <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Then Group By (Level 2)', 'फिर ग्रुप करें (दूसरा)')}</label>
                  <select
                    data-testid="builder-groupby-2"
                    value={draft.groupBy2}
                    onChange={(e) => setDraft((p) => ({ ...p, groupBy2: e.target.value }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="">{biText(lang, 'None', 'कोई नहीं')}</option>
                    {groupableCols
                      .filter((c) => c.key !== draft.groupBy1)
                      .map((c) => (
                        <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Measure Field', 'किस कॉलम का टोटल')}</label>
                  <select
                    data-testid="builder-metric-field"
                    value={draft.metricField}
                    onChange={(e) => setDraft((p) => ({ ...p, metricField: e.target.value }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    {numericCols.map((c) => (
                      <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Total Type', 'टोटल प्रकार')}</label>
                  <select
                    data-testid="builder-aggregate"
                    value={draft.aggregate}
                    onChange={(e) => setDraft((p) => ({ ...p, aggregate: e.target.value as CustomReportAggregate }))}
                    className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                  >
                    <option value="SUM">{biText(lang, 'Sum (Total)', 'जोड़ (Sum)')}</option>
                    <option value="COUNT">{biText(lang, 'Count', 'गिनती (Count)')}</option>
                    <option value="AVG">{biText(lang, 'Average', 'औसत (Average)')}</option>
                    <option value="PCT_OF_TOTAL">{biText(lang, '% of Total', 'कुल का %')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">{biText(lang, 'Sort Order', 'क्रम (Sort)')}</label>
                <select
                  data-testid="builder-sort"
                  value={draft.sortBy}
                  onChange={(e) => setDraft((p) => ({ ...p, sortBy: e.target.value as ReportSortOrder }))}
                  className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                >
                  <option value="VALUE_DESC">{biText(lang, 'Highest First', 'सबसे ज़्यादा पहले')}</option>
                  <option value="VALUE_ASC">{biText(lang, 'Lowest First', 'सबसे कम पहले')}</option>
                  <option value="LABEL_ASC">{biText(lang, 'Name A–Z', 'नाम A–Z')}</option>
                </select>
              </div>
            </div>
          )}

          {/* STEP 3: MENU-PICKED CALCULATED COLUMNS & CONDITIONAL COLOURS */}
          {step === 'FORMULAS' && (
            <div data-testid="builder-panel-FORMULAS" className="space-y-4">
              <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
                <p className="text-xs font-extrabold text-indigo-950">
                  {biText(lang, 'Add Calculated Column (Pick from Menu — No Code)', 'कैलकुलेटेड कॉलम जोड़ें (मेनू से चुनें — बिना कोडिंग)')}
                </p>
                <input
                  type="text"
                  data-testid="formula-label-input"
                  aria-label="Calculated Column Name"
                  value={formulaLabel}
                  onChange={(e) => setFormulaLabel(e.target.value)}
                  placeholder={biText(lang, 'Column Name (e.g. Achievement %)', 'कॉलम नाम (जैसे: Achievement %)')}
                  className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                />
                <select
                  data-testid="formula-preset-select"
                  value={formulaPreset}
                  onChange={(e) => setFormulaPreset(e.target.value as CustomFormulaPreset)}
                  className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                >
                  {FORMULA_PRESETS.filter((fp) => !fp.requiresCostPermission || permittedCols.some((c) => c.isCostOrMargin)).map((fp) => (
                    <option key={fp.preset} value={fp.preset}>
                      {isHi ? fp.labelHinglish : fp.labelEn}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold">Field A</label>
                    <select
                      data-testid="formula-field-a"
                      value={formulaFieldA || numericCols[0]?.key || ''}
                      onChange={(e) => setFormulaFieldA(e.target.value)}
                      className={`w-full rounded-xl border px-2.5 py-2 text-base ${inputCls}`}
                    >
                      {numericCols.map((c) => (
                        <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold">Field B</label>
                    <select
                      data-testid="formula-field-b"
                      value={formulaFieldB || numericCols[1]?.key || '__COUNT__'}
                      onChange={(e) => setFormulaFieldB(e.target.value)}
                      className={`w-full rounded-xl border px-2.5 py-2 text-base ${inputCls}`}
                    >
                      {numericCols.map((c) => (
                        <option key={c.key} value={c.key}>{isHi ? c.labelHinglish : c.labelEn}</option>
                      ))}
                      <option value="__COUNT__">{biText(lang, 'Row Count', 'कुल गिनती')}</option>
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="add-formula-col-btn"
                  onClick={handleAddCalculatedColumn}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white"
                >
                  <Plus className="h-4 w-4" /> {biText(lang, 'Add Formula Column', 'फ़ॉर्मूला कॉलम जोड़ें')}
                </button>
              </div>

              {draft.calculatedColumns.length > 0 && (
                <div className="space-y-1.5">
                  {draft.calculatedColumns.map((cc) => (
                    <div key={cc.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <span className="font-bold text-slate-800">{cc.label} ({cc.preset})</span>
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, calculatedColumns: p.calculatedColumns.filter((x) => x.id !== cc.id) }))}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Conditional Colours (Red < 80%, Amber 80-100%, Green > 100%) */}
              <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-extrabold text-emerald-950">
                  <input
                    type="checkbox"
                    data-testid="cond-color-toggle"
                    checked={draft.conditionalColors.enabled}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        conditionalColors: { ...p.conditionalColors, enabled: e.target.checked }
                      }))
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  {biText(lang, 'Conditional Colours (Red <80%, Amber 80–100%, Green >100%)', 'रंग नियम (80% से कम लाल, 80–100% पीला, 100%+ हरा)')}
                </label>

                {draft.conditionalColors.enabled && (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">{biText(lang, 'Target Value', 'Target मान')}</label>
                      <NumericInput
                        min={1}
                        value={draft.conditionalColors.targetValue}
                        onChange={(v) => setDraft((p) => ({ ...p, conditionalColors: { ...p.conditionalColors, targetValue: v } }))}
                        className={`w-full rounded-xl border px-2.5 py-2 text-base font-bold ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">{biText(lang, 'Red Below %', 'लाल सीमा %')}</label>
                      <NumericInput
                        min={1}
                        max={100}
                        value={draft.conditionalColors.redBelowPct}
                        onChange={(v) => setDraft((p) => ({ ...p, conditionalColors: { ...p.conditionalColors, redBelowPct: v } }))}
                        className={`w-full rounded-xl border px-2.5 py-2 text-base font-bold ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">{biText(lang, 'Green Above %', 'हरा सीमा %')}</label>
                      <NumericInput
                        min={1}
                        max={200}
                        value={draft.conditionalColors.greenAbovePct}
                        onChange={(v) => setDraft((p) => ({ ...p, conditionalColors: { ...p.conditionalColors, greenAbovePct: v } }))}
                        className={`w-full rounded-xl border px-2.5 py-2 text-base font-bold ${inputCls}`}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: SMART SUGGESTED CHARTS + UP TO 3 MINI-DASHBOARD CHARTS */}
          {step === 'CHARTS' && activeChart && (
            <div data-testid="builder-panel-CHARTS" className="space-y-4">
              {/* Mini-Dashboard Chart Slots (up to 3) */}
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.charts.map((c, idx) => (
                  <div key={c.id} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`builder-chart-slot-${idx}`}
                      onClick={() => setActiveChartIdx(idx)}
                      className={`min-h-[42px] rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        activeChartIdx === idx
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {biText(lang, `Chart ${idx + 1}`, `चार्ट ${idx + 1}`)}
                    </button>
                    {draft.charts.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove Chart ${idx + 1}`}
                        onClick={() => handleRemoveChart(idx)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {draft.charts.length < 3 && (
                  <button
                    type="button"
                    data-testid="builder-add-chart-btn"
                    onClick={handleAddMiniDashboardChart}
                    className="flex min-h-[42px] items-center gap-1 rounded-xl border border-dashed border-indigo-400 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800"
                  >
                    <Plus className="h-3.5 w-3.5" /> {biText(lang, 'Add Chart', 'चार्ट जोड़ें')}
                  </button>
                )}
              </div>

              {/* 3 Small Visual "Suggested Charts" Previews */}
              <div data-testid="builder-suggested-charts" className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-700">
                  <Sparkles className="h-4 w-4" />
                  {biText(lang, 'Suggested Charts (Tap any preview)', 'सुझाए गए चार्ट (प्रीव्यू पर tap करें)')}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {execution.suggestions.map((sugg, sIdx) => (
                    <button
                      key={sugg.type}
                      type="button"
                      data-testid={`suggested-chart-card-${sIdx}`}
                      onClick={() => updateActiveChart({ type: sugg.type })}
                      className={`flex flex-col items-start rounded-xl border-2 p-2 text-left transition ${
                        activeChart.type === sugg.type
                          ? 'border-indigo-600 bg-indigo-50/70'
                          : 'border-slate-200 bg-slate-50 hover:border-indigo-300'
                      }`}
                    >
                      <span className="text-[11px] font-extrabold text-indigo-900">
                        {isHi ? sugg.reasonHinglish : sugg.reasonEn}
                      </span>
                      <div className="pointer-events-none mt-1 w-full overflow-hidden rounded-lg opacity-90">
                        <ReportChartRenderer
                          spec={{ ...sugg.previewSpec, title: '', showValues: false }}
                          lang={lang}
                          darkMode={false}
                          compact
                          activeDrillKey={null}
                          onSelectDrill={() => {}}
                          emptyStateMessage={biText(lang, 'Preview', 'प्रीव्यू')}
                          emptyStateActionLabel=""
                          onEmptyAction={() => {}}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Manual Switcher: Bar, Horizontal Bar, Line, Donut, Progress Bar, Table */}
              <div className="space-y-1.5">
                <p className="text-xs font-bold">{biText(lang, 'Chart / View Type', 'चार्ट का प्रकार')}</p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {CHART_TYPE_CHOICES.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      data-testid={`builder-chart-type-${ch.id}`}
                      onClick={() => updateActiveChart({ type: ch.id })}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold ${
                        activeChart.type === ch.id
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {isHi ? ch.hinglish : ch.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Chart Options: Title, Show Values, Top N + Others, Compare Previous, Target Line, Color Theme */}
              <div className="space-y-2.5">
                <input
                  type="text"
                  data-testid="builder-chart-title-input"
                  value={activeChart.title}
                  onChange={(e) => updateActiveChart({ title: e.target.value })}
                  placeholder={biText(lang, 'Chart Title', 'चार्ट शीर्षक')}
                  className={`w-full rounded-xl border px-3 py-2 text-base ${inputCls}`}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      data-testid="builder-show-values-toggle"
                      checked={activeChart.showValues}
                      onChange={(e) => updateActiveChart({ showValues: e.target.checked })}
                      className="h-4 w-4 accent-indigo-600"
                    />
                    {biText(lang, 'Show Values', 'मान दिखाएँ')}
                  </label>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      data-testid="builder-compare-prev-toggle"
                      checked={activeChart.comparePreviousPeriod}
                      onChange={(e) => updateActiveChart({ comparePreviousPeriod: e.target.checked })}
                      className="h-4 w-4 accent-indigo-600"
                    />
                    {biText(lang, 'Compare Prev Period', 'पिछली अवधि से तुलना')}
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold">{biText(lang, 'Top N + Others', 'Top N + अन्य')}</label>
                    <NumericInput
                      min={3}
                      max={20}
                      value={activeChart.topN}
                      onChange={(v) => updateActiveChart({ topN: Math.max(3, Math.min(20, v)) })}
                      className={`w-full rounded-xl border px-3 py-2 text-base font-bold ${inputCls}`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">{biText(lang, 'Target Line (Optional)', 'Target रेखा (Optional)')}</label>
                    <NumericInput
                      min={0}
                      value={activeChart.targetLineValue ?? 0}
                      onChange={(v) => updateActiveChart({ targetLineValue: v > 0 ? v : undefined })}
                      className={`w-full rounded-xl border px-3 py-2 text-base font-bold ${inputCls}`}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold">{biText(lang, 'Colour Theme', 'रंग थीम')}</label>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_THEMES.map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        data-testid={`builder-theme-${th.id}`}
                        onClick={() => updateActiveChart({ colorTheme: th.id as CustomChartColorTheme })}
                        className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                          activeChart.colorTheme === th.id
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: th.swatch }} />
                        {isHi ? th.labelHinglish : th.labelEn}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: ROLE ACCESS, PIN TO HOME, MORNING BRIEF, REMINDERS & SAVE/SHARE */}
          {step === 'SAVE' && (
            <div data-testid="builder-panel-SAVE" className="space-y-4">
              {/* Role Access */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <Shield className="h-4 w-4 text-indigo-600" />
                  {biText(lang, 'Who Can View This Report?', 'यह रिपोर्ट कौन देख सकता है?')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {AUDIENCE_ROLES.map((r) => {
                    const checked = draft.allowedRoles.includes(r.id);
                    const costBlocksFos =
                      r.id === 'FOS' &&
                      (draft.source === 'PURCHASES' ||
                        draft.selectedColumns.some((k) => DATA_SOURCE_SCHEMAS[draft.source].columns.find((c) => c.key === k)?.isCostOrMargin) ||
                        draft.calculatedColumns.some((cc) => cc.requiresCostPermission || cc.preset === 'MARGIN_PCT'));
                    return (
                      <label
                        key={r.id}
                        className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                          costBlocksFos
                            ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                            : checked
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                              : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          data-testid={`builder-role-${r.id}`}
                          disabled={costBlocksFos}
                          checked={!costBlocksFos && checked}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              allowedRoles: e.target.checked
                                ? Array.from(new Set([...p.allowedRoles, r.id]))
                                : p.allowedRoles.filter((x) => x !== r.id)
                            }))
                          }
                          className="h-4 w-4 accent-indigo-600"
                        />
                        <span>{isHi ? r.hinglish : r.en}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Pin to Home & Add to Morning Brief */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs font-bold text-indigo-950">
                  <input
                    type="checkbox"
                    data-testid="builder-pin-home-toggle"
                    checked={Boolean(draft.pinnedToHome)}
                    onChange={(e) => setDraft((p) => ({ ...p, pinnedToHome: e.target.checked }))}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  <Home className="h-4 w-4 text-indigo-600" />
                  {biText(lang, 'Pin to Home Dashboard', 'Home पर पिन करें')}
                </label>
                <label className="flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs font-bold text-amber-950">
                  <input
                    type="checkbox"
                    data-testid="builder-morning-brief-toggle"
                    checked={Boolean(draft.addedToMorningBrief)}
                    onChange={(e) => setDraft((p) => ({ ...p, addedToMorningBrief: e.target.checked }))}
                    className="h-4 w-4 accent-amber-600"
                  />
                  <Sun className="h-4 w-4 text-amber-600" />
                  {biText(lang, 'Add to Morning Brief', 'Morning Brief में जोड़ें')}
                </label>
              </div>

              {/* In-App Reminder (Daily / Weekly — zero email service!) */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-900">
                  <input
                    type="checkbox"
                    data-testid="builder-reminder-toggle"
                    checked={Boolean(draft.reminder?.enabled)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        reminder: {
                          enabled: e.target.checked,
                          frequency: p.reminder?.frequency ?? 'WEEKLY',
                          weekday: p.reminder?.weekday ?? 'MON',
                          timeHHMM: p.reminder?.timeHHMM ?? '09:00'
                        }
                      }))
                    }
                    className="h-4 w-4 accent-indigo-600"
                  />
                  <Bell className="h-4 w-4 text-indigo-600" />
                  {biText(lang, 'In-App Reminder to Open Report', 'ऐप में रिपोर्ट रिमाइंडर सेट करें')}
                </label>
                {draft.reminder?.enabled && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      data-testid="builder-reminder-freq"
                      value={draft.reminder.frequency}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          reminder: { ...(p.reminder!), frequency: e.target.value as 'DAILY' | 'WEEKLY' }
                        }))
                      }
                      className={`rounded-xl border px-3 py-2 text-base ${inputCls}`}
                    >
                      <option value="DAILY">{biText(lang, 'Daily', 'रोज़ाना (Daily)')}</option>
                      <option value="WEEKLY">{biText(lang, 'Weekly', 'साप्ताहिक (Weekly)')}</option>
                    </select>
                    {draft.reminder.frequency === 'WEEKLY' && (
                      <select
                        data-testid="builder-reminder-day"
                        value={draft.reminder.weekday ?? 'MON'}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            reminder: { ...(p.reminder!), weekday: e.target.value as BeatDayOfWeek }
                          }))
                        }
                        className={`rounded-xl border px-3 py-2 text-base ${inputCls}`}
                      >
                        {BEAT_DAYS.map((d) => (
                          <option key={d.code} value={d.code}>{pickLabel(lang, d)}</option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {/* Save / Save as Copy / Export / Share Actions */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  data-testid="builder-save-btn"
                  onClick={() => finalizeAndSave(false)}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white hover:bg-indigo-700"
                >
                  <Save className="h-4 w-4" /> {biText(lang, 'Save Report', 'रिपोर्ट सेव करें')}
                </button>
                <button
                  type="button"
                  data-testid="builder-save-copy-btn"
                  onClick={() => finalizeAndSave(true)}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-indigo-600 bg-white px-4 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50"
                >
                  <Copy className="h-4 w-4" /> {biText(lang, 'Save as Copy', 'कॉपी सेव करें')}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="builder-export-json-btn"
                  onClick={handleExportJsonFile}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                >
                  <Download className="h-4 w-4" /> {biText(lang, 'Share JSON File', 'JSON फ़ाइल शेयर')}
                </button>
                <button
                  type="button"
                  data-testid="builder-export-csv-btn"
                  onClick={() => triggerReportCsvDownload(execution.asComputedReport)}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                >
                  <Download className="h-4 w-4" /> CSV
                </button>
                <button
                  type="button"
                  data-testid="builder-export-pdf-btn"
                  disabled={busyExport !== null}
                  onClick={() => void handleExportPdf()}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white"
                >
                  <FileText className="h-4 w-4" /> PDF
                </button>
                <button
                  type="button"
                  data-testid="builder-share-wa-btn"
                  disabled={busyExport !== null}
                  onClick={() => void handleShareWhatsApp()}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </button>
                {onDeleteReport && (
                  <button
                    type="button"
                    data-testid="builder-delete-btn"
                    onClick={() => onDeleteReport(draft)}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" /> {biText(lang, 'Delete', 'हटाएँ')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: LIVE MINI-DASHBOARD PREVIEW (UP TO 3 CHARTS + RESPONSIVE TABLE/CARDS) */}
        <div data-testid="builder-live-preview" className="min-w-0 space-y-4 lg:col-span-7">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {execution.summaryCards.map((c) => (
              <div key={c.label} className={`rounded-2xl border p-3 shadow-sm ${cardCls}`}>
                <p className="text-[11px] font-bold opacity-75">{c.label}</p>
                <p className="mt-1 truncate text-base font-extrabold">{c.value}</p>
                {c.sublabel && <p className="text-[11px] opacity-70">{c.sublabel}</p>}
              </div>
            ))}
          </div>

          {/* Live Charts (1 to 3 charts!) */}
          <div className="space-y-3">
            {execution.charts.map(({ config, spec }, idx) =>
              config.type === 'table' ? null : (
                <ReportChartRenderer
                  key={`${spec.id}-${config.type}-${config.colorTheme}`}
                  spec={spec}
                  lang={lang}
                  darkMode={darkMode}
                  compact={idx > 0}
                  activeDrillKey={drillKey}
                  onSelectDrill={(k) => setDrillKey(k)}
                  emptyStateMessage={execution.asComputedReport.emptyStateMessage}
                  emptyStateActionLabel={execution.asComputedReport.emptyStateActionLabel}
                  onEmptyAction={() => onNavigateTab('dashboard')}
                  svgRef={idx === 0 ? mainSvgRef : idx === 1 ? secondSvgRef : undefined}
                />
              )
            )}
          </div>

          {/* Live Data Preview Table (Stacked Cards on 375px Phone, Table on 768px+ Tablet) */}
          <div className={`rounded-2xl border p-4 shadow-sm space-y-2.5 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider opacity-80">
                {biText(lang, 'Live Preview Rows', 'लाइव प्रीव्यू')} ({previewRows.length})
              </h3>
              {drillKey && (
                <button
                  type="button"
                  onClick={() => setDrillKey(null)}
                  className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700"
                >
                  {biText(lang, 'Show All', 'सभी दिखाएँ')}
                </button>
              )}
            </div>

            {previewRows.length === 0 ? (
              <p className="text-xs opacity-70">{execution.asComputedReport.emptyStateMessage}</p>
            ) : (
              <>
                <div className="space-y-2 md:hidden">
                  {previewRows.slice(0, 12).map((row) => (
                    <div key={row.id} className={`rounded-xl border p-3 text-xs space-y-1 ${darkMode ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-slate-50'}`}>
                      {execution.columns.map((col) => (
                        <div key={col.key} className="flex justify-between gap-2">
                          <span className="opacity-70">{col.label}</span>
                          <span className="font-bold text-right">{row.cells[col.key] ?? '—'}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 opacity-75">
                        {execution.columns.map((col) => (
                          <th key={col.key} className={`px-2.5 py-2 font-bold ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewRows.slice(0, 20).map((row) => (
                        <tr key={row.id}>
                          {execution.columns.map((col) => (
                            <td key={col.key} className={`px-2.5 py-2 font-medium ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                              {row.cells[col.key] ?? '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
