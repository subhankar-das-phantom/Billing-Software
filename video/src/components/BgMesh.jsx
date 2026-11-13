import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { theme } from '../theme';

export const BgMesh = ({
  primaryColor = theme.colors.saffron,
  centerColor = theme.colors.ashokaBlue,
  accentColor = theme.colors.indiaGreen,
}) => {
  const frame = useCurrentFrame();

  // Subtle organic breathing motion (cinematic ambient LFO)
  const d1 = Math.sin(frame / 60) * 35;
  const d2 = Math.cos(frame / 75) * 30;
  const pulse = 1 + Math.sin(frame / 50) * 0.04;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, overflow: 'hidden', zIndex: 0 }}>
      {/* Subtle Architectural Tech Grid Pattern */}
      <svg
        width="100%"
        height="100%"
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.65,
          pointerEvents: 'none',
        }}
      >
        <defs>
          <pattern id="tech-grid" width="64" height="64" patternUnits="userSpaceOnUse">
            <path
              d="M 64 0 L 0 0 0 64"
              fill="none"
              stroke="rgba(255, 255, 255, 0.06)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tech-grid)" />
      </svg>

      {/* Top Aurora: Warm Indian Saffron / Kesari (#f97316) */}
      <div
        style={{
          position: 'absolute',
          width: 1200,
          height: 1200,
          borderRadius: '50%',
          top: -450,
          left: `calc(50% - 600px + ${d1}px)`,
          filter: 'blur(140px)',
          opacity: 0.28,
          background: `radial-gradient(circle, ${primaryColor} 0%, transparent 70%)`,
          transform: `scale(${pulse})`,
          pointerEvents: 'none',
        }}
      />

      {/* Center Glow: Ashoka Royal Blue (#2563eb) */}
      <div
        style={{
          position: 'absolute',
          width: 1000,
          height: 1000,
          borderRadius: '50%',
          top: '30%',
          left: 'calc(50% - 500px)',
          filter: 'blur(160px)',
          opacity: 0.18,
          background: `radial-gradient(circle, ${centerColor} 0%, transparent 70%)`,
          transform: `scale(${pulse})`,
          pointerEvents: 'none',
        }}
      />

      {/* Bottom Aurora: Growth Emerald Green (#10b981) */}
      <div
        style={{
          position: 'absolute',
          width: 1100,
          height: 1100,
          borderRadius: '50%',
          bottom: -400,
          right: `calc(50% - 550px - ${d2}px)`,
          filter: 'blur(140px)',
          opacity: 0.25,
          background: `radial-gradient(circle, ${accentColor} 0%, transparent 70%)`,
          transform: `scale(${pulse})`,
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
