import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { FONT_MONO } from '../fonts';
import { theme } from '../theme';

export const TabularCounter = ({
  from = 0,
  to,
  startFrame = 0,
  durationInFrames = 45,
  prefix = '₹',
  suffix = '',
  decimals = 2,
  fontSize = 32,
  color = theme.colors.textHeadings,
  style = {},
}) => {
  const frame = useCurrentFrame();

  const currentVal = interpolate(
    frame,
    [startFrame, startFrame + durationInFrames],
    [from, to],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }
  );

  const formatted = currentVal.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span
      style={{
        fontFamily: FONT_MONO,
        fontSize,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
        color,
        letterSpacing: '-0.02em',
        display: 'inline-block',
        ...style,
      }}
    >
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};
