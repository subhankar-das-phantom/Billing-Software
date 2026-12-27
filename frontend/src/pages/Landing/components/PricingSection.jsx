import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Check, AlertCircle } from 'lucide-react';
import { useSubscriptionPlansQuery } from '../../../features/saas/queries/useSubscriptionPlansQuery';
import { FEATURE_LABELS } from '../../../saas/features';
import { CANONICAL_PLANS, DURATION_DISCOUNTS } from '../data/features';

export default function PricingSection() {
  const [selectedDuration, setSelectedDuration] = useState(1);
  const { data: apiPlans, isError } = useSubscriptionPlansQuery();
  const hasValidPlans = Array.isArray(apiPlans) && apiPlans.length > 0;
  const isProduction = !import.meta.env.DEV;

  const trialDays = apiPlans?.trialDays ?? 14;
  const minStartingPrice = apiPlans?.minStartingPrice ?? 299;

  const durationOptions = useMemo(() => {
    if (apiPlans?.[0]?.pricing?.length > 0) {
      return apiPlans[0].pricing.map((tier) => {
        const m = tier.durationMonths;
        let label = `${m} Months`;
        if (m === 1) label = 'Monthly';
        else if (m === 3) label = '3 Months';
        else if (m === 6) label = '6 Months';
        else if (m === 12) label = 'Annual';

        return {
          durationMonths: m,
          label,
          discountPercent: tier.savingsPercent || 0,
        };
      });
    }
    return DURATION_DISCOUNTS;
  }, [apiPlans]);

  const currentDurationRule = useMemo(() => {
    return (
      durationOptions.find((d) => d.durationMonths === selectedDuration) ||
      durationOptions[0]
    );
  }, [durationOptions, selectedDuration]);

  const displayPlans = useMemo(() => {
    if (apiPlans && Array.isArray(apiPlans) && apiPlans.length > 0) {
      return apiPlans.map((apiPlan, pIdx) => {
        const pricingTier = apiPlan.pricing?.find(
          (p) => p.durationMonths === selectedDuration
        );

        const effectiveMonthly = pricingTier
          ? pricingTier.effectiveMonthlyPrice
          : Math.round(
              apiPlan.baseMonthlyPrice *
                (1 - currentDurationRule.discountPercent / 100)
            );

        const totalPrice = pricingTier
          ? pricingTier.finalPrice
          : effectiveMonthly * selectedDuration;

        const isBusiness =
          apiPlan.code?.toLowerCase() === 'business' ||
          apiPlan.name?.toLowerCase().includes('business');

        let features = [];
        if (Array.isArray(apiPlan.features) && apiPlan.features.length > 0) {
          if (pIdx > 0 && apiPlans[pIdx - 1]?.features) {
            const prevPlan = apiPlans[pIdx - 1];
            const prevFeatureSet = new Set(prevPlan.features || []);
            const incrementalFeatures = apiPlan.features.filter(
              (f) => !prevFeatureSet.has(f)
            );
            features = [
              `All ${prevPlan.name} capabilities`,
              ...incrementalFeatures.map(
                (f) => FEATURE_LABELS[f] || f.replace(/_/g, ' ')
              ),
            ];
          } else {
            features = apiPlan.features.map(
              (f) => FEATURE_LABELS[f] || f.replace(/_/g, ' ')
            );
          }
        } else {
          const fallback = CANONICAL_PLANS[pIdx] || CANONICAL_PLANS[0];
          features = fallback.features;
        }

        return {
          id: apiPlan._id || apiPlan.code?.toLowerCase(),
          code: apiPlan.code,
          name: apiPlan.name,
          description:
            apiPlan.description ||
            (apiPlan.code?.toLowerCase() === 'starter'
              ? 'Essential billing and customer management.'
              : apiPlan.code?.toLowerCase() === 'business'
              ? 'Comprehensive workflow suite with khata and inventory.'
              : 'Full enterprise suite with team access and analytics.'),
          baseMonthlyPrice: apiPlan.baseMonthlyPrice,
          effectiveMonthly,
          totalPrice,
          features,
          popular: isBusiness,
          ctaText: isBusiness ? 'Choose Business' : `Select ${apiPlan.name}`,
        };
      });
    }

    return CANONICAL_PLANS.map((plan) => {
      const discount = currentDurationRule.discountPercent;
      const effectiveMonthly = Math.round(
        plan.baseMonthlyPrice * (1 - discount / 100)
      );
      const totalPrice = effectiveMonthly * selectedDuration;

      return {
        ...plan,
        effectiveMonthly,
        totalPrice,
      };
    });
  }, [apiPlans, selectedDuration, currentDurationRule]);

  if (!hasValidPlans && isError && isProduction) {
    return (
      <section id="pricing" className="material-paper-laid py-16 sm:py-24 border-b border-[var(--be-border)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="be-folio-plate p-8 sm:p-12 space-y-4">
            <AlertCircle className="w-6 h-6 text-[var(--be-copper)] mx-auto" aria-hidden="true" />
            <h2 className="be-font-display text-2xl sm:text-3xl font-bold text-[var(--be-text-primary)]">
              Loading Latest Plan Rates
            </h2>
            <p className="text-sm text-[var(--be-text-secondary)] max-w-lg mx-auto leading-relaxed">
              Plan pricing is loading right now. You can start your free trial immediately or email support if you need setup help.
            </p>
            <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to="/register"
                className="be-focus-ring be-btn-copper w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center px-6 py-2.5 text-sm font-semibold rounded-sm"
              >
                Start Free Trial
              </Link>
              <a
                href="mailto:support.bharatenterprise@gmail.com"
                className="be-focus-ring be-btn-paper w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center px-6 py-2.5 text-sm font-medium rounded-sm"
              >
                support.bharatenterprise@gmail.com
              </a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="pricing" className="material-paper-laid py-16 sm:py-24 border-b border-[var(--be-border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Heading + Duration Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-12">
          <div className="max-w-2xl">
            <h2 className="be-font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-[-0.025em] leading-[1.08] text-[var(--be-text-primary)]">
              Simple monthly plans starting at ₹{minStartingPrice.toLocaleString('en-IN')}/month.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[var(--be-text-secondary)] leading-relaxed">
              Every plan includes GST invoice billing and A4 or thermal printing. Save up to 20% when you choose an annual plan.
            </p>
          </div>

          <div
            className="grid grid-cols-2 sm:inline-flex border border-[var(--be-border-strong)] bg-[var(--be-surface)] rounded-sm overflow-hidden shrink-0"
            role="group"
            aria-label="Billing duration selector"
          >
            {durationOptions.map((discount) => {
              const isSelected = selectedDuration === discount.durationMonths;
              return (
                <button
                  key={discount.durationMonths}
                  type="button"
                  onClick={() => setSelectedDuration(discount.durationMonths)}
                  aria-pressed={isSelected}
                  className={`be-focus-ring min-h-[44px] px-3.5 py-2 text-xs font-medium border-b sm:border-b-0 border-r last:border-r-0 border-[var(--be-border)] transition-colors ${
                    isSelected
                      ? 'bg-[var(--be-copper)] text-[var(--be-copper-ink)] font-semibold'
                      : 'bg-[var(--be-surface)] text-[var(--be-text-primary)] hover:bg-[var(--be-surface-muted)]'
                  }`}
                >
                  <span>{discount.label}</span>
                  {discount.discountPercent > 0 && (
                    <span className="ml-1.5 be-font-mono text-[10px] opacity-90">
                      (-{discount.discountPercent}%)
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sculptural Ruled 3-Column Tariff Sheet (zero glowing SaaS card templates) */}
        <div className="border-y border-[var(--be-border-strong)] bg-[var(--be-surface)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--be-border)]">
          {displayPlans.map((plan) => (
            <div
              key={plan.id}
              className={`p-6 sm:p-8 flex flex-col justify-between ${
                plan.popular
                  ? 'border-t-[3px] border-t-[var(--be-copper)] bg-[var(--be-surface-muted)]/55'
                  : ''
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-[var(--be-border)]">
                  <h3 className="be-font-display text-2xl font-bold text-[var(--be-text-primary)]">
                    {plan.name}
                  </h3>
                  {plan.popular && (
                    <span className="be-font-mono text-[10px] uppercase tracking-wider font-semibold text-[var(--be-copper)]">
                      Most Popular
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-[var(--be-text-secondary)] mt-3 min-h-[40px] leading-relaxed">
                  {plan.description}
                </p>

                <div className="py-5 my-4 border-y border-[var(--be-border)]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="be-font-mono text-3xl sm:text-4xl font-bold text-[var(--be-text-primary)]">
                      ₹{plan.effectiveMonthly.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-[var(--be-text-secondary)]">/ month</span>
                  </div>
                  {selectedDuration > 1 && (
                    <p className="be-font-mono text-[11px] text-[var(--be-steel)] mt-1.5">
                      Billed ₹{plan.totalPrice.toLocaleString('en-IN')} per {selectedDuration} months
                    </p>
                  )}
                </div>

                <ul className="space-y-2.5 text-xs sm:text-sm text-[var(--be-text-primary)]">
                  {plan.features.map((feature, fIdx) => (
                    <li key={fIdx} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[var(--be-copper)] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-7 mt-7 border-t border-[var(--be-border)]">
                <Link
                  to={`/register?plan=${plan.code?.toLowerCase() || plan.id}`}
                  className={`be-focus-ring w-full min-h-[44px] flex items-center justify-center px-4 py-2.5 rounded-sm text-sm font-semibold ${
                    plan.popular ? 'be-btn-copper' : 'be-btn-paper'
                  }`}
                >
                  {plan.ctaText}
                </Link>
                <p className="text-center be-font-mono text-[11px] text-[var(--be-text-secondary)] mt-2.5">
                  {!isError && trialDays ? `Includes ${trialDays}-day trial` : 'Initial trial included'}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
