import React from 'react';
import { RBAC_SPECS } from '../data/features';

const SAMPLE_MONTHS = [
  { label: 'May', salesH: 64, colH: 54 },
  { label: 'Jun', salesH: 72, colH: 60 },
  { label: 'Jul', salesH: 68, colH: 63 },
  { label: 'Aug', salesH: 84, colH: 74 },
  { label: 'Sep', salesH: 78, colH: 71 },
  { label: 'Oct', salesH: 92, colH: 85 },
];

const GST_SLABS = [
  { slab: '0%', widthPct: 16, toneVar: 'var(--be-border-strong)' },
  { slab: '5%', widthPct: 48, toneVar: 'var(--be-copper-ramp-2)' },
  { slab: '12%', widthPct: 86, toneVar: 'var(--be-copper)' },
  { slab: '18%', widthPct: 58, toneVar: 'var(--be-steel)' },
  { slab: '28%', widthPct: 22, toneVar: 'var(--be-copper-ramp-1)' },
];

export default function TelemetryGovernanceSection() {
  return (
    <section
      id="analytics"
      className="material-linen-twill py-16 sm:py-24 border-b border-[var(--be-border)]"
    >
      <div id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left 6 Columns: Harmonized SVG Operational Figure (zero neon, labeled illustrative) */}
          <div className="lg:col-span-6 space-y-5">
            <h2 className="be-font-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
              Monthly sales, collections, and 5-slab GST totals at a glance.
            </h2>

            <div className="be-folio-plate rounded-[2px] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--be-border)]">
                <span className="text-xs font-semibold text-[var(--be-text-primary)]">
                  Monthly Sales vs Payments & GST Slabs
                </span>
                <span className="be-font-mono text-[11px] text-[var(--be-text-tertiary)]">
                  Sample report preview
                </span>
              </div>

              {/* Clean Responsive SVG Histogram */}
              <svg
                viewBox="0 0 520 185"
                className="w-full h-auto"
                role="img"
                aria-label="Illustrative sales vs collections comparison across six months"
              >
                {/* Baseline Hairline */}
                <line x1="20" y1="150" x2="500" y2="150" stroke="var(--be-border-strong)" strokeWidth="1" />
                <line x1="20" y1="95" x2="500" y2="95" stroke="var(--be-border)" strokeWidth="1" strokeDasharray="3 3" />
                <line x1="20" y1="40" x2="500" y2="40" stroke="var(--be-border)" strokeWidth="1" strokeDasharray="3 3" />

                {SAMPLE_MONTHS.map((m, idx) => {
                  const baseX = 46 + idx * 76;
                  const sTop = 150 - m.salesH * 1.15;
                  const cTop = 150 - m.colH * 1.15;
                  return (
                    <g key={m.label}>
                      <rect
                        x={baseX}
                        y={sTop}
                        width="18"
                        height={m.salesH * 1.15}
                        fill="var(--be-copper)"
                      />
                      <rect
                        x={baseX + 22}
                        y={cTop}
                        width="18"
                        height={m.colH * 1.15}
                        fill="var(--be-steel)"
                      />
                      <text
                        x={baseX + 20}
                        y="170"
                        textAnchor="middle"
                        fill="var(--be-text-secondary)"
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {m.label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Legend & 5-Slab Breakdown */}
              <div className="pt-2 border-t border-[var(--be-border)] space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--be-text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 inline-block bg-[var(--be-copper)]" aria-hidden="true" />
                    Invoiced Sales
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 inline-block bg-[var(--be-steel)]" aria-hidden="true" />
                    Recorded Collections
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-2 pt-1 be-font-mono text-[11px]">
                  {GST_SLABS.map((item) => (
                    <div key={item.slab}>
                      <div className="flex justify-between text-[var(--be-text-secondary)] mb-1">
                        <span>{item.slab}</span>
                      </div>
                      <div className="h-1.5 bg-[var(--be-surface-muted)] w-full overflow-hidden">
                        <div
                          className="h-full"
                          style={{ width: `${item.widthPct}%`, backgroundColor: item.toneVar }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right 6 Columns: Ruled Accountability & Operational Governance (No 6-Card Grid) */}
          <div className="lg:col-span-6 space-y-5">
            <div>
              <h2 className="be-font-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
                Keep counter staff fast while protecting owner reports.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
                Let cashiers and delivery staff work without friction while locking purchase prices, margins, deletions, and business settings strictly for owners.
              </p>
            </div>

            <div className="divide-y divide-[var(--be-border)] border-y border-[var(--be-border-strong)]">
              {RBAC_SPECS.map((spec) => (
                <div key={spec.title} className="py-4 space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-semibold text-[var(--be-text-primary)]">
                      {spec.title}
                    </h3>
                    <span className="be-font-mono text-[11px] text-[var(--be-steel)]">
                      {spec.meta}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--be-text-secondary)] leading-relaxed">
                    {spec.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
