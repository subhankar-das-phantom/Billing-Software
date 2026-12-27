import React, { useState, useRef, useMemo } from 'react';
import { Layers, GitFork, AlertCircle } from 'lucide-react';
import { useMotionConfig } from '../../../hooks';
import { animateSpecimenSettle } from '../data/landingMotion';
import { simulateBatchAllocation, formatINR } from '../data/specimenLogic';

const DEMO_BATCHES = [
  {
    id: 'b1',
    batchNo: 'B24-0918',
    expiryLabel: '09/26',
    expiryIso: '2026-09-30',
    createdAtIso: '2025-01-10',
    rate: 78.0,
    mrp: 110.0,
    gstPercent: 12,
    remainingQty: 40,
    isActive: true,
  },
  {
    id: 'b2',
    batchNo: 'B25-0114',
    expiryLabel: '01/27',
    expiryIso: '2027-01-31',
    createdAtIso: '2025-02-14',
    rate: 86.5,
    mrp: 124.0,
    gstPercent: 12,
    remainingQty: 65,
    isActive: true,
  },
  {
    id: 'b3',
    batchNo: 'B25-0602',
    expiryLabel: '06/27',
    expiryIso: '2027-06-30',
    createdAtIso: '2025-05-01',
    rate: 86.5,
    mrp: 124.0,
    gstPercent: 12,
    remainingQty: 90,
    isActive: true,
  },
];

export default function BatchFifoAtelier() {
  const [mode, setMode] = useState('fifo');
  const [requestedQty, setRequestedQty] = useState(55);
  const [manualMap, setManualMap] = useState({ b1: 15, b2: 20, b3: 20 });
  const outputRef = useRef(null);
  const { shouldAnimate } = useMotionConfig();

  const simulation = useMemo(
    () =>
      simulateBatchAllocation({
        batches: DEMO_BATCHES,
        requestedQty,
        mode,
        manualQuantities: manualMap,
        schemeDiscount: 0,
      }),
    [requestedQty, mode, manualMap]
  );

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    animateSpecimenSettle(outputRef.current, shouldAnimate);
  };

  const handleQtyStep = (delta) => {
    const nextQty = Math.min(180, Math.max(10, requestedQty + delta));
    setRequestedQty(nextQty);
    animateSpecimenSettle(outputRef.current, shouldAnimate);
  };

  const handleManualInput = (batchId, raw) => {
    const parsed = raw === '' ? 0 : Number(raw);
    setManualMap((prev) => ({ ...prev, [batchId]: parsed }));
    animateSpecimenSettle(outputRef.current, shouldAnimate);
  };

  return (
    <section
      id="inventory"
      className="material-graphite-mineral py-16 sm:py-24 border-b border-[var(--be-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left 7 Columns: Hardware Bench Simulation (Inverse from Billing Atelier) */}
          <div className="lg:col-span-7 order-2 lg:order-1">
            <div className="be-folio-plate rounded-[2px] p-5 sm:p-7 space-y-5">
              {/* Top Bench Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[var(--be-border)]">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[var(--be-copper)]" aria-hidden="true" />
                  <span className="text-xs sm:text-sm font-semibold text-[var(--be-text-primary)]">
                    Batch Stock Simulator
                  </span>
                </div>

                {/* Auto Expiry vs Manual Switch */}
                <div className="inline-flex border border-[var(--be-border-strong)] rounded-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('fifo')}
                    className={`be-focus-ring min-h-[44px] sm:min-h-[36px] px-3 text-xs font-medium transition-colors ${
                      mode === 'fifo'
                        ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] font-semibold'
                        : 'bg-[var(--be-surface-muted)] text-[var(--be-text-primary)] hover:bg-[var(--be-bg)]'
                    }`}
                  >
                    Oldest Expiry First
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('manual')}
                    className={`be-focus-ring min-h-[44px] sm:min-h-[36px] px-3 text-xs font-medium border-l border-[var(--be-border-strong)] transition-colors ${
                      mode === 'manual'
                        ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] font-semibold'
                        : 'bg-[var(--be-surface-muted)] text-[var(--be-text-primary)] hover:bg-[var(--be-bg)]'
                    }`}
                  >
                    Pick Manually
                  </button>
                </div>
              </div>

              {/* Requested Qty Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--be-border)]">
                <div>
                  <span className="text-xs font-semibold text-[var(--be-text-primary)]">
                    Units Sold at Counter
                  </span>
                  <span className="block be-font-mono text-[11px] text-[var(--be-text-secondary)]">
                    Ordered automatically from nearest expiry date
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleQtyStep(-15)}
                    className="be-focus-ring be-btn-paper min-w-[44px] min-h-[44px] sm:min-h-[36px] rounded-sm be-font-mono text-xs font-semibold px-2.5"
                    aria-label="Decrease dispatch quantity by 15"
                  >
                    -15
                  </button>
                  <span className="be-font-mono text-sm font-bold text-[var(--be-copper)] px-2 min-w-[60px] text-center">
                    {requestedQty} qty
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQtyStep(15)}
                    className="be-focus-ring be-btn-paper min-w-[44px] min-h-[44px] sm:min-h-[36px] rounded-sm be-font-mono text-xs font-semibold px-2.5"
                    aria-label="Increase dispatch quantity by 15"
                  >
                    +15
                  </button>
                </div>
              </div>

              {/* Active Batch Table (overflow-x-auto for 320px/360px safety) */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse be-font-mono text-xs">
                  <thead>
                    <tr className="border-b border-[var(--be-border-strong)] text-[10px] uppercase text-[var(--be-text-tertiary)]">
                      <th className="py-2 pr-3 font-medium">Batch Lot</th>
                      <th className="py-2 px-2 font-medium">Expiry</th>
                      <th className="py-2 px-2 font-medium text-right">Rate / MRP</th>
                      <th className="py-2 px-2 font-medium text-right">Stock</th>
                      <th className="py-2 pl-2 font-medium text-right">Allocated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--be-border)]">
                    {simulation.sortedBatches.map((batch) => {
                      const alloc = simulation.allocations.find((a) => a.batchId === batch.id);
                      const allocatedQty = alloc ? alloc.take : 0;
                      return (
                        <tr key={batch.id}>
                          <td className="py-2.5 pr-3 font-semibold text-[var(--be-text-primary)]">
                            {batch.batchNo}
                          </td>
                          <td className="py-2.5 px-2 text-[var(--be-text-secondary)]">
                            {batch.expiryLabel}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatINR(batch.rate)} / {formatINR(batch.mrp)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-[var(--be-text-secondary)]">
                            {batch.remainingQty}
                          </td>
                          <td className="py-2.5 pl-2 text-right">
                            {mode === 'fifo' ? (
                                <span
                                className={`font-semibold ${
                                  allocatedQty > 0
                                    ? 'text-[var(--be-copper)]'
                                    : 'text-[var(--be-text-tertiary)]'
                                }`}
                              >
                                {allocatedQty > 0 ? `${allocatedQty} sold` : '0'}
                              </span>
                            ) : (
                              <input
                                type="number"
                                min={0}
                                max={batch.remainingQty}
                                step={1}
                                value={manualMap[batch.id] ?? 0}
                                onChange={(e) => handleManualInput(batch.id, e.target.value)}
                                aria-label={`Manual allocation for batch ${batch.batchNo}`}
                                className="be-focus-ring w-16 min-h-[44px] sm:min-h-[34px] px-2 py-1 text-right bg-[var(--be-bg)] border border-[var(--be-border-strong)] rounded-sm text-xs text-[var(--be-text-primary)]"
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Validation Error Strip (allocateManualStock parity) */}
              {!simulation.isValid && (
                <div
                  className="p-3 border border-[var(--be-copper)] bg-[var(--be-copper-subtle)] flex items-start gap-2 text-xs text-[var(--be-text-primary)]"
                  role="alert"
                >
                  <AlertCircle className="w-4 h-4 text-[var(--be-copper)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{simulation.validationErrors.join(' ')}</span>
                </div>
              )}

              {/* Printed Invoice Lines Output */}
              <div ref={outputRef} className="pt-4 border-t border-[var(--be-border-strong)] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--be-text-primary)]">
                    <GitFork className="w-3.5 h-3.5 text-[var(--be-steel)]" aria-hidden="true" />
                    Printed Lines on Customer Bill
                  </span>
                  <span className="be-font-mono text-[11px] text-[var(--be-steel)]">
                    {simulation.printedRows.length} bill line{simulation.printedRows.length === 1 ? '' : 's'}
                  </span>
                </div>

                {simulation.printedRows.length > 0 ? (
                  <div className="divide-y divide-[var(--be-border)] border-y border-[var(--be-border)] be-font-mono text-[11px]">
                    {simulation.printedRows.map((row, idx) => (
                      <div
                        key={row.key}
                        data-specimen-row
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-semibold text-[var(--be-text-primary)]">
                            Line {idx + 1} · Batches {row.batchNos.join(' + ')}
                          </span>
                          <span className="block text-[10px] text-[var(--be-text-secondary)] mt-0.5">
                            {row.batchNos.length > 1
                              ? 'Same rate & MRP — combined neatly on one line'
                              : `MRP ${formatINR(row.mrp)} · ${row.gstPercent}% GST`}
                          </span>
                        </div>
                        <span className="font-semibold text-[var(--be-copper)]">
                          {row.quantity} qty @ {formatINR(row.rate)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--be-text-secondary)]">
                    Pick at least 1 unit across batches to preview the invoice lines.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Business Explanation */}
          <div className="lg:col-span-5 order-1 lg:order-2 space-y-5">
            <h2 className="be-font-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
              Sell older stock first — without ever mixing up MRPs.
            </h2>

            <p className="text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
              New stock shipments often arrive with revised MRPs or different purchase costs. Bharat Enterprise automatically deducts your earliest-expiring stock first while keeping different MRPs cleanly separated on the bill.
            </p>

            <div className="pt-2 space-y-4 border-t border-[var(--be-border)] text-xs sm:text-sm">
              <div>
                <h3 className="font-semibold text-[var(--be-text-primary)]">
                  Combined When Rate & MRP Match
                </h3>
                <p className="text-[var(--be-text-secondary)] mt-1 leading-relaxed">
                  Batches <span className="be-font-mono text-[var(--be-text-primary)]">B25-0114</span> and{' '}
                  <span className="be-font-mono text-[var(--be-text-primary)]">B25-0602</span> carry the same price and MRP, so inventory updates both lots while your customer sees one tidy line.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--be-border)]">
                <h3 className="font-semibold text-[var(--be-text-primary)]">
                  Auto-Split Whenever MRP Changes
                </h3>
                <p className="text-[var(--be-text-secondary)] mt-1 leading-relaxed">
                  When a sale crosses from <span className="be-font-mono text-[var(--be-copper)]">B24-0918</span> (MRP ₹110) into <span className="be-font-mono text-[var(--be-text-primary)]">B25-0114</span> (MRP ₹124), Bharat Enterprise splits them onto separate bill rows automatically.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
