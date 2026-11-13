import React from 'react';
import { theme } from '../theme';

export const GlassCard = ({
  children,
  style = {},
  glow = theme.colors.shadowCard,
}) => {
  return (
    <div
      style={{
        backgroundColor: theme.colors.cardBgDark || 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: `1px solid ${theme.colors.border || 'rgba(255, 255, 255, 0.12)'}`,
        boxShadow: glow,
        borderRadius: 16,
        overflow: 'hidden',
        color: theme.colors.textPrimary,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
