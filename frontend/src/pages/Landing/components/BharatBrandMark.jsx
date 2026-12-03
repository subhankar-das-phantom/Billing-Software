import React from 'react';

/**
 * Engraved statutory seal monogram for Bharat Enterprise.
 * Built for the Intaglio Fiscal Folio identity across Light cotton paper and Dark graphite grounds.
 */
export default function BharatBrandMark({ size = 'md', showWordmark = true, className = '' }) {
  const iconBoxSize =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-10 h-10' : 'w-9 h-9';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconBoxSize} shrink-0`}
        aria-hidden="true"
      >
        {/* Outer folio frame */}
        <rect
          x="2"
          y="2"
          width="32"
          height="32"
          rx="4"
          fill="var(--be-surface)"
          stroke="var(--be-border-strong)"
          strokeWidth="1.4"
        />
        {/* Inner engraved register rule */}
        <rect
          x="5.5"
          y="5.5"
          width="25"
          height="25"
          rx="2"
          stroke="var(--be-border)"
          strokeWidth="1"
        />
        {/* Statutory copper ledger binding line */}
        <line
          x1="10.5"
          y1="8.5"
          x2="10.5"
          y2="27.5"
          stroke="var(--be-copper)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Upper and lower ledger registers forming crisp geometric B */}
        <path
          d="M14 10H22C24.5 10 26 11.4 26 13.6C26 15.8 24.5 17.3 22 17.3H14"
          stroke="var(--be-text-primary)"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M14 17.3H22.8C25.5 17.3 27 18.9 27 21.6C27 24.3 25.5 26 22.8 26H14"
          stroke="var(--be-text-primary)"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Steel column hairline */}
        <line
          x1="17.5"
          y1="10"
          x2="17.5"
          y2="26"
          stroke="var(--be-steel)"
          strokeWidth="1.2"
        />
      </svg>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="be-font-display text-[19px] sm:text-[21px] font-bold tracking-tight text-[var(--be-text-primary)]">
            Bharat
          </span>
          <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--be-text-secondary)] mt-0.5">
            Enterprise
          </span>
        </span>
      )}
    </span>
  );
}
