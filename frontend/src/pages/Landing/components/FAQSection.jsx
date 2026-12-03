import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FAQS } from '../data/faqs';
import { useTrialDaysQuery } from '../../../features/saas/queries/useSubscriptionPlansQuery';

export default function FAQSection() {
  const trialDays = useTrialDaysQuery();
  const [openIndex, setOpenIndex] = useState(0);

  const toggleFAQ = (index) => {
    setOpenIndex((prev) => (prev === index ? null : index));
  };

  return (
    <section
      id="faq"
      className="material-ledger-ruled py-16 sm:py-24 border-b border-[var(--be-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left 4 Columns: Section Lead */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="be-font-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
              Common questions on billing, batches, and Khata.
            </h2>
            <p className="text-sm text-[var(--be-text-secondary)] leading-relaxed">
              Straightforward answers on how billing, expiry tracking, printing, and party accounts work inside Bharat Enterprise.
            </p>
          </div>

          {/* Right 8 Columns: Hairline-Ruled CSS-Grid 0fr -> 1fr Disclosure Rows */}
          <div className="lg:col-span-8 border-y border-[var(--be-border-strong)] divide-y divide-[var(--be-border)] bg-[var(--be-surface)] px-4 sm:px-6">
            {FAQS.map((faq, idx) => {
              const isOpen = openIndex === idx;
              const panelId = `faq-panel-${idx}`;
              const answerText = faq.answer.replace(
                /initial trial period/g,
                `initial ${trialDays}-day trial period`
              );

              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    onClick={() => toggleFAQ(idx)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="be-focus-ring w-full min-h-[56px] py-4 sm:py-5 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="text-sm sm:text-base font-semibold text-[var(--be-text-primary)]">
                      {faq.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--be-copper)] shrink-0 transition-transform duration-200 pointer-events-none ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  <div
                    id={panelId}
                    className="be-accordion-grid"
                    data-open={isOpen ? 'true' : 'false'}
                  >
                    <div className="be-accordion-inner">
                      <p className="pb-5 text-xs sm:text-sm text-[var(--be-text-secondary)] leading-relaxed max-w-3xl">
                        {answerText}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
