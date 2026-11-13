import React from 'react';
import { AbsoluteFill } from 'remotion';
import { theme } from '../theme';

export const Grade = ({
  tint = theme.colors.brandPrimary,
  intensity = 0.04,
}) => {
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 90 }}>
      {/* Soft color warmth tint */}
      <AbsoluteFill
        style={{
          backgroundColor: tint,
          mixBlendMode: 'soft-light',
          opacity: intensity,
        }}
      />
    </AbsoluteFill>
  );
};
