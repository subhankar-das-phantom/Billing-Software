import React, { useState, useRef, useMemo } from 'react';
import { Printer, Share2, AlertTriangle } from 'lucide-react';
import { useMotionConfig } from '../../../hooks';
import { animateSpecimenSettle } from '../data/landingMotion';
import {
  GST_RATES,
  PRINT_FORMATS,
  INVOICE_COPY_MODES,
  FORMAT_METADATA,
  A5_ROW_CAPACITY_THRESHOLD,
  isA5DoubleCopyWorkflowActive,
  buildSpecimenInvoiceLine,
  calculateInvoiceTotals,
  computeCanonicalPublicSummary,
} from '../data/specimenLogic';

const PRINT_PRESETS = [
  { id: 'double', label: 'A4 Dual Copy', format: PRINT_FORMATS.A4, copyMode: INVOICE_COPY_MODES.DOUBLE },
  { id: 'single', label: 'A4 Full', format: PRINT_FORMATS.A4, copyMode: INVOICE_COPY_MODES.FULL },
  { id: 't80', label: '80mm POS', format: PRINT_FORMATS.THERMAL_80, copyMode: INVOICE_COPY_MODES.FULL },
  { id: 't58', label: '58mm POS', format: PRINT_FORMATS.THERMAL_58, copyMode: INVOICE_COPY_MODES.FULL },
];

const SAMPLE_CATALOG_ITEMS = [
  { name: 'Amoxicillin + Clavulanate 625mg Tabs', hsnCode: '30041090', batchNo: 'AMX-2604', expiry: '11/27', mrp: 195.0, inclusiveRate: 148.5, quantity: 12 },
  { name: 'Azithromycin 500mg Tablets', hsnCode: '30042019', batchNo: 'AZM-2611', expiry: '01/28', mrp: 118.0, inclusiveRate: 88.0, quantity: 10 },
  { name: 'Pantoprazole 40mg + Domperidone', hsnCode: '30049099', batchNo: 'PNT-2589', expiry: '09/27', mrp: 155.0, inclusiveRate: 112.0, quantity: 15 },
  { name: 'Metformin 500mg SR Tablets', hsnCode: '30049069', batchNo: 'MTF-2602', expiry: '03/28', mrp: 68.0, inclusiveRate: 49.5, quantity: 20 },
  { name: 'Paracetamol 650mg Strip (15s)', hsnCode: '30049099', batchNo: 'PCM-2618', expiry: '06/28', mrp: 36.0, inclusiveRate: 26.4, quantity: 24 },
  { name: 'Montelukast 10mg + Levocetirizine', hsnCode: '30049099', batchNo: 'MNT-2594', expiry: '12/27', mrp: 174.0, inclusiveRate: 128.0, quantity: 10 },
  { name: 'Cefixime 200mg Dispersible Tabs', hsnCode: '30042039', batchNo: 'CFX-2601', expiry: '02/28', mrp: 132.0, inclusiveRate: 96.0, quantity: 12 },
  { name: 'Atorvastatin 10mg Tablets', hsnCode: '30049099', batchNo: 'ATV-2590', expiry: '10/27', mrp: 94.0, inclusiveRate: 68.5, quantity: 18 },
  { name: 'Telmisartan 40mg + Amlodipine', hsnCode: '30049099', batchNo: 'TLM-2614', expiry: '04/28', mrp: 145.0, inclusiveRate: 105.0, quantity: 12 },
  { name: 'Ofloxacin 200mg + Ornidazole', hsnCode: '30049099', batchNo: 'OFL-2607', expiry: '11/27', mrp: 112.0, inclusiveRate: 82.0, quantity: 10 },
  { name: 'Rabeprazole 20mg EC Capsules', hsnCode: '30049099', batchNo: 'RBP-2598', expiry: '08/27', mrp: 108.0, inclusiveRate: 78.0, quantity: 14 },
  { name: 'Diclofenac + Seratiopeptidase', hsnCode: '30049099', batchNo: 'DCF-2612', expiry: '05/28', mrp: 126.0, inclusiveRate: 91.0, quantity: 10 },
  { name: 'Rosuvastatin 10mg Film Tabs', hsnCode: '30049099', batchNo: 'RSV-2603', expiry: '01/28', mrp: 162.0, inclusiveRate: 118.0, quantity: 10 },
  { name: 'Calcium + Vitamin D3 500mg', hsnCode: '30045020', batchNo: 'CAL-2591', expiry: '09/27', mrp: 140.0, inclusiveRate: 98.0, quantity: 12 },
  { name: 'Aceclofenac 100mg + Paracetamol', hsnCode: '30049099', batchNo: 'ACL-2615', expiry: '07/28', mrp: 110.0, inclusiveRate: 79.0, quantity: 15 },
  { name: 'Cetirizine 10mg Blister (10s)', hsnCode: '30049099', batchNo: 'CTZ-2620', expiry: '08/28', mrp: 24.0, inclusiveRate: 17.5, quantity: 30 },
  { name: 'Ambroxol + Guaifenesin Syrup 100ml', hsnCode: '30049099', batchNo: 'AMB-2608', expiry: '12/27', mrp: 118.0, inclusiveRate: 86.0, quantity: 6 },
  { name: 'ORS Who Formula Sachet 21.8g', hsnCode: '30049099', batchNo: 'ORS-2619', expiry: '06/28', mrp: 22.0, inclusiveRate: 16.0, quantity: 40 },
];

export default function BillingPrintAtelier() {
  const [gstRate, setGstRate] = useState(12);
  const [isIGST, setIsIGST] = useState(false);
  const [discountPct, setDiscountPct] = useState(2);
  const [rowCount, setRowCount] = useState(13);
  const [presetId, setPresetId] = useState('double');
  const sheetRef = useRef(null);
  const { shouldAnimate } = useMotionConfig();

  const activePreset = PRINT_PRESETS.find((p) => p.id === presetId) || PRINT_PRESETS[0];
  const formatMeta = FORMAT_METADATA[activePreset.format];

  const { lines, totals, summary, exceedsA5 } = useMemo(() => {
    const builtLines = SAMPLE_CATALOG_ITEMS.slice(0, rowCount).map((item) =>
      buildSpecimenInvoiceLine({
        ...item,
        gstPercentage: gstRate,
        schemeDiscount: discountPct,
        isIGST,
      })
    );

    const agg = calculateInvoiceTotals(builtLines);
    const canonical = computeCanonicalPublicSummary(agg.netTotal, 0, false);
    const a5Check =
      isA5DoubleCopyWorkflowActive(activePreset.format, activePreset.copyMode) &&
      rowCount > A5_ROW_CAPACITY_THRESHOLD;

    return {
      lines: builtLines,
      totals: agg,
      summary: canonical,
      exceedsA5: a5Check,
    };
  }, [gstRate, discountPct, rowCount, activePreset, isIGST]);

  const handleControlChange = (setter, val) => {
    setter(val);
    animateSpecimenSettle(sheetRef.current, shouldAnimate);
  };

  return (
    <section
      id="billing"
      className="material-ledger-ruled py-16 sm:py-24 border-b border-[var(--be-border)]"
    >
      <div id="gst" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left 5 Columns: Heading & Real Controls Grounded in calculations.js */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <h2 className="be-font-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
                Print thermal slips or A4 double-copy bills with exact GST.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
                Enter your inclusive selling rate once — Bharat Enterprise calculates taxable value, intra-state CGST + SGST or Out-of-State Bill (IGST), and rupee round-off cleanly across every paper size.
              </p>
            </div>

            {/* Interactive Controls */}
            <div className="space-y-5 pt-2 border-t border-[var(--be-border)]">
              {/* GST Slab Selector */}
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-[var(--be-text-primary)]">GST Tax Slab</span>
                  <span className="be-font-mono text-[var(--be-steel)] font-semibold">
                    {isIGST
                      ? `${gstRate}% IGST (Out-of-State)`
                      : `${gstRate / 2}% CGST + ${gstRate / 2}% SGST`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GST_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleControlChange(setGstRate, rate)}
                      className={`be-focus-ring min-h-[44px] sm:min-h-[38px] px-3 text-xs be-font-mono font-semibold border rounded-sm transition-colors ${
                        gstRate === rate
                          ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] border-[var(--be-copper)]'
                          : 'bg-[var(--be-surface)] text-[var(--be-text-primary)] border-[var(--be-border-strong)] hover:bg-[var(--be-surface-muted)]'
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Tax Regime Selector (Intra-State CGST+SGST vs Out-of-State IGST) */}
              <div>
                <span className="block text-xs font-semibold text-[var(--be-text-primary)] mb-2">
                  GST Tax Mode
                </span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="GST tax regime">
                  <button
                    type="button"
                    aria-pressed={!isIGST}
                    onClick={() => handleControlChange(setIsIGST, false)}
                    className={`be-focus-ring min-h-[44px] sm:min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-sm border text-left transition-colors ${
                      !isIGST
                        ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] border-[var(--be-copper)] font-semibold'
                        : 'bg-[var(--be-surface)] text-[var(--be-text-primary)] border-[var(--be-border-strong)] hover:bg-[var(--be-surface-muted)]'
                    }`}
                  >
                    Intra-State (CGST + SGST)
                  </button>
                  <button
                    type="button"
                    aria-pressed={isIGST}
                    onClick={() => handleControlChange(setIsIGST, true)}
                    className={`be-focus-ring min-h-[44px] sm:min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-sm border text-left transition-colors ${
                      isIGST
                        ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] border-[var(--be-copper)] font-semibold'
                        : 'bg-[var(--be-surface)] text-[var(--be-text-primary)] border-[var(--be-border-strong)] hover:bg-[var(--be-surface-muted)]'
                    }`}
                  >
                    Out-of-State Bill (IGST)
                  </button>
                </div>
              </div>

              {/* Scheme Discount + Line Item Count (triggers real A5 12-row capacity warning) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="billing-disc-range" className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[var(--be-text-primary)]">Line Discount</span>
                    <span className="be-font-mono font-semibold text-[var(--be-copper)]">{discountPct}%</span>
                  </label>
                  <input
                    id="billing-disc-range"
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={discountPct}
                    onChange={(e) => handleControlChange(setDiscountPct, Number(e.target.value))}
                    className="w-full h-2 accent-[var(--be-copper)] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[var(--be-text-primary)]">Items on Bill</span>
                    <span className="be-font-mono font-semibold text-[var(--be-text-primary)]">{rowCount} items</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleControlChange(setRowCount, Math.max(1, rowCount - 1))}
                      className="be-focus-ring be-btn-paper min-w-[44px] min-h-[44px] sm:min-h-[38px] rounded-sm text-sm font-bold"
                      aria-label="Decrease invoice rows"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => handleControlChange(setRowCount, Math.min(18, rowCount + 1))}
                      className="be-focus-ring be-btn-paper min-w-[44px] min-h-[44px] sm:min-h-[38px] rounded-sm text-sm font-bold"
                      aria-label="Increase invoice rows"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Physical Paper / Roll Format Switcher */}
              <div>
                <span className="block text-xs font-semibold text-[var(--be-text-primary)] mb-2">
                  Paper & Receipt Size
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {PRINT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleControlChange(setPresetId, preset.id)}
                      className={`be-focus-ring min-h-[44px] px-3 py-2 text-xs font-medium rounded-sm border text-left transition-colors ${
                        presetId === preset.id
                          ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] border-[var(--be-copper)] font-semibold'
                          : 'bg-[var(--be-surface)] text-[var(--be-text-primary)] border-[var(--be-border-strong)] hover:bg-[var(--be-surface-muted)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Customer WhatsApp Link Note */}
            <div className="pt-3 border-t border-[var(--be-border)] flex items-start gap-2.5 text-xs text-[var(--be-text-secondary)]">
              <Share2 className="w-4 h-4 text-[var(--be-steel)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Share a direct invoice link on WhatsApp so parties can view UPI payment details and download a clean PDF anytime.
              </span>
            </div>
          </div>

          {/* Right 7 Columns: Authentic Compact InvoiceDocument Printout */}
          <div className="lg:col-span-7">
            {(() => {
              const isThermal = activePreset.id === 't80' || activePreset.id === 't58';
              const isThermal58 = activePreset.id === 't58';
              const isDouble = activePreset.id === 'double';
              const roundSign =
                summary.roundOff >= 0
                  ? `+₹${summary.roundOff.toFixed(2)}`
                  : `-₹${Math.abs(summary.roundOff).toFixed(2)}`;

              return (
                <div ref={sheetRef} className="space-y-3">
                  {/* Print Size Indicator Bar + Live A5 12-Row Capacity Alert (Matches A5CapacityWarningDialog) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--be-text-secondary)]">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--be-text-primary)]">
                      <Printer className="w-4 h-4 text-[var(--be-copper)] shrink-0" aria-hidden="true" />
                      <span>{formatMeta?.sublabel}</span>
                    </span>
                    <span className="be-font-mono text-[11px]">
                      Margin: {formatMeta?.marginMm}mm · {rowCount} row{rowCount > 1 ? 's' : ''}
                    </span>
                  </div>

                  {exceedsA5 && (
                    <div
                      data-specimen-row
                      className="p-2.5 border border-[var(--be-copper)] bg-[var(--be-copper-subtle)] flex items-start gap-2.5 text-xs rounded-[2px]"
                      role="status"
                    >
                      <AlertTriangle className="w-4 h-4 text-[var(--be-copper)] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <span className="font-semibold text-[var(--be-text-primary)]">
                          A5 Half-Sheet Capacity Notice ({rowCount} / ~{A5_ROW_CAPACITY_THRESHOLD} rows):
                        </span>{' '}
                        <span className="text-[var(--be-text-secondary)]">
                          Switch to A4 Full Sheet when printing above 12 line items to avoid crowding the 148.5 mm cut fold.
                        </span>
                      </div>
                    </div>
                  )}

                  {isThermal ? (
                    /* Authentic Compact Thermal 80mm / 58mm Receipt (Matches InvoiceDocument.jsx) */
                    <div
                      data-specimen-row
                      className={`invoice-copy mx-auto bg-white text-black font-mono border border-[#c9c1b2] shadow-[var(--be-shadow-folio)] ${
                        isThermal58
                          ? 'print-format-thermal-58 max-w-[248px] p-3 text-[10px]'
                          : 'print-format-thermal-80 max-w-[310px] p-3.5 text-[10.5px]'
                      }`}
                    >
                      {/* Thermal Firm Header */}
                      <div className="text-center pb-1.5 mb-1.5 border-b border-black">
                        <div className={`${isThermal58 ? 'text-[12px]' : 'text-[13px]'} font-bold uppercase tracking-tight leading-tight`}>
                          BHARAT ENTERPRISES
                        </div>
                        {!isThermal58 && (
                          <p className="text-[9.5px] leading-tight mt-0.5 text-neutral-700">
                            SCO 14, Sector 22D, Chandigarh
                          </p>
                        )}
                        <div className="flex flex-wrap justify-center gap-x-2 text-[9px] mt-0.5 text-neutral-800">
                          <span>Ph: 98140-00112</span>
                          <span>GSTIN: 06AAACB1234F1Z5</span>
                        </div>
                        <div className="mt-1 pt-0.5 border-t border-dashed border-black font-bold uppercase text-[9.5px]">
                          TAX INVOICE
                        </div>
                      </div>

                      {/* Thermal Metadata */}
                      <div className="py-1 border-b border-dashed border-black text-[9.5px] space-y-0.5">
                        <div className="flex justify-between gap-2">
                          <span>
                            {isThermal58 ? '#' : 'Inv: '}
                            <strong>INV-2026-0042</strong>
                          </span>
                          <span>18/10/2026</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="truncate font-semibold">
                            {isThermal58 ? 'To: Sharma Medicals' : 'Customer: Sharma Medicals'}
                          </span>
                          {!isThermal58 && <span className="shrink-0">Ph: 98120-55410</span>}
                        </div>
                      </div>

                      {/* Thermal Items (Renders every item in rowCount) */}
                      {isThermal58 ? (
                        <div className="py-1 border-b border-dashed border-black">
                          {lines.map((line, idx) => (
                            <div key={`${line.batchNo}-${idx}`} className="py-0.5 border-b border-neutral-200 last:border-b-0">
                              <div className="font-bold break-words text-[9.5px] leading-tight">
                                {line.name}
                              </div>
                              <div className="flex justify-between text-[9px] mt-0.5">
                                <span>
                                  {line.quantity} × ₹{line.rate.toFixed(2)}
                                </span>
                                <span className="font-bold">₹{line.totalAmount.toFixed(2)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-1 border-b border-dashed border-black">
                          <div className="flex justify-between font-bold border-b border-black pb-0.5 mb-1 text-[9px] uppercase">
                            <span style={{ width: '48%' }}>Item</span>
                            <span style={{ width: '14%' }} className="text-center">Qty</span>
                            <span style={{ width: '18%' }} className="text-right">Rate</span>
                            <span style={{ width: '20%' }} className="text-right">Total</span>
                          </div>
                          {lines.map((line, idx) => (
                            <div key={`${line.batchNo}-${idx}`} className="py-0.5 border-b border-neutral-200 last:border-b-0">
                              <div className="font-bold break-words leading-tight text-[9.5px]">
                                {line.name}
                              </div>
                              <div className="flex justify-between text-[8.5px] mt-0.5">
                                <span style={{ width: '48%' }} className="truncate text-neutral-700">
                                  HSN:{line.hsnCode} B:{line.batchNo}
                                </span>
                                <span style={{ width: '14%' }} className="text-center font-medium">{line.quantity}</span>
                                <span style={{ width: '18%' }} className="text-right">{line.rate.toFixed(2)}</span>
                                <span style={{ width: '20%' }} className="text-right font-bold">
                                  {line.totalAmount.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Thermal Totals */}
                      <div className="py-1.5 border-b border-dashed border-black space-y-0.5 text-[9.5px]">
                        {totals.totalDiscount > 0 && (
                          <>
                            <div className="flex justify-between">
                              <span>Subtotal:</span>
                              <span>₹{(totals.totalTaxable + totals.totalDiscount).toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-red-600">
                              <span className="text-red-600">Discount:</span>
                              <span className="text-red-600">-₹{totals.totalDiscount.toFixed(2)}</span>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between">
                          <span>{isThermal58 ? 'Taxable:' : 'Taxable Amount:'}</span>
                          <span>₹{totals.totalTaxable.toFixed(2)}</span>
                        </div>
                        {isThermal58 ? (
                          <div className="flex justify-between">
                            <span>{isIGST ? 'IGST:' : 'Taxes:'}</span>
                            <span>₹{(isIGST ? totals.totalIGST : totals.totalCGST + totals.totalSGST).toFixed(2)}</span>
                          </div>
                        ) : isIGST ? (
                          <div className="flex justify-between">
                            <span>IGST ({gstRate}%):</span>
                            <span>₹{totals.totalIGST.toFixed(2)}</span>
                          </div>
                        ) : (
                          <>
                            <div className="flex justify-between">
                              <span>CGST ({gstRate / 2}%):</span>
                              <span>₹{totals.totalCGST.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>SGST ({gstRate / 2}%):</span>
                              <span>₹{totals.totalSGST.toFixed(2)}</span>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between font-bold text-[12px] pt-1 border-t border-black">
                          <span>{isThermal58 ? 'NET:' : 'NET AMOUNT:'}</span>
                          <span>₹{summary.finalTotal}</span>
                        </div>
                      </div>

                      <div className="pt-2 text-right text-[9px] font-semibold">
                        <span className="border-t border-black pt-0.5 inline-block">
                          {isThermal58 ? 'Authorized' : 'Cashier / Authorized'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    /* Authentic Compact A4 Sheet / 2x Dual-Copy Invoice (Matches SheetInvoiceCopy in InvoiceDocument.jsx) */
                    <div
                      data-specimen-row
                      className="invoice-copy print-format-a4 be-fore-edge bg-white text-black border border-[#c9c1b2] shadow-[var(--be-shadow-folio)] p-3.5 sm:p-4 mr-2 text-[10px] leading-snug"
                    >
                      {/* Firm Header + Payment Info Box + Statutory Numbers */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-b border-black pb-1.5 mb-1.5">
                        <div className="text-left">
                          <div className="text-[15px] sm:text-[17px] font-bold tracking-tight leading-tight text-black">
                            BHARAT ENTERPRISES
                          </div>
                          <p className="text-[10px] text-neutral-800 mt-0.5 leading-tight">
                            SCO 14, Sector 22D, Chandigarh - 160022
                          </p>
                        </div>

                        <div className="flex flex-wrap sm:justify-end gap-2 text-[9.5px] leading-tight">
                          <div className="border-l border-r border-black px-2 text-left">
                            <p>UPI: bharat@sbi</p>
                            <p>A/C: 4029100821</p>
                            <p>IFSC: SBIN000412</p>
                          </div>
                          <div className="text-left">
                            <p>Phone: 98140-00112</p>
                            <p>DL No: HR-20B-1042</p>
                            <p>GSTIN: 06AAACB1234F1Z5</p>
                          </div>
                        </div>
                      </div>

                      {/* 3-Column Buyer, Statutory & Invoice Meta Row */}
                      <div className="grid grid-cols-3 gap-2 text-[9.5px] mb-1.5">
                        <div>
                          <p className="font-bold">M/s Sharma Medicals</p>
                          <p className="text-neutral-800 leading-tight">
                            {isIGST ? 'MI Road, Jaipur (RJ)' : 'Shop 9, Gandhi Bazar'}
                          </p>
                          <p>Ph: 98120-55410</p>
                        </div>
                        <div className="border-l border-black pl-2">
                          <p>{isIGST ? 'GSTIN: 08AAACG8008H1Z1' : 'GSTIN: 07AAACG8008H1Z8'}</p>
                          <p>{isIGST ? 'DL No: RJ-21B-2204' : 'DL No: HR-21B-2204'}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold">Invoice No: INV-2026-0042</p>
                          <p>
                            <span className="font-bold">Date:</span> 18/10/2026
                          </p>
                          <p>
                            <span className="font-bold">Bill Type:</span> CREDIT{isIGST ? ' · IGST' : ''}
                          </p>
                          {isDouble && (
                            <p className="font-bold text-[9px] text-neutral-700 uppercase mt-0.5 tracking-wider">
                              CUSTOMER COPY
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Actual 12-Column Grid With Continuous Vertical Rules */}
                      <div className="overflow-x-auto mb-1.5">
                        <table className="w-full min-w-[540px] border border-black border-collapse text-[9px]">
                          <thead>
                            <tr className="border-b border-black bg-[#f5f5f5] text-black font-bold">
                              <th className="border-r border-black p-1 text-center">Qty</th>
                              <th className="border-r border-black p-1 text-center">Fr</th>
                              <th className="border-r border-black p-1 text-left">Product Name</th>
                              <th className="border-r border-black p-1 text-center">HSN</th>
                              <th className="border-r border-black p-1 text-center">Batch</th>
                              <th className="border-r border-black p-1 text-center">Exp</th>
                              <th className="border-r border-black p-1 text-right">MRP</th>
                              <th className="border-r border-black p-1 text-right">Rate</th>
                              <th className="border-r border-black p-1 text-center">Disc%</th>
                              <th className="border-r border-black p-1 text-right">Net</th>
                              <th className="border-r border-black p-1 text-center">GST%</th>
                              <th className="p-1 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lines.map((line, idx) => {
                              const lineNetPerUnit = line.rate * (1 + gstRate / 100);
                              return (
                                <tr key={`${line.batchNo}-${idx}`} className="border-b border-neutral-200 font-bold text-[8.5px] leading-tight">
                                  <td className="border-r border-black px-1 py-0.5 text-center">{line.quantity}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-center">0</td>
                                  <td className="border-r border-black px-1 py-0.5 text-left">{line.name}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-center">{line.hsnCode}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-center">{line.batchNo}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-center">{line.expiry}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-right">{line.mrp.toFixed(2)}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-right">{line.rate.toFixed(2)}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-center">{discountPct}%</td>
                                  <td className="border-r border-black px-1 py-0.5 text-right">{lineNetPerUnit.toFixed(2)}</td>
                                  <td className="border-r border-black px-1 py-0.5 text-center">{gstRate}%</td>
                                  <td className="px-1 py-0.5 text-right">{line.totalAmount.toFixed(2)}</td>
                                </tr>
                              );
                            })}
                            {/* Continuous Vertical Column Rule Filler */}
                            <tr className="h-3">
                              {Array.from({ length: 12 }).map((_, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`${cIdx < 11 ? 'border-r border-black' : ''} p-0`}
                                >
                                  &nbsp;
                                </td>
                              ))}
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Actual Summary, Current Dues, Amount in Words & Totals Table */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[9.5px] mb-1.5">
                        <div>
                          <p className="font-bold">Current Dues: ₹0.00</p>
                          <div className="border-t border-black mt-1 pt-0.5">
                            <p className="font-bold">Amount in Words:</p>
                            <p className="uppercase leading-tight font-semibold mt-0.5">
                              {summary.amountInWords}
                            </p>
                          </div>
                        </div>

                        <div>
                          <table className="w-full be-font-mono text-[9.5px]">
                            <tbody>
                              {totals.totalDiscount > 0 && (
                                <>
                                  <tr>
                                    <td className="py-0">Subtotal:</td>
                                    <td className="text-right">₹{(totals.totalTaxable + totals.totalDiscount).toFixed(2)}</td>
                                  </tr>
                                  <tr className="text-red-600">
                                    <td className="py-0 text-red-600">Discount:</td>
                                    <td className="text-right text-red-600">-₹{totals.totalDiscount.toFixed(2)}</td>
                                  </tr>
                                </>
                              )}
                              <tr>
                                <td className="py-0">Taxable Amount:</td>
                                <td className="text-right font-semibold">₹{totals.totalTaxable.toFixed(2)}</td>
                              </tr>
                              {isIGST ? (
                                <tr>
                                  <td className="py-0">IGST ({gstRate}%):</td>
                                  <td className="text-right">₹{totals.totalIGST.toFixed(2)}</td>
                                </tr>
                              ) : (
                                <>
                                  <tr>
                                    <td className="py-0">CGST ({gstRate / 2}%):</td>
                                    <td className="text-right">₹{totals.totalCGST.toFixed(2)}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-0">SGST ({gstRate / 2}%):</td>
                                    <td className="text-right">₹{totals.totalSGST.toFixed(2)}</td>
                                  </tr>
                                </>
                              )}
                              <tr>
                                <td className="py-0">Round Off:</td>
                                <td className="text-right">{roundSign}</td>
                              </tr>
                              <tr className="border-t border-black">
                                <td className="pt-0.5 font-bold">NET:</td>
                                <td className="pt-0.5 text-right font-bold text-[12px]">₹{summary.finalTotal}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Signatory Row */}
                      <div className="border-t border-black pt-1 flex justify-between items-end text-[9.5px]">
                        <span>E &amp; O E</span>
                        <div className="text-center pt-3">
                          <span className="border-t border-black pt-0.5 font-semibold inline-block">
                            Authorized Signatory
                          </span>
                        </div>
                      </div>

                      {/* Midpoint Cut Line + Compact Dealer Copy Header Preview (When Dual Copy Is Selected) */}
                      {isDouble && (
                        <div className="mt-2.5 pt-2">
                          <div className="relative flex items-center justify-center my-1">
                            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed border-black" />
                            <span className="relative z-10 bg-white px-2 text-[8.5px] text-neutral-700 font-medium">
                              Cut Here (148.5mm Midpoint)
                            </span>
                          </div>
                          <div className="mt-2 pt-1.5 border-t border-black flex flex-wrap items-center justify-between gap-2 text-[9px] text-neutral-800 opacity-80">
                            <div>
                              <span className="font-bold text-black">BHARAT ENTERPRISES</span>
                              <span className="ml-2">M/s Sharma Medicals</span>
                            </div>
                            <div className="text-right font-bold">
                              <span>INV-2026-0042 · DEALER COPY · </span>
                              <span className="text-black">NET ₹{summary.finalTotal}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </section>
  );
}
