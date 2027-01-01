/**
 * Format-Aware Statutory Credit Note Document Renderer (CGST Act Section 34(1) / Rule 53(1A))
 * Supports A4, A5, Thermal 80mm, Thermal 58mm
 * Bharat Enterprise Billing System
 */

import React from 'react';
import { PRINT_FORMATS, FORMAT_METADATA } from '../formats/documentPrintFormats';
import { PrintFirmHeader, PrintPartyBlock, PrintSignatoryBlock } from '../primitives/PrintPrimitives';

const formatDateIST = (dateString) => {
  if (!dateString) return '-';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
};

const formatInr = (val) => {
  const num = Number(val) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

function getCNItemName(item) {
  return (
    item.product?.productName ||
    item.productName ||
    item.product?.name ||
    item.name ||
    'Returned Product'
  );
}

function getCNItemPaidQty(item) {
  return Number(item.quantityReturned ?? item.quantity ?? 0);
}

function getCNItemFreeQty(item) {
  return Number(item.freeQuantityReturned ?? 0);
}

function getCNItemRate(item) {
  return Number(item.ratePerUnit ?? item.rate ?? 0);
}

function getCNItemDisc(item) {
  return Number(item.schemeDiscount ?? item.discountPercentage ?? 0);
}

function getCNItemGst(item) {
  return Number(item.product?.gstPercentage ?? item.gstPercentage ?? item.gstPercent ?? item.gstRate ?? 0);
}

function getCNItemTaxable(item) {
  if (item.taxableAmount != null) return Number(item.taxableAmount);
  const base = getCNItemPaidQty(item) * getCNItemRate(item);
  return base * (1 - getCNItemDisc(item) / 100);
}

function getCNItemTotal(item) {
  if (item.totalAmount != null) return Number(item.totalAmount);
  const taxable = getCNItemTaxable(item);
  const gst = getCNItemGst(item);
  return taxable * (1 + gst / 100);
}

/**
 * Standard Sheet Layout (A4 / A5)
 */
function SheetCreditNote({ creditNote, format = PRINT_FORMATS.A4, admin = null }) {
  const isIGST = Boolean(creditNote.isIGST || (Number(creditNote.totals?.totalIGST) || 0) > 0);
  const isCancelled = creditNote.status === 'CANCELLED';
  const totalIGST = Number(creditNote.totals?.totalIGST ?? creditNote.totals?.totalGST) || 0;
  const totalDiscount = Number(creditNote.totals?.totalDiscount) || 0;
  const totalTaxable = Number(creditNote.totals?.totalTaxable) || 0;
  const baseAmount = Number(creditNote.totals?.baseAmount) > 0
    ? Number(creditNote.totals.baseAmount)
    : Math.round((totalTaxable + totalDiscount) * 100) / 100;
  const roundOff = Number(creditNote.totals?.roundOff) || 0;
  const netTotal = Number(creditNote.totals?.netTotal) || 0;
  const items = Array.isArray(creditNote.items) ? creditNote.items : [];
  const hasAnyFree = items.some((it) => getCNItemFreeQty(it) > 0);

  const firm = {
    firmName: admin?.firmName || creditNote.distributor?.firmName || 'BHARAT ENTERPRISE',
    firmAddress: admin?.firmAddress || creditNote.distributor?.firmAddress || '',
    firmPhone: admin?.firmPhone || creditNote.distributor?.firmPhone || '',
    firmGSTIN: admin?.firmGSTIN || creditNote.distributor?.firmGSTIN || '',
    firmDL: admin?.firmDL || creditNote.distributor?.firmDL || ''
  };

  const meta = {
    'Credit Note No': creditNote.creditNoteNumber || '-',
    'Voucher Date': formatDateIST(creditNote.creditNoteDate || creditNote.createdAt),
    'Orig. Invoice': creditNote.invoiceNumber || '-',
    ...(creditNote.invoiceDate ? { 'Orig. Inv Date': formatDateIST(creditNote.invoiceDate) } : {}),
    ...(creditNote.financialYear ? { 'FY': creditNote.financialYear } : {})
  };

  return (
    <div
      className="invoice-copy bg-white flex flex-col text-[10px] p-4 min-h-[130mm] relative"
      style={{ width: '100%', color: '#000000', boxSizing: 'border-box', position: 'relative' }}
    >
      {isCancelled && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{ zIndex: 20 }}
        >
          <div
            className="print-watermark"
            style={{
              transform: 'rotate(-24deg)',
              fontSize: '54px',
              fontWeight: '900',
              color: '#dc2626',
              opacity: 0.2,
              border: '4px dashed rgba(220, 38, 38, 0.85)',
              borderRadius: '8px',
              padding: '6px 36px',
              letterSpacing: '0.15em',
              textTransform: 'uppercase',
              userSelect: 'none',
              lineHeight: '1'
            }}
          >
            CANCELLED
          </div>
        </div>
      )}

      {isCancelled && (
        <div
          className="mb-2 py-1 px-2 text-center font-bold uppercase tracking-widest text-[11px] border-2 border-black"
          style={{ borderStyle: 'double', color: '#000000' }}
        >
          CANCELLED VOUCHER — VOID FOR ACCOUNTING &amp; GST
        </div>
      )}

      <PrintFirmHeader
        firm={firm}
        format={format}
        documentTitle={isCancelled ? 'CREDIT NOTE (CANCELLED)' : 'CREDIT NOTE'}
        subtitle="GST Section 34(1) — Sales Return"
      />

      <PrintPartyBlock
        party={creditNote.customer}
        title="Credit Issued To"
        format={format}
        meta={meta}
      />

      {/* Return Reason & Category */}
      {(creditNote.reason || creditNote.reasonCategory) && (
        <div className="py-1 mb-1 text-[9px] border-b border-dashed border-gray-400">
          <span className="font-bold">Reason{creditNote.reasonCategory ? ` (${creditNote.reasonCategory.replace(/_/g, ' ')})` : ''}: </span>
          <span className="whitespace-pre-wrap break-words">{creditNote.reason || 'Sales return'}</span>
        </div>
      )}

      {/* Items Table */}
      <div className="flex-1 mb-1.5">
        <table
          className="print-table w-full table-fixed border-collapse"
          style={{ border: '0.5px solid black', fontSize: '8.5px' }}
        >
          <thead>
            <tr style={{ borderBottom: '0.5px solid black', background: '#f5f5f5' }}>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: '4%' }}>#</th>
              <th className="border-r border-black p-0.5 text-left font-bold" style={{ width: hasAnyFree ? '24%' : '28%' }}>Product / Batch</th>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: '8%' }}>HSN</th>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: '5%' }}>Qty</th>
              {hasAnyFree && (
                <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: '4%' }}>Fr</th>
              )}
              <th className="border-r border-black p-0.5 text-right font-bold" style={{ width: '10%' }}>Rate</th>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: '6%' }}>Disc%</th>
              <th className="border-r border-black p-0.5 text-right font-bold" style={{ width: '11%' }}>Taxable</th>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: '6%' }}>GST%</th>
              <th className="border-r border-black p-0.5 text-right font-bold" style={{ width: '10%' }}>GST</th>
              <th className="p-0.5 text-right font-bold" style={{ width: '12%' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const name = getCNItemName(item);
              const paidQty = getCNItemPaidQty(item);
              const freeQty = getCNItemFreeQty(item);
              const rate = getCNItemRate(item);
              const disc = getCNItemDisc(item);
              const gst = getCNItemGst(item);
              const taxable = getCNItemTaxable(item);
              const gstAmt = Number(item.gstAmount) || 0;
              const total = getCNItemTotal(item);
              const batchLabel = item.batchNo && item.batchNo !== 'UNNAMED' ? item.batchNo : '';
              const expLabel = item.expiryDate ? formatDateIST(item.expiryDate).slice(3) : '';

              return (
                <tr
                  key={idx}
                  style={{
                    borderBottom: idx < items.length - 1 ? '0.5px solid #ddd' : 'none',
                    pageBreakInside: 'avoid',
                    breakInside: 'avoid'
                  }}
                >
                  <td className="border-r border-black p-0.5 text-center">{idx + 1}</td>
                  <td className="border-r border-black p-0.5 break-words">
                    <span className="font-bold">{name}</span>
                    {(batchLabel || expLabel) && (
                      <span className="block text-[7.5px] text-gray-700">
                        {batchLabel ? `B:${batchLabel}` : ''}
                        {batchLabel && expLabel ? ' · ' : ''}
                        {expLabel ? `Exp:${expLabel}` : ''}
                      </span>
                    )}
                  </td>
                  <td className="border-r border-black p-0.5 text-center">{item.hsnCode || '-'}</td>
                  <td className="border-r border-black p-0.5 text-center font-bold">{paidQty}</td>
                  {hasAnyFree && (
                    <td className="border-r border-black p-0.5 text-center">{freeQty}</td>
                  )}
                  <td className="border-r border-black p-0.5 text-right">{formatInr(rate)}</td>
                  <td className="border-r border-black p-0.5 text-center">{disc > 0 ? `${disc}%` : '0%'}</td>
                  <td className="border-r border-black p-0.5 text-right">{formatInr(taxable)}</td>
                  <td className="border-r border-black p-0.5 text-center">{gst}%</td>
                  <td className="border-r border-black p-0.5 text-right">{formatInr(gstAmt)}</td>
                  <td className="p-0.5 text-right font-bold">{formatInr(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Summary & Signatory */}
      <div className="mt-auto shrink-0" style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
        <div className="grid grid-cols-2 gap-3 mb-1">
          <div className="text-[9px] space-y-1">
            {creditNote.totals?.amountInWords && (
              <div className="border-b border-dashed border-gray-400 pb-1">
                <p className="font-bold">Amount in Words:</p>
                <p className="uppercase font-semibold leading-tight">{creditNote.totals.amountInWords}</p>
              </div>
            )}
            <p>Issued under CGST Act Section 34(1) against original Tax Invoice {creditNote.invoiceNumber || '-'}.</p>
            <p className="font-medium">
              {isCancelled
                ? `Cancelled on ${formatDateIST(creditNote.cancelledAt)}${creditNote.cancelReason ? ` — ${creditNote.cancelReason}` : ''}`
                : 'Returned stock has been restored to inventory.'}
            </p>
          </div>
          <div>
            <table className="w-full text-[9.5px]">
              <tbody>
                {totalDiscount > 0 && (
                  <>
                    <tr>
                      <td className="py-0">Subtotal:</td>
                      <td className="text-right">₹{formatInr(baseAmount)}</td>
                    </tr>
                    <tr className="text-red-600">
                      <td className="py-0 text-red-600">Discount:</td>
                      <td className="text-right text-red-600">-₹{formatInr(totalDiscount)}</td>
                    </tr>
                  </>
                )}
                <tr>
                  <td className="py-0">Total Taxable:</td>
                  <td className="text-right font-semibold">₹{formatInr(totalTaxable)}</td>
                </tr>
                {isIGST ? (
                  <tr>
                    <td className="py-0">IGST:</td>
                    <td className="text-right">₹{formatInr(totalIGST)}</td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <td className="py-0">CGST:</td>
                      <td className="text-right">₹{formatInr(creditNote.totals?.totalCGST)}</td>
                    </tr>
                    <tr>
                      <td className="py-0">SGST:</td>
                      <td className="text-right">₹{formatInr(creditNote.totals?.totalSGST)}</td>
                    </tr>
                  </>
                )}
                {roundOff !== 0 && (
                  <tr>
                    <td className="py-0">Round Off:</td>
                    <td className="text-right font-mono">
                      {roundOff >= 0 ? `+₹${formatInr(roundOff)}` : `-₹${formatInr(Math.abs(roundOff))}`}
                    </td>
                  </tr>
                )}
                <tr className="border-t border-black font-bold text-[11px]">
                  <td className="py-0.5">NET CREDIT:</td>
                  <td className="text-right">₹{formatInr(netTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <PrintSignatoryBlock
          leftTitle="Customer Acknowledgement"
          rightTitle="Authorized Signatory"
          format={format}
        />
      </div>
    </div>
  );
}

/**
 * Thermal Roll Layout (80mm & 58mm) — 2-line clean stacking prevents 58mm overflow
 */
function ThermalCreditNote({ creditNote, format = PRINT_FORMATS.THERMAL_80, admin = null }) {
  const is58 = format === PRINT_FORMATS.THERMAL_58;
  const isIGST = Boolean(creditNote.isIGST || (Number(creditNote.totals?.totalIGST) || 0) > 0);
  const isCancelled = creditNote.status === 'CANCELLED';
  const totalDiscount = Number(creditNote.totals?.totalDiscount) || 0;
  const totalTaxable = Number(creditNote.totals?.totalTaxable) || 0;
  const baseAmount = Number(creditNote.totals?.baseAmount) > 0
    ? Number(creditNote.totals.baseAmount)
    : Math.round((totalTaxable + totalDiscount) * 100) / 100;
  const taxTotal = isIGST
    ? (Number(creditNote.totals?.totalIGST ?? creditNote.totals?.totalGST) || 0)
    : ((Number(creditNote.totals?.totalCGST) || 0) + (Number(creditNote.totals?.totalSGST) || 0));
  const roundOff = Number(creditNote.totals?.roundOff) || 0;
  const netTotal = Number(creditNote.totals?.netTotal) || 0;
  const items = Array.isArray(creditNote.items) ? creditNote.items : [];

  const firm = {
    firmName: admin?.firmName || creditNote.distributor?.firmName || 'BHARAT ENTERPRISE',
    firmAddress: admin?.firmAddress || creditNote.distributor?.firmAddress || '',
    firmPhone: admin?.firmPhone || creditNote.distributor?.firmPhone || '',
    firmGSTIN: admin?.firmGSTIN || creditNote.distributor?.firmGSTIN || '',
    firmDL: admin?.firmDL || creditNote.distributor?.firmDL || ''
  };

  return (
    <div
      className={`invoice-copy bg-white p-1.5 font-mono ${is58 ? 'text-[8px] max-w-[52mm]' : 'text-[9px] max-w-[74mm]'}`}
      style={{
        width: '100%',
        margin: '0 auto',
        boxSizing: 'border-box',
        color: '#000000',
        backgroundColor: '#ffffff'
      }}
    >
      {isCancelled && (
        <div className="text-center font-bold border border-black py-0.5 mb-1 text-[8px]">
          ** CANCELLED **
        </div>
      )}

      <PrintFirmHeader
        firm={firm}
        format={format}
        documentTitle="CREDIT NOTE"
        subtitle="GST Sec. 34(1)"
      />

      <div className="py-1 border-b border-dashed border-black text-[8px] space-y-0.5" style={{ color: '#000000' }}>
        <div className="flex justify-between gap-1">
          <span className="font-bold break-all">{creditNote.creditNoteNumber}</span>
          <span className="shrink-0">{formatDateIST(creditNote.creditNoteDate || creditNote.createdAt)}</span>
        </div>
        <div>
          Inv: <strong>{creditNote.invoiceNumber || '-'}</strong>
          {creditNote.invoiceDate ? ` (${formatDateIST(creditNote.invoiceDate)})` : ''}
        </div>
        <div className="font-semibold break-words">
          To: {creditNote.customer?.customerName || 'Customer'}
        </div>
        {creditNote.reason && (
          <div className="text-[7.5px] break-words">
            Reason: {creditNote.reason}
          </div>
        )}
      </div>

      {/* Items */}
      <div className="py-1 border-b border-dashed border-black" style={{ color: '#000000' }}>
        {items.map((item, idx) => {
          const name = getCNItemName(item);
          const paidQty = getCNItemPaidQty(item);
          const freeQty = getCNItemFreeQty(item);
          const rate = getCNItemRate(item);
          const total = getCNItemTotal(item);
          const batchInfo = item.batchNo && item.batchNo !== 'UNNAMED' ? `B:${item.batchNo}` : '';

          return (
            <div key={idx} className="py-0.5 border-b border-gray-200 last:border-b-0">
              <div className="font-bold break-words leading-tight">{name}</div>
              {batchInfo && <div className="text-[7px]">{batchInfo}</div>}
              <div className="flex justify-between text-[7.5px] mt-0.5">
                <span>
                  {paidQty}×₹{formatInr(rate)}{freeQty > 0 ? ` (+${freeQty}F)` : ''}
                </span>
                <span className="font-bold">₹{formatInr(total)}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Totals */}
      <div className="py-1 border-b border-dashed border-black space-y-0.5 text-[8px]">
        {totalDiscount > 0 && (
          <>
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>₹{formatInr(baseAmount)}</span>
            </div>
            <div className="flex justify-between text-red-600">
              <span className="text-red-600">Discount:</span>
              <span className="text-red-600">-₹{formatInr(totalDiscount)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between">
          <span>Taxable:</span>
          <span>₹{formatInr(totalTaxable)}</span>
        </div>
        <div className="flex justify-between">
          <span>{isIGST ? 'IGST:' : 'GST:'}</span>
          <span>₹{formatInr(taxTotal)}</span>
        </div>
        {roundOff !== 0 && (
          <div className="flex justify-between">
            <span>Round Off:</span>
            <span>{roundOff >= 0 ? `+₹${formatInr(roundOff)}` : `-₹${formatInr(Math.abs(roundOff))}`}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-[10px] pt-0.5 border-t border-black">
          <span>NET CREDIT:</span>
          <span>₹{formatInr(netTotal)}</span>
        </div>
      </div>

      <PrintSignatoryBlock rightTitle="Authorized Signatory" format={format} />
    </div>
  );
}

export default function CreditNoteDocument({ creditNote, format = PRINT_FORMATS.A4, admin = null }) {
  if (!creditNote) return null;
  const metadata = FORMAT_METADATA[format] || FORMAT_METADATA[PRINT_FORMATS.A4];

  if (format === PRINT_FORMATS.THERMAL_80 || format === PRINT_FORMATS.THERMAL_58) {
    return (
      <div className={`invoice-print ${format === PRINT_FORMATS.THERMAL_58 ? 'print-format-thermal-58' : 'print-format-thermal-80'} ${metadata.cssClass}`}>
        <ThermalCreditNote creditNote={creditNote} format={format} admin={admin} />
      </div>
    );
  }

  return (
    <div className={`invoice-print print-format-a4 ${metadata.cssClass}`}>
      <SheetCreditNote creditNote={creditNote} format={format} admin={admin} />
    </div>
  );
}
