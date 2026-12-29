import React from 'react';

/**
 * Lightweight, zero-lag formatted counter using Indian numbering ('en-IN').
 * Eliminates CPU-heavy Framer Motion spring loops and frame ticking while
 * preserving exact decimal/paise precision.
 */
export const AnimatedCounter = ({ value, decimals = 0, prefix = '', suffix = '' }) => {
  const raw = Number(value);
  const numValue = Number.isFinite(raw) ? (Object.is(raw, -0) ? 0 : raw) : 0;
  const safeDecimals = Math.max(0, Math.min(20, Math.trunc(Number(decimals) || 0)));
  const displayValue = numValue.toLocaleString('en-IN', {
    minimumFractionDigits: safeDecimals,
    maximumFractionDigits: safeDecimals,
  });

  return <span>{prefix}{displayValue}{suffix}</span>;
};

export default AnimatedCounter;
