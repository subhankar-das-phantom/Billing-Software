import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';

export const Grain = () => {
  const frame = useCurrentFrame();

  // Procedural SVG fractal noise with cinema film flicker
  const noiseSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23noiseFilter)' opacity='0.5'/%3E%3C/svg%3E")`;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        backgroundImage: noiseSvg,
        backgroundSize: '240px',
        backgroundPosition: `${(frame * 11) % 240}px ${(frame * 17) % 240}px`,
        opacity: 0.025,
        mixBlendMode: 'multiply',
        zIndex: 95,
      }}
    />
  );
};
