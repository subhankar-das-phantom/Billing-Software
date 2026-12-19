import React from 'react';
import { Link } from 'react-router-dom';
import { AUTH_ACTIONS } from '../data/navigation';
import { useSubscriptionPlansQuery } from '../../../features/saas/queries/useSubscriptionPlansQuery';

export default function ClosingColophon() {
  const { data: plansData, isError } = useSubscriptionPlansQuery();
  const trialDays = plansData?.trialDays ?? 14;
  const minStartingPrice = plansData?.minStartingPrice ?? 299;

  return (
    <section className="material-graphite-mineral py-20 sm:py-28 border-b border-[var(--be-border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl space-y-6">
          <h2 className="be-font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-[-0.03em] leading-[1.04] text-[var(--be-text-primary)]">
            Run faster billing counters, stop expiry loss, and keep every Khata clear.
          </h2>

          <p className="text-sm sm:text-base lg:text-lg text-[var(--be-text-secondary)] leading-relaxed max-w-2xl">
            Manage batch stock, print A4 or thermal bills in seconds, and stay on top of party payments in one dependable workspace.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
            <Link
              to={AUTH_ACTIONS.register.href}
              className="be-focus-ring be-btn-copper min-h-[44px] px-7 py-3 rounded-sm text-sm sm:text-base font-semibold inline-flex items-center justify-center"
            >
              {`Start ${trialDays}-Day Free Trial`}
            </Link>
            <Link
              to={AUTH_ACTIONS.login.href}
              className="be-focus-ring be-btn-paper min-h-[44px] px-7 py-3 rounded-sm text-sm sm:text-base font-medium inline-flex items-center justify-center"
            >
              {AUTH_ACTIONS.login.label}
            </Link>
          </div>

          <div className="pt-4 border-t border-[var(--be-border)] flex flex-wrap items-center gap-x-3 gap-y-2 be-font-mono text-xs text-[var(--be-text-secondary)]">
            <span>{!isError && trialDays ? `${trialDays}-day free trial` : 'Free trial included'}</span>
            <span className="text-[var(--be-border-strong)]" aria-hidden="true">·</span>
            <span>GST-ready CGST, SGST & IGST bills</span>
            <span className="text-[var(--be-border-strong)]" aria-hidden="true">·</span>
            <span>
              {!isError && minStartingPrice
                ? `Plans from ₹${minStartingPrice.toLocaleString('en-IN')}/mo`
                : 'Flexible monthly plans'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
