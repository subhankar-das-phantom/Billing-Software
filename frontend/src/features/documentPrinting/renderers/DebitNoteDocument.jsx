/**
 * Format-Aware Commercial Purchase Return Debit Note Document Renderer
 * Supports A4 / A5 Sheet, Thermal 80mm, Thermal 58mm
 *
 * Legal / Accounting Contract (v2.3):
 * - Titled strictly "PURCHASE RETURN DEBIT NOTE" (Commercial Return Voucher — Subject to Supplier Credit Note).
 * - Strictly a buyer-issued commercial return voucher; makes zero statutory GST debit-note claims.
 * - Clearly discloses commercial voucher status, free-unit GST ITC review notices,
 *   multi-batch allocation / substitution details, and CANCELLED state when applicable.
 */

import React from 'react';
import { PRINT_FORMATS, FORMAT_METADATA } from '../formats/documentPrintFormats';
import { PrintFirmHeader, PrintPartyBlock, PrintSignatoryBlock } from '../primitives/PrintPrimitives';

const formatDate = (dateString) => {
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

const formatInr = (val) =>
  (Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

const REASON_LABELS = {
  DAMAGED: 'Damaged Goods',
  EXPIRED: 'Expired / Near Expiry',
  WRONG_ITEM: 'Wrong Item Delivered',
  EXCESS_STOCK: 'Excess Stock Returned',
  QUALITY_ISSUE: 'Quality Issue',
  SHORT_SUPPLY: 'Short Supply',
  OTHER: 'Other'
};

function getItemName(item) {
  return (
    item.productName ||
    item.product?.productName ||
    item.productId?.productName ||
    item.name ||
    'Returned Product'
  );
}

function getBatchSummary(item) {
  const deductions = Array.isArray(item.stockDeductions) ? item.stockDeductions : [];
  const batchSlices = deductions.filter((s) => s.batchNo && s.batchNo !== 'UNNAMED');
  if (batchSlices.length === 0) return '-';
  if (batchSlices.length === 1) return batchSlices[0].batchNo;
  return batchSlices.map((s) => `${s.batchNo} (${s.quantity})`).join(', ');
}

function SheetDebitNote({ debitNote, format = PRINT_FORMATS.A4, admin = null }) {
  const isIGST = Boolean(debitNote.isIGST || (Number(debitNote.totals?.totalIGST) || 0) > 0);
  const isCancelled = debitNote.status === 'CANCELLED';
  const hasAnyFree = (debitNote.items || []).some((it) => (Number(it.freeQuantityReturned) || 0) > 0);
  const hasAnyDiscount = (debitNote.items || []).some((it) => (Number(it.discount) || 0) > 0);
  const totalIGST = Number(debitNote.totals?.totalIGST ?? debitNote.totals?.totalGST) || 0;

  const firm = {
    firmName: admin?.firmName || debitNote.buyer?.firmName || 'BHARAT ENTERPRISE',
    firmAddress: admin?.firmAddress || debitNote.buyer?.firmAddress || '',
    firmPhone: admin?.firmPhone || debitNote.buyer?.firmPhone || '',
    firmGSTIN: admin?.firmGSTIN || debitNote.buyer?.firmGSTIN || '',
    firmDL: admin?.firmDL || debitNote.buyer?.firmDL || ''
  };

  const party = {
    customerName: debitNote.supplier?.name || 'Supplier',
    name: debitNote.supplier?.name || 'Supplier',
    address: debitNote.supplier?.address || '',
    phone: debitNote.supplier?.phone || '',
    gstin: debitNote.supplier?.gstin || '',
    state: debitNote.supplier?.state || ''
  };

  const meta = {
    'Debit Note No': debitNote.debitNoteNumber || '-',
    'Date': formatDate(debitNote.debitNoteDate || debitNote.createdAt),
    'Against Purchase': debitNote.purchaseNumber || '-',
    ...(debitNote.supplierInvoiceNumber ? { 'Supplier Bill #': debitNote.supplierInvoiceNumber } : {}),
    ...(debitNote.financialYear ? { 'FY': debitNote.financialYear } : {})
  };

  const reasonLabel = REASON_LABELS[debitNote.reasonCategory] || debitNote.reasonCategory || 'Other';

  // Dynamic column widths always summing strictly to 100%
  const snW = 4;
  const paidW = 8;
  const freeW = hasAnyFree ? 7 : 0;
  const rateW = 10;
  const discW = hasAnyDiscount ? 6 : 0;
  const gstPctW = 6;
  const taxableW = 12;
  const gstAmtW = 9;
  const totalW = 13;
  const productW = 100 - (snW + paidW + freeW + rateW + discW + gstPctW + taxableW + gstAmtW + totalW);

  return (
    <div
      className="invoice-copy bg-white flex flex-col text-[10px] p-4 min-h-[130mm]"
      style={{ width: '100%', color: '#000000', boxSizing: 'border-box' }}
    >
      <PrintFirmHeader
        firm={firm}
        format={format}
        documentTitle="PURCHASE RETURN DEBIT NOTE"
        subtitle="Commercial Return Voucher — Subject to Supplier Credit Note"
      />

      {isCancelled && (
        <div
          className="text-center font-extrabold py-1.5 mb-2 text-[12px] tracking-widest uppercase text-red-600"
          style={{ border: '2px double #000000', background: '#ffffff' }}
        >
          CANCELLED VOUCHER — STOCK RESTORED — VOID FOR ACCOUNTS
          {debitNote.cancelledAt ? ` (${formatDate(debitNote.cancelledAt)})` : ''}
        </div>
      )}

      <PrintPartyBlock
        party={party}
        title="Supplier (Debit Issued To)"
        format={format}
        meta={meta}
      />

      {/* Return Reason & Reconciliation Status */}
      <div className="py-1 mb-1 text-[9px] border-b border-dashed border-gray-400 flex flex-wrap justify-between gap-2">
        <div>
          <span className="font-bold">Return Reason: </span>
          <span>{reasonLabel}</span>
          {debitNote.reason && <span className="italic"> — {debitNote.reason}</span>}
        </div>
        {debitNote.supplierCreditNoteNumber && (
          <div>
            <span className="font-bold">Supplier CN #: </span>
            <span>{debitNote.supplierCreditNoteNumber}</span>
          </div>
        )}
      </div>

      {/* Items Table */}
      <div className="flex-1 mb-1">
        <table
          className="print-table w-full border-collapse table-fixed"
          style={{ border: '0.5px solid black', fontSize: '8.5px' }}
        >
          <thead>
            <tr style={{ borderBottom: '0.5px solid black', background: '#f5f5f5' }}>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: `${snW}%` }}>SN</th>
              <th className="border-r border-black p-0.5 text-left font-bold" style={{ width: `${productW}%` }}>Product &amp; Batch</th>
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: `${paidW}%` }}>Paid Qty</th>
              {hasAnyFree && (
                <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: `${freeW}%` }}>Free Qty</th>
              )}
              <th className="border-r border-black p-0.5 text-right font-bold" style={{ width: `${rateW}%` }}>Rate</th>
              {hasAnyDiscount && (
                <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: `${discW}%` }}>Disc%</th>
              )}
              <th className="border-r border-black p-0.5 text-center font-bold" style={{ width: `${gstPctW}%` }}>GST%</th>
              <th className="border-r border-black p-0.5 text-right font-bold" style={{ width: `${taxableW}%` }}>Taxable</th>
              <th className="border-r border-black p-0.5 text-right font-bold" style={{ width: `${gstAmtW}%` }}>GST</th>
              <th className="p-0.5 text-right font-bold" style={{ width: `${totalW}%` }}>Debit Total</th>
            </tr>
          </thead>
          <tbody>
            {(debitNote.items || []).map((item, idx) => {
              const name = getItemName(item);
              const batchText = getBatchSummary(item);
              const paidQty = Number(item.quantityReturned) || 0;
              const freeQty = Number(item.freeQuantityReturned) || 0;
              const rate = Number(item.purchaseRate ?? item.rate ?? 0);
              const disc = Number(item.discount) || 0;
              const gst = Number(item.gstPercent) || 0;
              const taxable = Number(item.taxableAmount) || 0;
              const gstAmt = Number(item.gstAmount) || 0;
              const total = Number(item.totalAmount) || 0;

              return (
                <tr
                  key={idx}
                  style={{
                    borderBottom: idx < (debitNote.items?.length || 0) - 1 ? '0.5px solid #ddd' : 'none'
                  }}
                >
                  <td className="border-r border-black p-0.5 text-center">{idx + 1}</td>
                  <td className="border-r border-black p-0.5 break-words">
                    <div className="font-bold">{name}</div>
                    <div className="text-[7.5px] text-gray-700">
                      {item.hsnCode ? `HSN: ${item.hsnCode}` : ''}
                      {batchText !== '-' ? `${item.hsnCode ? ' · ' : ''}Batch: ${batchText}` : ''}
                    </div>
                    {item.isBatchSubstituted && item.substitutionReason && (
                      <div className="text-[7.5px] italic text-gray-800">
                        Substituted Batch: {item.substitutionReason}
                      </div>
                    )}
                  </td>
                  <td className="border-r border-black p-0.5 text-center font-bold">{paidQty}</td>
                  {hasAnyFree && (
                    <td className="border-r border-black p-0.5 text-center">{freeQty > 0 ? freeQty : '-'}</td>
                  )}
                  <td className="border-r border-black p-0.5 text-right">{formatInr(rate)}</td>
                  {hasAnyDiscount && (
                    <td className="border-r border-black p-0.5 text-center">{disc > 0 ? `${disc}%` : '-'}</td>
                  )}
                  <td className="border-r border-black p-0.5 text-center">{gst}%</td>
                  <td className="border-r border-black p-0.5 text-right">{formatInr(taxable)}</td>
                  <td className="border-r border-black p-0.5 text-right">{formatInr(gstAmt)}</td>
                  <td className="p-0.5 text-right font-bold">{formatInr(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Summary & Commercial Legal Disclaimer */}
      <div className="mt-auto" style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
        <div className="grid grid-cols-2 gap-3 mb-1">
          <div className="text-[8px] text-gray-800 space-y-1">
            <p className="font-semibold">
              Commercial Purchase Return Debit Note issued for supplier account reconciliation.
            </p>
            <p>
              Statutory GST Input Tax Credit (ITC) adjustment is subject to receipt of the supplier&apos;s
              corresponding GST Credit Note (GSTR-2B).
            </p>
            {debitNote.hasFreeUnitGstReview && (
              <p className="font-semibold">
                * Free / scheme units returned on GST-bearing line(s): review proportional GST ITC
                treatment with supplier credit note.
              </p>
            )}
          </div>
          <div>
            <table className="w-full text-[9px]">
              <tbody>
                {(Number(debitNote.totals?.totalDiscount) || 0) > 0 && (
                  <>
                    <tr>
                      <td className="py-0">Subtotal:</td>
                      <td className="text-right">₹{formatInr(debitNote.totals?.subtotal)}</td>
                    </tr>
                    <tr>
                      <td className="py-0">Discount:</td>
                      <td className="text-right">-₹{formatInr(debitNote.totals?.totalDiscount)}</td>
                    </tr>
                  </>
                )}
                <tr>
                  <td className="py-0">Total Taxable:</td>
                  <td className="text-right font-semibold">₹{formatInr(debitNote.totals?.totalTaxable)}</td>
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
                      <td className="text-right">₹{formatInr(debitNote.totals?.totalCGST)}</td>
                    </tr>
                    <tr>
                      <td className="py-0">SGST:</td>
                      <td className="text-right">₹{formatInr(debitNote.totals?.totalSGST)}</td>
                    </tr>
                  </>
                )}
                <tr className="border-t border-black font-bold text-[10.5px]">
                  <td className="py-0.5">NET DEBIT AMOUNT:</td>
                  <td className={`text-right ${isCancelled ? 'line-through' : ''}`}>
                    ₹{formatInr(debitNote.totals?.netTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <PrintSignatoryBlock
          leftTitle="Supplier Acknowledgement"
          rightTitle="Authorized Signatory"
          format={format}
        />
      </div>
    </div>
  );
}

function ThermalDebitNote({ debitNote, format = PRINT_FORMATS.THERMAL_80, admin = null }) {
  const is58 = format === PRINT_FORMATS.THERMAL_58;
  const isIGST = Boolean(debitNote.isIGST || (Number(debitNote.totals?.totalIGST) || 0) > 0);
  const isCancelled = debitNote.status === 'CANCELLED';
  const taxTotal = isIGST
    ? Number(debitNote.totals?.totalIGST ?? debitNote.totals?.totalGST) || 0
    : (Number(debitNote.totals?.totalCGST) || 0) + (Number(debitNote.totals?.totalSGST) || 0);

  const firm = {
    firmName: admin?.firmName || debitNote.buyer?.firmName || 'BHARAT ENTERPRISE',
    firmAddress: admin?.firmAddress || debitNote.buyer?.firmAddress || '',
    firmPhone: admin?.firmPhone || debitNote.buyer?.firmPhone || '',
    firmGSTIN: admin?.firmGSTIN || debitNote.buyer?.firmGSTIN || '',
    firmDL: admin?.firmDL || debitNote.buyer?.firmDL || ''
  };
  const reasonLabel = REASON_LABELS[debitNote.reasonCategory] || debitNote.reasonCategory || 'Other';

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
      <PrintFirmHeader firm={firm} format={format} documentTitle="PURCHASE RETURN DEBIT NOTE" />

      {isCancelled && (
        <div
          className="text-center font-extrabold py-0.5 my-0.5 text-[8px] uppercase text-red-600"
          style={{ border: '2px double #000000', background: '#ffffff' }}
        >
          *** CANCELLED — VOID ***
        </div>
      )}

      <div className="py-1 border-b border-dashed border-black text-[8px] space-y-0.5">
        {is58 ? (
          <>
            <div>DN: <strong>{debitNote.debitNoteNumber}</strong></div>
            <div>Date: {formatDate(debitNote.debitNoteDate || debitNote.createdAt)}</div>
          </>
        ) : (
          <div className="flex justify-between gap-1">
            <span>DN: <strong>{debitNote.debitNoteNumber}</strong></span>
            <span>{formatDate(debitNote.debitNoteDate || debitNote.createdAt)}</span>
          </div>
        )}
        <div>
          Purchase: <strong>{debitNote.purchaseNumber}</strong>
        </div>
        {debitNote.supplierInvoiceNumber && (
          <div>Supp Bill: {debitNote.supplierInvoiceNumber}</div>
        )}
        <div className="font-semibold break-words">
          Supplier: {debitNote.supplier?.name || 'Supplier'}
        </div>
        <div className="text-[7.5px] break-words">
          Reason: {reasonLabel}
          {debitNote.reason ? ` — ${debitNote.reason}` : ''}
        </div>
      </div>

      <div className="py-1 border-b border-dashed border-black">
        {(debitNote.items || []).map((item, idx) => {
          const name = getItemName(item);
          const batchText = getBatchSummary(item);
          const paidQty = Number(item.quantityReturned) || 0;
          const freeQty = Number(item.freeQuantityReturned) || 0;
          const rate = Number(item.purchaseRate ?? item.rate ?? 0);
          const disc = Number(item.discount) || 0;
          const total = Number(item.totalAmount) || 0;

          return (
            <div key={idx} className="py-0.5 border-b border-gray-200">
              <div className="font-bold break-words">{name}</div>
              {batchText !== '-' && (
                <div className="text-[7px] break-words">Batch: {batchText}</div>
              )}
              {item.isBatchSubstituted && item.substitutionReason && (
                <div className="text-[7px] italic break-words">
                  Sub: {item.substitutionReason}
                </div>
              )}
              {is58 ? (
                <div className="text-[7.5px]">
                  <div>
                    Paid:{paidQty}{freeQty > 0 ? `+${freeQty}F` : ''} × ₹{formatInr(rate)}
                    {disc > 0 ? ` (-${disc}%)` : ''}
                  </div>
                  <div className="text-right font-bold">₹{formatInr(total)}</div>
                </div>
              ) : (
                <div className="flex justify-between gap-1 text-[8px]">
                  <span>
                    Paid: {paidQty}{freeQty > 0 ? ` + ${freeQty}F` : ''} × ₹{formatInr(rate)}
                    {disc > 0 ? ` (-${disc}%)` : ''}
                  </span>
                  <span className="font-bold shrink-0">₹{formatInr(total)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="py-1 border-b border-dashed border-black space-y-0.5 text-[8.5px]">
        {(Number(debitNote.totals?.totalDiscount) || 0) > 0 && (
          <div className="flex justify-between">
            <span>Discount:</span>
            <span>-₹{formatInr(debitNote.totals?.totalDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Taxable:</span>
          <span>₹{formatInr(debitNote.totals?.totalTaxable)}</span>
        </div>
        <div className="flex justify-between">
          <span>{isIGST ? 'IGST:' : 'CGST+SGST:'}</span>
          <span>₹{formatInr(taxTotal)}</span>
        </div>
        <div className="flex justify-between font-bold text-[10px] pt-0.5 border-t border-black">
          <span>NET DEBIT:</span>
          <span className={isCancelled ? 'line-through' : ''}>
            ₹{formatInr(debitNote.totals?.netTotal)}
          </span>
        </div>
      </div>

      <p className="text-[7px] text-center py-1">
        Commercial Return Voucher. GST ITC subject to Supplier Credit Note.
      </p>
      {debitNote.hasFreeUnitGstReview && (
        <p className="text-[7px] text-center font-bold pb-1">
          * Free/scheme units returned on GST line — review ITC with Supplier CN.
        </p>
      )}

      <PrintSignatoryBlock rightTitle="Authorized Signatory" format={format} />
    </div>
  );
}

export default function DebitNoteDocument({ debitNote, format = PRINT_FORMATS.A4, admin = null }) {
  if (!debitNote) return null;
  const metadata = FORMAT_METADATA[format] || FORMAT_METADATA[PRINT_FORMATS.A4];

  if (format === PRINT_FORMATS.THERMAL_80 || format === PRINT_FORMATS.THERMAL_58) {
    return (
      <div className={`invoice-print ${metadata.cssClass}`}>
        <ThermalDebitNote debitNote={debitNote} format={format} admin={admin} />
      </div>
    );
  }

  return (
    <div className={`invoice-print ${metadata.cssClass}`}>
      <SheetDebitNote debitNote={debitNote} format={format} admin={admin} />
    </div>
  );
}
