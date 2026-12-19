import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AUTH_ACTIONS } from '../data/navigation';
import { useSubscriptionPlansQuery } from '../../../features/saas/queries/useSubscriptionPlansQuery';
import { useMotionConfig } from '../../../hooks';
import {
  applyPointerRakingLight,
  resetPointerRakingLight,
  animateSpecimenSettle,
} from '../data/landingMotion';
import {
  buildSpecimenInvoiceLine,
  calculateInvoiceTotals,
  computeCanonicalPublicSummary,
  formatINR,
} from '../data/specimenLogic';

const FOLIO_TABS = [
  { id: 'invoice', label: 'Sample Bill' },
  { id: 'batch', label: 'Expiry Batches' },
  { id: 'khata', label: 'Customer Khata' },
];

const HERO_LINE_ITEM = buildSpecimenInvoiceLine({
  name: 'Ofloxacin 200mg + Ornidazole 500mg',
  hsnCode: '30049099',
  batchNo: 'B24-1003',
  expiry: '02/28',
  mrp: 112.0,
  inclusiveRate: 95.2,
  quantity: 10,
  gstPercentage: 12,
});

const HERO_TOTALS = calculateInvoiceTotals([HERO_LINE_ITEM]);
const HERO_SUMMARY = computeCanonicalPublicSummary(HERO_TOTALS.netTotal, 0, false);

export default function HeroSection() {
  const [activeTab, setActiveTab] = useState('invoice');
  const specimenBodyRef = useRef(null);
  const tabRefs = useRef([]);
  const { shouldAnimate, isMobile } = useMotionConfig();
  const { data: plansData, isError } = useSubscriptionPlansQuery();

  const trialDays = plansData?.trialDays ?? 14;
  const minStartingPrice = plansData?.minStartingPrice ?? 299;

  const selectTab = (tabId) => {
    setActiveTab(tabId);
    animateSpecimenSettle(specimenBodyRef.current, shouldAnimate);
  };

  const handleTabKeyDown = (e, currentIdx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % FOLIO_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (currentIdx - 1 + FOLIO_TABS.length) % FOLIO_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = FOLIO_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      selectTab(FOLIO_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section
      id="product"
      className="material-paper-laid relative pt-24 pb-12 sm:pt-28 sm:pb-16 lg:pt-28 lg:pb-20 lg:min-h-[min(100svh,760px)] lg:flex lg:items-center overflow-x-clip"
    >
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_auto] gap-y-8 lg:gap-y-8 lg:gap-x-10 xl:gap-x-12 lg:items-center">
          {/* Left Headline & Lead */}
          <div className="lg:col-span-6 xl:col-span-7 lg:col-start-1 lg:row-start-1 lg:self-end">
            <h1 className="be-font-display text-[2.65rem] sm:text-5xl lg:text-[3.4rem] xl:text-[4.35rem] font-bold tracking-[-0.03em] leading-[1.02] text-[var(--be-text-primary)]">
              Fast GST billing,
              <span className="block text-[var(--be-copper)]">expiry-wise stock,</span>
              and party Khata.
            </h1>

            <p className="mt-5 text-base sm:text-lg xl:text-[1.22rem] text-[var(--be-text-secondary)] leading-relaxed max-w-2xl">
              Print A4 or thermal bills in seconds with intra-state CGST + SGST or Out-of-State IGST, clear older batches before expiry, and keep every credit sale, UPI collection, and Khata balance accurate to the rupee.
            </p>
          </div>

          {/* Right: Printed Archival Paper Bill Specimen (Real stationery surface, zero dashboard KPI boxes) */}
          <div className="lg:col-span-6 xl:col-span-5 lg:col-start-7 xl:col-start-8 lg:row-start-1 lg:row-span-2 lg:self-center">
            <div
              onPointerMove={(e) => applyPointerRakingLight(e, !shouldAnimate || isMobile)}
              onPointerLeave={resetPointerRakingLight}
              className="be-paper-sheet be-fore-edge be-raking-stage rounded-[2px] p-5 sm:p-7 mr-2"
            >
              <div className="be-raking-spotlight" aria-hidden="true" />

              {/* Stationery Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b-2 border-[var(--be-text-primary)]">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="be-font-mono text-xs font-bold tracking-tight text-[var(--be-text-primary)]">
                      TAX INVOICE · #INV-2026-0042
                    </span>
                    <span className="text-[var(--be-border-strong)]" aria-hidden="true">·</span>
                    <span className="be-font-mono text-[11px] text-[var(--be-text-tertiary)]">
                      Sample Record
                    </span>
                  </div>
                  <p className="text-xs text-[var(--be-text-secondary)] mt-1">
                    Sharma Distributors · GSTIN 07AAACG8008H1Z8
                  </p>
                </div>

                <span
                  className="shrink-0 be-font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--be-copper)]"
                  aria-label="Intra-State CGST SGST and Out-of-State IGST Billing"
                >
                  CGST+SGST · IGST Ready
                </span>
              </div>

              {/* Clean Underlined Index Tabs (Zero button pill clutter) */}
              <div
                role="tablist"
                aria-label="Inspect sample bill, batches, and Khata"
                className="flex flex-wrap items-center gap-5 border-b border-[var(--be-border)]"
              >
                {FOLIO_TABS.map((tab, idx) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`hero-tab-${tab.id}`}
                      aria-selected={selected}
                      aria-controls={`hero-panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => selectTab(tab.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`be-focus-ring relative min-h-[44px] py-2.5 text-xs tracking-wide transition-colors duration-150 ${
                        selected
                          ? 'font-bold text-[var(--be-copper)]'
                          : 'font-medium text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)]'
                      }`}
                    >
                      {tab.label}
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[var(--be-copper)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tab Panel Content */}
              <div
                ref={specimenBodyRef}
                role="tabpanel"
                id={`hero-panel-${activeTab}`}
                aria-labelledby={`hero-tab-${activeTab}`}
                className="pt-4 min-h-[196px] sm:min-h-[214px]"
              >
                {activeTab === 'invoice' && (
                  <div className="space-y-4">
                    {/* Line Item Row */}
                    <div data-specimen-row className="overflow-x-auto border-b border-[var(--be-border)] pb-3">
                      <table className="w-full min-w-[380px] text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--be-border)] be-font-mono text-[10px] uppercase text-[var(--be-text-tertiary)]">
                            <th className="pb-1.5 pr-2 font-medium">Item / Batch</th>
                            <th className="pb-1.5 px-2 font-medium text-right">Qty</th>
                            <th className="pb-1.5 px-2 font-medium text-right">Ex-Tax</th>
                            <th className="pb-1.5 pl-2 font-medium text-right">Line Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="pt-2.5 pr-2">
                              <div className="font-semibold text-[var(--be-text-primary)] leading-snug">
                                {HERO_LINE_ITEM.name}
                              </div>
                              <div className="be-font-mono text-[11px] text-[var(--be-text-secondary)] mt-0.5">
                                HSN {HERO_LINE_ITEM.hsnCode} · Batch {HERO_LINE_ITEM.batchNo} · MRP {formatINR(HERO_LINE_ITEM.mrp)}
                              </div>
                            </td>
                            <td className="pt-2.5 px-2 be-font-mono text-right text-[var(--be-text-primary)] align-top whitespace-nowrap">
                              {HERO_LINE_ITEM.quantity}
                            </td>
                            <td className="pt-2.5 px-2 be-font-mono text-right text-[var(--be-text-primary)] align-top whitespace-nowrap">
                              {formatINR(HERO_LINE_ITEM.exTaxRate)}
                            </td>
                            <td className="pt-2.5 pl-2 be-font-mono text-right font-semibold text-[var(--be-text-primary)] align-top whitespace-nowrap">
                              {formatINR(HERO_LINE_ITEM.totalAmount)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Ruled Ledger Summary (Zero nested KPI boxes) */}
                    <div
                      data-specimen-row
                      className="grid grid-cols-3 divide-x divide-[var(--be-border)] be-font-mono text-xs border-b border-[var(--be-border)] pb-3"
                    >
                      <div className="pr-3">
                        <div className="text-[10px] uppercase text-[var(--be-text-tertiary)]">Taxable</div>
                        <div className="font-semibold text-[var(--be-text-primary)] mt-0.5">
                          {formatINR(HERO_TOTALS.totalTaxable)}
                        </div>
                      </div>
                      <div className="px-3">
                        <div className="text-[10px] uppercase text-[var(--be-text-tertiary)]">CGST 6%</div>
                        <div className="font-semibold text-[var(--be-steel)] mt-0.5">
                          {formatINR(HERO_TOTALS.totalCGST)}
                        </div>
                      </div>
                      <div className="pl-3">
                        <div className="text-[10px] uppercase text-[var(--be-text-tertiary)]">SGST 6%</div>
                        <div className="font-semibold text-[var(--be-steel)] mt-0.5">
                          {formatINR(HERO_TOTALS.totalSGST)}
                        </div>
                      </div>
                    </div>

                    <div
                      data-specimen-row
                      className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5"
                    >
                      <span className="text-xs text-[var(--be-text-secondary)] italic">
                        {HERO_SUMMARY.amountInWords}
                      </span>
                      <span className="be-font-mono text-sm sm:text-base font-bold text-[var(--be-copper)] whitespace-nowrap">
                        NET {formatINR(HERO_SUMMARY.finalTotal)}
                      </span>
                    </div>
                  </div>
                )}

                {activeTab === 'batch' && (
                  <div className="space-y-3">
                    <div data-specimen-row className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--be-text-secondary)]">
                      <span>Earliest-expiry stock picked first automatically</span>
                      <span className="be-font-mono text-[11px] font-semibold text-[var(--be-steel)]">
                        Auto Expiry Order
                      </span>
                    </div>

                    <div data-specimen-row className="overflow-x-auto">
                      <table className="w-full text-left border-collapse be-font-mono text-xs">
                        <thead>
                          <tr className="border-b border-[var(--be-border-strong)] text-[10px] uppercase text-[var(--be-text-tertiary)]">
                            <th className="py-1.5 pr-2 font-medium">Batch</th>
                            <th className="py-1.5 px-2 font-medium">Expiry</th>
                            <th className="py-1.5 px-2 font-medium text-right">MRP</th>
                            <th className="py-1.5 pl-2 font-medium text-right">Sold Qty</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--be-border)]">
                          <tr>
                            <td className="py-2 pr-2 font-semibold text-[var(--be-text-primary)]">B24-0918</td>
                            <td className="py-2 px-2 text-[var(--be-copper)] font-semibold">09/26</td>
                            <td className="py-2 px-2 text-right">₹110.00</td>
                            <td className="py-2 pl-2 text-right font-semibold">40 sold</td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 font-semibold text-[var(--be-text-primary)]">B25-0114</td>
                            <td className="py-2 px-2 text-[var(--be-text-secondary)]">01/27</td>
                            <td className="py-2 px-2 text-right">₹124.00</td>
                            <td className="py-2 pl-2 text-right font-semibold">10 sold</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <p data-specimen-row className="text-xs text-[var(--be-text-secondary)] pt-1">
                      Batches with different MRPs or rates print as separate invoice lines so prices never mix up.
                    </p>
                  </div>
                )}

                {activeTab === 'khata' && (
                  <div className="space-y-3">
                    <div data-specimen-row className="overflow-x-auto">
                      <table className="w-full text-left border-collapse be-font-mono text-xs">
                        <thead>
                          <tr className="border-b border-[var(--be-border-strong)] text-[10px] uppercase text-[var(--be-text-tertiary)]">
                            <th className="py-1.5 pr-2 font-medium">Entry</th>
                            <th className="py-1.5 px-2 font-medium text-right">Billed</th>
                            <th className="py-1.5 px-2 font-medium text-right">Paid</th>
                            <th className="py-1.5 pl-2 font-medium text-right">Balance Due</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--be-border)]">
                          <tr>
                            <td className="py-2 pr-2 font-medium text-[var(--be-text-primary)]">INV-0039</td>
                            <td className="py-2 px-2 text-right">₹18,240.00</td>
                            <td className="py-2 px-2 text-right text-[var(--be-text-tertiary)]">-</td>
                            <td className="py-2 pl-2 text-right font-semibold">₹18,240.00 Dr</td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 font-medium text-[var(--be-text-primary)]">UPI-8824</td>
                            <td className="py-2 px-2 text-right text-[var(--be-text-tertiary)]">-</td>
                            <td className="py-2 px-2 text-right text-[var(--be-steel)]">₹4,371.50</td>
                            <td className="py-2 pl-2 text-right font-semibold">₹13,868.50 Dr</td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 font-medium text-[var(--be-text-primary)]">INV-0042</td>
                            <td className="py-2 px-2 text-right">₹952.00</td>
                            <td className="py-2 px-2 text-right text-[var(--be-text-tertiary)]">-</td>
                            <td className="py-2 pl-2 text-right font-bold text-[var(--be-copper)]">₹14,820.50 Dr</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <p data-specimen-row className="text-xs text-[var(--be-text-secondary)] pt-1">
                      Every credit invoice, UPI receipt, and return note updates the customer balance in date order.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Left Bottom: Primary Actions & Business Assurance */}
          <div className="lg:col-span-6 xl:col-span-7 lg:col-start-1 lg:row-start-2 lg:self-start space-y-5">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3.5">
              <Link
                to={AUTH_ACTIONS.register.href}
                className="be-focus-ring be-btn-copper min-h-[48px] px-5 sm:px-7 py-3 rounded-sm text-sm sm:text-base font-semibold inline-flex items-center justify-center text-center"
              >
                {`Start ${trialDays}-Day Free Trial`}
              </Link>
              <a
                href="#workflows"
                className="be-focus-ring be-btn-paper min-h-[48px] px-5 sm:px-7 py-3 rounded-sm text-sm sm:text-base font-semibold inline-flex items-center justify-center text-center"
              >
                See How It Works
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-3.5 border-t border-[var(--be-border)] be-font-mono text-xs sm:text-[13px] text-[var(--be-text-secondary)]">
              <span>
                {!isError && trialDays && minStartingPrice
                  ? `${trialDays}-day free trial · Plans from ₹${minStartingPrice.toLocaleString('en-IN')}/mo`
                  : `${trialDays}-day free trial included`}
              </span>
              <span className="text-[var(--be-border-strong)]" aria-hidden="true">·</span>
              <span>A4, A5 & Thermal POS</span>
              <span className="text-[var(--be-border-strong)]" aria-hidden="true">·</span>
              <span>CA-Ready GST Exports</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
