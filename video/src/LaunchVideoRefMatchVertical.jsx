import React from 'react';
import { AbsoluteFill } from 'remotion';
import { LaunchVideoRefMatch } from './LaunchVideoRefMatch';

export const LaunchVideoRefMatchVertical = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#07090e', overflow: 'hidden' }}>
      {/* Centered responsive container fitted to 1080x1920 portrait */}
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
        <LaunchVideoRefMatch />
      </div>
    </AbsoluteFill>
  );
};
