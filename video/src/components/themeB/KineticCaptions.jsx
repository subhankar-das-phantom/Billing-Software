import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import captionsData from './captionsData.json';

export const KineticCaptions = ({ sceneId, bottomOffset = 42, style = {} }) => {
  const frame = useCurrentFrame();
  const sceneData = captionsData[sceneId];

  if (!sceneData || !sceneData.cues) {
    return null;
  }

  // Find the active cue for the current frame
  const activeCue = sceneData.cues.find(
    (c) => frame >= c.startFrame - 4 && frame <= c.endFrame + 6
  );

  if (!activeCue) {
    return null;
  }

  const { startFrame, endFrame, text } = activeCue;

  // Fade in / out envelope for the phrase pill
  const cueDuration = Math.max(1, endFrame - startFrame);
  const localFrame = frame - startFrame;
  const opacity = interpolate(
    localFrame,
    [-4, 0, cueDuration, cueDuration + 6],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Split phrase into words for kinetic highlighting
  const words = text.split(' ');
  const progress = Math.max(0, Math.min(1, localFrame / cueDuration));
  const activeWordIdx = Math.min(words.length - 1, Math.floor(progress * words.length));

  return (
    <div
      style={{
        position: 'absolute',
        bottom: bottomOffset,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 100,
        opacity,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(7, 10, 18, 0.88)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1.2px solid rgba(56, 189, 248, 0.35)',
          borderRadius: 9999,
          padding: '10px 26px',
          boxShadow: '0 15px 35px rgba(0, 0, 0, 0.85), 0 0 25px rgba(6, 182, 212, 0.25)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          maxWidth: 960,
          textAlign: 'center',
        }}
      >
        {words.map((word, idx) => {
          const isActive = idx === activeWordIdx;
          const isPassed = idx < activeWordIdx;

          return (
            <span
              key={idx}
              style={{
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 18,
                fontWeight: isActive ? 800 : isPassed ? 700 : 500,
                color: isActive
                  ? '#10b981'
                  : isPassed
                  ? '#f8fafc'
                  : 'rgba(255, 255, 255, 0.45)',
                textShadow: isActive
                  ? '0 0 16px rgba(16, 185, 129, 0.9), 0 0 30px rgba(16, 185, 129, 0.45)'
                  : isPassed
                  ? '0 2px 8px rgba(0, 0, 0, 0.6)'
                  : 'none',
                transform: isActive ? 'scale(1.08)' : 'scale(1)',
                display: 'inline-block',
                transition: 'color 0.1s ease, transform 0.1s ease',
              }}
            >
              {word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
