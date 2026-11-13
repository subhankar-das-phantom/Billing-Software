import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

export const CameraRig = ({
  children,
  panXRange = [0, -12],
  panYRange = [0, 6],
  zoomRange = [1, 1.04],
  rotateYRange = [0, -1],
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  // Smooth continuous camera glide
  const scale = interpolate(frame, [0, durationInFrames], zoomRange, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const panX = interpolate(frame, [0, durationInFrames], panXRange, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const panY = interpolate(frame, [0, durationInFrames], panYRange, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const rotateY = interpolate(frame, [0, durationInFrames], rotateYRange, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        perspective: 1400,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          width: '100%',
          height: '100%',
          transform: `scale(${scale}) translate3d(${panX}px, ${panY}px, 0) rotateY(${rotateY}deg)`,
          transformOrigin: 'center center',
          transition: 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
};
