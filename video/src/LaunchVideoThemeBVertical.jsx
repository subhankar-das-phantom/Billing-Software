import React from 'react';
import { AbsoluteFill } from 'remotion';
import { LaunchVideoThemeB } from './LaunchVideoThemeB';

export const LaunchVideoThemeBVertical = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#050711', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 1920,
          height: 1080,
          transform: 'translate(-50%, -50%) scale(1)',
          transformOrigin: 'center center',
        }}
      >
        <LaunchVideoThemeB />
      </div>
    </AbsoluteFill>
  );
};
