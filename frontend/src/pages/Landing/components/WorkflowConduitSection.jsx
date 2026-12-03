import React, { useState, useRef } from 'react';
import { WORKFLOW_STAGES } from '../data/features';
import { useMotionConfig } from '../../../hooks';
import { animateSpecimenSettle } from '../data/landingMotion';

export default function WorkflowConduitSection() {
  const [selectedId, setSelectedId] = useState(WORKFLOW_STAGES[0].id);
  const detailPanelRef = useRef(null);
  const tabRefs = useRef([]);
  const { shouldAnimate } = useMotionConfig();

  const activeStage =
    WORKFLOW_STAGES.find((stage) => stage.id === selectedId) || WORKFLOW_STAGES[0];

  const handleSelectStage = (stageId) => {
    setSelectedId(stageId);
    animateSpecimenSettle(detailPanelRef.current, shouldAnimate);
  };

  const handleStepKeyDown = (e, currentIdx) => {
    let nextIdx = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIdx = (currentIdx + 1) % WORKFLOW_STAGES.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIdx = (currentIdx - 1 + WORKFLOW_STAGES.length) % WORKFLOW_STAGES.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = WORKFLOW_STAGES.length - 1;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      handleSelectStage(WORKFLOW_STAGES[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section id="workflows" className="material-linen-twill py-16 sm:py-24 border-y border-[var(--be-border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Editorial Header */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-end mb-10 sm:mb-14">
          <div className="lg:col-span-7">
            <h2 className="be-font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
              One clean flow from purchase bill to payment collection.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
              When stock arrives, a bill is raised, or a customer pays by UPI, every register updates together automatically. Select a step to inspect.
            </p>
          </div>
        </div>

        {/* Asymmetric Split Index: Ruled Steps Left, Printed Register Proof Right (Zero horizontal 5-box bars) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left 5 Columns: Horizontal-Ruled Vertical Index */}
          <div
            role="tablist"
            aria-label="Daily billing and inventory workflow"
            className="lg:col-span-5 border-y border-[var(--be-border-strong)] divide-y divide-[var(--be-border)]"
          >
            {WORKFLOW_STAGES.map((stage, idx) => {
              const isSelected = stage.id === activeStage.id;
              return (
                <button
                  key={stage.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls="workflow-detail-stage"
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleSelectStage(stage.id)}
                  onKeyDown={(e) => handleStepKeyDown(e, idx)}
                  className={`be-focus-ring w-full text-left py-4 pr-3 min-h-[56px] transition-[padding,border-color,color] duration-150 flex items-baseline gap-4 border-l-2 ${
                    isSelected
                      ? 'border-l-[var(--be-copper)] pl-4 text-[var(--be-text-primary)]'
                      : 'border-l-transparent pl-1 text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] hover:pl-2'
                  }`}
                >
                  <span
                    className={`be-font-mono text-xs shrink-0 ${
                      isSelected ? 'font-bold text-[var(--be-copper)]' : 'text-[var(--be-text-tertiary)]'
                    }`}
                  >
                    {stage.stepNo}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm sm:text-base font-semibold text-[var(--be-text-primary)] leading-snug">
                      {stage.title}
                    </span>
                    <span className="block text-xs text-[var(--be-text-secondary)] mt-0.5">
                      {stage.trigger}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right 7 Columns: Printed Paper Proof Sheet */}
          <div className="lg:col-span-7">
            <div
              id="workflow-detail-stage"
              ref={detailPanelRef}
              role="tabpanel"
              className="be-paper-sheet rounded-[2px] p-6 sm:p-8 space-y-6"
            >
              <div data-specimen-row className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b-2 border-[var(--be-text-primary)]">
                <span className="be-font-mono text-xs font-bold uppercase tracking-wider text-[var(--be-copper)]">
                  Step {activeStage.stepNo} · {activeStage.trigger}
                </span>
                <span className="be-font-mono text-[11px] text-[var(--be-text-tertiary)]">
                  {activeStage.exampleLabel}
                </span>
              </div>

              <div data-specimen-row className="space-y-2.5">
                <h3 className="be-font-display text-2xl sm:text-[1.75rem] font-bold text-[var(--be-text-primary)] leading-tight">
                  {activeStage.title}
                </h3>
                <p className="text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
                  {activeStage.detail}
                </p>
              </div>

              {/* Ruled Shop Example Ledger */}
              <div data-specimen-row className="border-y border-[var(--be-border)] divide-y divide-[var(--be-border)] be-font-mono text-xs">
                {activeStage.exampleRows.map(([label, val]) => (
                  <div key={label} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[var(--be-text-secondary)]">{label}</span>
                    <span className="font-semibold text-[var(--be-text-primary)] text-right">{val}</span>
                  </div>
                ))}
              </div>

              <div data-specimen-row className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--be-text-secondary)]">
                  {activeStage.dbEffect}
                </span>
                <span className="be-font-mono font-semibold text-[var(--be-steel)]">
                  {activeStage.specTag}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
