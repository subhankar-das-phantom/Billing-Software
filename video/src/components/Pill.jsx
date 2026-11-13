import React from 'react';
import { theme } from '../theme';
import { FONT_BODY } from '../fonts';

export const Pill = ({
  label,
  icon = null,
  accentColor = theme.colors.saffron,
  bgColor = theme.colors.cardBgDark,
  textColor = theme.colors.textPrimary,
  fontSize = 15,
  style = {},
  glow = null,
}) => {
  const pillShadow = glow || `0 4px 14px rgba(0, 0, 0, 0.35), 0 0 16px ${accentColor}33`;

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 9,
        backgroundColor: bgColor,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: `1px solid rgba(255, 255, 255, 0.15)`,
        boxShadow: pillShadow,
        borderRadius: 999,
        padding: '8px 18px',
        color: textColor,
        fontFamily: FONT_BODY,
        fontSize,
        fontWeight: 600,
        letterSpacing: '0.01em',
        ...style,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: accentColor,
          boxShadow: `0 0 8px ${accentColor}`,
          flexShrink: 0,
        }}
      />
      {icon && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{icon}</span>}
      <span>{label}</span>
    </div>
  );
};
