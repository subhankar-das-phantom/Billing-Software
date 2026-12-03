import React, { useState, useRef, useMemo } from 'react';
import { useMotionConfig } from '../../../hooks';
import { animateSpecimenSettle } from '../data/landingMotion';
import { reconcileKhataStatement, formatINR } from '../data/specimenLogic';

const SAMPLE_ENTRIES = [
  {
    id: 'k1',
    dateIso: '2026-10-03',
    dateLabel: '03 Oct 26',
    type: 'Invoice',
    reference: 'INV-2026-0035',
    mode: 'Credit Bill',
    debit: 18450.25,
    credit: 0,
  },
  {
    id: 'k2',
    dateIso: '2026-10-08',
    dateLabel: '08 Oct 26',
    type: 'Payment',
    reference: 'RCT-1048',
    mode: 'UPI',
    debit: 0,
    credit: 8000.0,
  },
  {
    id: 'k3',
    dateIso: '2026-10-12',
    dateLabel: '12 Oct 26',
    type: 'Credit Note',
    reference: 'CN-2026-0011',
    mode: 'Expiry Return',
    debit: 0,
    credit: 1120.75,
  },
  {
    id: 'k4',
    dateIso: '2026-10-18',
    dateLabel: '18 Oct 26',
    type: 'Manual Entry',
    reference: 'ADJ-209',
    mode: 'Adjustment',
    debit: 491.0,
    credit: 0,
  },
  {
    id: 'k5',
    dateIso: '2026-10-24',
    dateLabel: '24 Oct 26',
    type: 'Invoice',
    reference: 'INV-2026-0042',
    mode: 'Credit Bill',
    debit: 9520.0,
    credit: 0,
  },
  {
    id: 'k6',
    dateIso: '2026-10-29',
    dateLabel: '29 Oct 26',
    type: 'Payment',
    reference: 'RCT-1102',
    mode: 'NEFT',
    debit: 0,
    credit: 4520.0,
  },
];

const KHATA_FILTERS = [
  { id: 'all', label: 'All Entries' },
  { id: 'dr', label: 'Debits (Dr)' },
  { id: 'cr', label: 'Credits (Cr)' },
];

export default function KhataSpreadSection() {
  const [filterMode, setFilterMode] = useState('all');
  const [dateFiltered, setDateFiltered] = useState(false);
  const spreadTableRef = useRef(null);
  const tabRefs = useRef([]);
  const { shouldAnimate } = useMotionConfig();

  const statement = useMemo(() => {
    const entries = dateFiltered ? SAMPLE_ENTRIES.slice(2) : SAMPLE_ENTRIES;
    const openingNet = dateFiltered ? 10450.25 : 0;
    return reconcileKhataStatement({
      entries,
      hasDateStart: dateFiltered,
      openingNetBalance: openingNet,
      offset: 0,
    });
  }, [dateFiltered]);

  const visibleRows = useMemo(() => {
    if (filterMode === 'dr') return statement.rows.filter((r) => r.debit > 0);
    if (filterMode === 'cr') return statement.rows.filter((r) => r.credit > 0);
    return statement.rows;
  }, [statement.rows, filterMode]);

  const handleFilterChange = (nextId) => {
    setFilterMode(nextId);
    animateSpecimenSettle(spreadTableRef.current, shouldAnimate);
  };

  const handleTabKeyDown = (e, idx) => {
    let targetIdx = null;
    if (e.key === 'ArrowRight') targetIdx = (idx + 1) % KHATA_FILTERS.length;
    else if (e.key === 'ArrowLeft')
      targetIdx = (idx - 1 + KHATA_FILTERS.length) % KHATA_FILTERS.length;
    else if (e.key === 'Home') targetIdx = 0;
    else if (e.key === 'End') targetIdx = KHATA_FILTERS.length - 1;

    if (targetIdx !== null) {
      e.preventDefault();
      handleFilterChange(KHATA_FILTERS[targetIdx].id);
      tabRefs.current[targetIdx]?.focus();
    }
  };

  return (
    <section
      id="ledger"
      className="material-paper-laid py-16 sm:py-24 border-b border-[var(--be-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Heading Band */}
        <div className="max-w-3xl mb-10 sm:mb-12">
          <h2 className="be-font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
            Party Khata passbooks balanced cleanly across every bill and payment.
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
            Credit bills add to party dues while Cash, UPI, bank transfers, return credit notes, and balance adjustments update running totals in date order.
          </p>
        </div>

        {/* Two-Page Printed Ledger Book Spread */}
        <div className="grid grid-cols-1 lg:grid-cols-12 be-paper-sheet rounded-[2px]">
          {/* Left Page Leaf: Party Profile & Statement Controls */}
          <div className="lg:col-span-4 be-spread-left p-5 sm:p-7 border-b lg:border-b-0 lg:border-r border-[var(--be-border-strong)] flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="pb-4 border-b border-[var(--be-border)]">
                <span className="be-font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--be-text-tertiary)] block">
                  Party Account · Sample
                </span>
                <h3 className="be-font-display text-2xl font-bold text-[var(--be-text-primary)] mt-1">
                  Sharma Medicals
                </h3>
                <p className="be-font-mono text-xs text-[var(--be-text-secondary)] mt-1">
                  GSTIN: 07AAACG8008H1Z8 · DL: HR-20B-1042
                </p>
              </div>

              {/* Net Balance Strip (Zero nested KPI squares) */}
              <div className="space-y-4">
                <div className="pb-3 border-b border-[var(--be-border)]">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--be-text-secondary)] block">
                    Closing Balance Due
                  </span>
                  <span className="be-font-mono text-2xl font-bold text-[var(--be-copper)] mt-1 block">
                    {statement.formattedClosing}
                  </span>
                </div>

                <div className="grid grid-cols-2 divide-x divide-[var(--be-border)] be-font-mono text-xs">
                  <div className="pr-3">
                    <span className="text-[10px] text-[var(--be-text-tertiary)] uppercase block">Billed (Dr)</span>
                    <span className="font-semibold text-[var(--be-text-primary)] mt-0.5 block">
                      {formatINR(statement.totalDebit)}
                    </span>
                  </div>
                  <div className="pl-3">
                    <span className="text-[10px] text-[var(--be-text-tertiary)] uppercase block">Received (Cr)</span>
                    <span className="font-semibold text-[var(--be-steel)] mt-0.5 block">
                      {formatINR(statement.totalCredit)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Date Filter Preview */}
            <div className="pt-4 border-t border-[var(--be-border)] space-y-2">
              <button
                type="button"
                onClick={() => {
                  setDateFiltered((prev) => !prev);
                  animateSpecimenSettle(spreadTableRef.current, shouldAnimate);
                }}
                aria-pressed={dateFiltered}
                className="be-focus-ring be-btn-paper w-full min-h-[44px] px-3.5 py-2 rounded-sm text-xs font-semibold text-left flex items-center justify-between"
              >
                <span>{dateFiltered ? 'Filtered Date Range' : 'Full Account History'}</span>
                <span className="be-font-mono text-[var(--be-copper)]">
                  {dateFiltered ? 'Show All' : 'Filter Dates'}
                </span>
              </button>
              <p className="text-[11px] text-[var(--be-text-secondary)] leading-relaxed">
                {dateFiltered
                  ? 'Shows brought-forward opening balance cleanly at the top for selected dates.'
                  : 'Full statements calculate running balances cleanly from the first transaction.'}
              </p>
            </div>
          </div>

          {/* Right Page Leaf: Date-Order Statement */}
          <div className="lg:col-span-8 be-spread-right p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--be-border)]">
              <span className="be-font-mono text-xs font-semibold text-[var(--be-text-primary)]">
                Passbook Entries (Date Order)
              </span>

              <div
                role="tablist"
                aria-label="Filter Khata entries"
                className="flex flex-wrap gap-4"
              >
                {KHATA_FILTERS.map((tab, idx) => {
                  const isSelected = filterMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-controls="khata-table-panel"
                      tabIndex={isSelected ? 0 : -1}
                      onClick={() => handleFilterChange(tab.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`be-focus-ring relative min-h-[44px] sm:min-h-[36px] py-1.5 text-xs transition-colors ${
                        isSelected
                          ? 'text-[var(--be-copper)] font-bold'
                          : 'text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] font-medium'
                      }`}
                    >
                      {tab.label}
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--be-copper)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              id="khata-table-panel"
              ref={spreadTableRef}
              role="tabpanel"
              className="overflow-x-auto mt-3"
            >
              <table className="w-full min-w-[540px] text-left border-collapse be-font-mono text-xs">
                <thead>
                  <tr className="border-b border-[var(--be-border-strong)] text-[10px] uppercase text-[var(--be-text-tertiary)]">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 px-2 font-medium">Voucher</th>
                    <th className="py-2 px-2 font-medium">Mode / Context</th>
                    <th className="py-2 px-2 font-medium text-right">Debit</th>
                    <th className="py-2 px-2 font-medium text-right">Credit</th>
                    <th className="py-2 pl-3 font-medium text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--be-border)]">
                  {visibleRows.map((row) => (
                    <tr key={row.id} data-specimen-row>
                      <td className="py-2.5 pr-3 text-[var(--be-text-secondary)]">{row.dateLabel}</td>
                      <td className="py-2.5 px-2 font-semibold text-[var(--be-text-primary)]">
                        {row.reference}
                        <span className="block font-sans text-[10px] font-normal text-[var(--be-text-tertiary)]">
                          {row.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-[var(--be-text-secondary)]">{row.mode || '-'}</td>
                      <td className="py-2.5 px-2 text-right">
                        {row.debit > 0 ? formatINR(row.debit) : '-'}
                      </td>
                      <td className="py-2.5 px-2 text-right text-[var(--be-steel)] font-medium">
                        {row.credit > 0 ? formatINR(row.credit) : '-'}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-[var(--be-text-primary)]">
                        {formatINR(Math.abs(row.runningBalance))}{' '}
                        <span className="text-[var(--be-copper)]">
                          ({row.runningBalance >= 0 ? 'Dr' : 'Cr'})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
