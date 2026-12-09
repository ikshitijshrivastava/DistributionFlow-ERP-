import React, { useState } from 'react';
import { Download, RefreshCw, CheckCircle2, AlertTriangle, Database, FileCode2 } from 'lucide-react';
import {
  GSTInvoice, IntegrationLogEntry, PaymentReceipt, ProductSKU, Retailer, UserProfile
} from '../types/domain';
import {
  buildNicEInvoiceJson,
  buildSapInvoicePayload,
  DEFAULT_SAP_FIELD_MAPPINGS,
  generateTallyReceiptXml,
  generateTallySalesVoucherXml,
  validateInvoicesForErpExport
} from '../lib/erpIntegrationEngine';
import { hasPermission } from '../lib/rbac';

interface Props {
  user: UserProfile;
  companyLegalName?: string;
  companyGstin?: string;
  invoices: GSTInvoice[];
  payments: PaymentReceipt[];
  retailers: Retailer[];
  products: ProductSKU[];
  onAudit: (action: string, entityType: string, entityId: string, summary: string) => void;
  onNotify: (msg: string) => void;
}

export const ErpIntegrationPanel: React.FC<Props> = ({
  user, companyLegalName = 'Sharma Distributors', companyGstin = '29AABCU9603R1ZM', invoices, payments, retailers, products, onAudit, onNotify
}) => {
  const [logs, setLogs] = useState<IntegrationLogEntry[]>([]);

  if (!hasPermission(user, 'manage_erp_integrations')) {
    return (
      <div className="rounded-2xl bg-white p-6 text-sm text-rose-600 shadow-sm">
        Access Denied: ERP &amp; GST Integration tools require <strong>Owner / Admin</strong> or <strong>Accountant</strong> role.
      </div>
    );
  }

  const validation = validateInvoicesForErpExport(invoices, products);

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const recordLog = (
    targetSystem: IntegrationLogEntry['targetSystem'],
    direction: IntegrationLogEntry['direction'],
    recordCount: number
  ) => {
    const entry: IntegrationLogEntry = {
      id: `int-${Date.now()}`,
      targetSystem,
      direction,
      recordCount,
      status: validation.valid ? 'SUCCESS' : 'PARTIAL_ERROR',
      errors: validation.errors,
      createdAt: new Date().toISOString()
    };
    setLogs((prev) => [entry, ...prev]);
    onAudit(
      `ERP_${targetSystem}_${direction}`,
      'integration',
      entry.id,
      `Generated ${targetSystem} package for ${recordCount} record(s)`
    );
  };

  const handleTallySalesExport = () => {
    const xml = generateTallySalesVoucherXml(invoices, companyLegalName);
    downloadFile('tallyprime-sales-vouchers.xml', xml, 'application/xml;charset=utf-8;');
    recordLog('TALLY_PRIME', 'EXPORT', invoices.length);
    onNotify(`Exported ${invoices.length} GST Sales Voucher(s) in TallyPrime XML format.`);
  };

  const handleTallyReceiptExport = () => {
    const xml = generateTallyReceiptXml(payments, retailers, companyLegalName);
    downloadFile('tallyprime-receipt-vouchers.xml', xml, 'application/xml;charset=utf-8;');
    recordLog('TALLY_PRIME', 'EXPORT', payments.length);
    onNotify(`Exported ${payments.length} Receipt Voucher(s) in TallyPrime XML format.`);
  };

  const handleSapExport = (target: 'SAP_B1' | 'SAP_S4HANA') => {
    const payload = buildSapInvoicePayload(invoices, target);
    downloadFile(`${target.toLowerCase()}-staging-payload.json`, JSON.stringify(payload, null, 2), 'application/json');
    recordLog(target, 'MOCK_SYNC', invoices.length);
    onNotify(`Generated ${target} staging JSON (${invoices.length} invoices). Live push requires SAP credentials.`);
  };

  const handleNicEInvoiceExport = () => {
    const payloads = invoices.map((inv) =>
      buildNicEInvoiceJson(inv, companyGstin || '29AABCU9603R1ZM', companyLegalName)
    );
    downloadFile('nic-einvoice-v1.1-batch.json', JSON.stringify(payloads, null, 2), 'application/json');
    recordLog('NIC_EINVOICE', 'EXPORT', payloads.length);
    onNotify(`Exported ${payloads.length} NIC E-Invoice v1.1 JSON record(s) for IRP upload.`);
  };

  return (
    <div className="space-y-6">
      {/* Pre-Export Reconciliation Banner */}
      <div
        className={`flex items-start gap-3 rounded-2xl border p-4 text-xs ${
          validation.valid
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
      >
        {validation.valid ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        )}
        <div>
          <p className="font-semibold">
            {validation.valid
              ? `Reconciliation Passed: ${invoices.length} invoice(s) & ${products.length} SKU(s) validated for ERP export.`
              : `Reconciliation Warnings (${validation.errors.length})`}
          </p>
          {!validation.valid && (
            <ul className="mt-1 list-disc pl-4">
              {validation.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Integration Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        {/* TallyPrime */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FileCode2 className="h-5 w-5 text-indigo-600" /> TallyPrime XML Exchange
          </div>
          <p className="text-xs text-slate-500">
            Export GST Sales &amp; Receipt Vouchers directly importable via Gateway of Tally → Import → Vouchers.
          </p>
          <button
            onClick={handleTallySalesExport}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" /> Export Sales Vouchers (XML)
          </button>
          <button
            onClick={handleTallyReceiptExport}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Download className="h-4 w-4" /> Export Receipts (XML)
          </button>
        </div>

        {/* SAP B1 / S/4HANA */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Database className="h-5 w-5 text-emerald-600" /> SAP B1 / S/4HANA Adapter
          </div>
          <p className="text-xs text-slate-500">
            Modular staging adapter. Generates Service Layer / OData JSON payloads (live push activates with customer SAP licence).
          </p>
          <button
            onClick={() => handleSapExport('SAP_B1')}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <RefreshCw className="h-4 w-4" /> Stage SAP Business One JSON
          </button>
          <button
            onClick={() => handleSapExport('SAP_S4HANA')}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <RefreshCw className="h-4 w-4" /> Stage SAP S/4HANA OData JSON
          </button>
        </div>

        {/* NIC E-Invoice */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FileCode2 className="h-5 w-5 text-amber-600" /> NIC E-Invoice (v1.1)
          </div>
          <p className="text-xs text-slate-500">
            Generates IRP-compliant JSON for B2B GST invoices. Ready for offline IRP upload or future GSP API credentials.
          </p>
          <button
            onClick={handleNicEInvoiceExport}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 py-2.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <Download className="h-4 w-4" /> Export NIC E-Invoice JSON
          </button>
        </div>
      </div>

      {/* Configurable SAP Field Mapping Table */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <h2 className="font-semibold text-slate-900">SAP Field Mapping Configuration</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2 pr-3">DistributionFlow-ERP Field</th>
                <th className="py-2 pr-3">SAP B1 Service Layer</th>
                <th className="py-2">SAP S/4HANA OData</th>
              </tr>
            </thead>
            <tbody>
              {DEFAULT_SAP_FIELD_MAPPINGS.map((m, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-semibold">{m.entity}</td>
                  <td className="py-2 pr-3 font-mono text-indigo-700">{m.sourceField}</td>
                  <td className="py-2 pr-3 font-mono">{m.sapB1Field}</td>
                  <td className="py-2 font-mono">{m.sapS4Field}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Integration Execution Logs */}
      {logs.length > 0 && (
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-2">
          <h2 className="font-semibold text-slate-900">Recent Integration Logs</h2>
          {logs.map((l) => (
            <div key={l.id} className="flex justify-between rounded-xl border border-slate-100 p-3 text-xs">
              <span>
                <strong>{l.targetSystem}</strong> ({l.direction}) — {l.recordCount} record(s)
              </span>
              <span className="font-semibold text-emerald-700">{l.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
