import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { refTheme } from '../../refTheme';

export const SignalWave = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Entrance spring for coordinate crosshairs
  const gridOpacity = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 80 },
  });

  // Pill badge entrance
  const badgeSpring = spring({
    frame: frame - 10,
    fps,
    config: refTheme.spring.snappy,
  });

  // Fracture phase starts around frame 60
  const fractureProgress = interpolate(frame, [55, 95], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Convergence pulse phase at frame 165 - 195
  const convergenceProgress = interpolate(frame, [160, 185], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const coreScale = spring({
    frame: frame - 180,
    fps,
    config: { damping: 14, stiffness: 160 },
  });

  // Calculate points for traveling wave
  const wavePoints = useMemo(() => {
    const points = [];
    const count = 120;
    const waveLength = width * 0.8;
    const startX = width * 0.1;

    for (let i = 0; i <= count; i++) {
      const x = startX + (i / count) * waveLength;
      const progress = i / count;
      const phase = (frame * 0.15) - progress * 4;
      const baseAmp = 35 * Math.sin(progress * Math.PI); // Envelope: 0 at ends, peak in middle
      const y = (height * 0.5) + Math.sin(phase) * baseAmp;
      points.push({ x, y });
    }
    return points;
  }, [frame, width, height]);

  // SVG path strings
  const mainWavePath = useMemo(() => {
    if (wavePoints.length === 0) return '';
    return wavePoints.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`, '');
  }, [wavePoints]);

  // Filaments for fractured signals
  const filaments = useMemo(() => [
    { label: 'Dongle Crashes & PC Locks', dy: -140, color: '#f43f5e', phaseOff: 0.5 },
    { label: 'Paper Registers & Discrepancies', dy: -50, color: '#f59e0b', phaseOff: 1.2 },
    { label: 'Unreconciled Paisa Drift', dy: 50, color: '#e11d48', phaseOff: 2.1 },
    { label: 'Manual GST Filing Delays', dy: 140, color: '#0ea5e9', phaseOff: 3.0 },
  ], []);

  // Current lead bead position
  const leadIndex = Math.min(Math.floor((frame / 80) * wavePoints.length), wavePoints.length - 1);
  const leadPoint = wavePoints[leadIndex] || { x: width * 0.5, y: height * 0.5 };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: refTheme.colors.obsidianBg,
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Technical Coordinate Crosshairs Grid */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: gridOpacity * 0.6,
          pointerEvents: 'none',
        }}
      >
        <defs>
          <pattern id="techGrid" width="120" height="120" patternUnits="userSpaceOnUse">
            <path
              d="M 60 50 L 60 70 M 50 60 L 70 60"
              stroke="rgba(255, 255, 255, 0.12)"
              strokeWidth="1.2"
            />
            <circle cx="60" cy="60" r="1.5" fill="rgba(56, 189, 248, 0.4)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#techGrid)" />
      </svg>

      {/* Top Header Pill Badge: < fragmented billing > */}
      <div
        style={{
          position: 'absolute',
          top: 80,
          left: '50%',
          transform: `translateX(-50%) translateY(${(1 - badgeSpring) * -30}px) scale(${badgeSpring})`,
          opacity: badgeSpring,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 24px',
          borderRadius: 9999,
          background: 'rgba(15, 23, 42, 0.85)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          boxShadow: '0 0 25px rgba(56, 189, 248, 0.15)',
          backdropFilter: 'blur(12px)',
        }}
      >
        <span style={{ color: '#38bdf8', fontSize: 13, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          &lt; fragmented legacy signals &gt;
        </span>
      </div>

      {/* Primary Sine Wave & Filaments */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
        }}
      >
        <defs>
          <linearGradient id="waveGlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.2" />
            <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.3" />
          </linearGradient>
          <filter id="glowBlur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Cohesive Wave (0s - 2.5s) */}
        {convergenceProgress < 1 && (
          <path
            d={mainWavePath}
            fill="none"
            stroke="url(#waveGlow)"
            strokeWidth={3}
            filter="url(#glowBlur)"
            opacity={Math.max(0, 1 - fractureProgress * 0.7)}
          />
        )}

        {/* Fractured Filaments (2.5s - 5.5s) */}
        {fractureProgress > 0 && filaments.map((fil, idx) => {
          const spreadY = fil.dy * fractureProgress * (1 - convergenceProgress);
          const filPath = wavePoints
            .map((pt, i) => {
              const localY = pt.y + spreadY + Math.sin(i * 0.2 + frame * 0.1 + fil.phaseOff) * 12 * fractureProgress;
              return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${localY.toFixed(1)}`;
            })
            .join(' ');

          const labelX = width * 0.72;
          const labelY = height * 0.5 + spreadY;

          return (
            <g key={idx}>
              <path
                d={filPath}
                fill="none"
                stroke={fil.color}
                strokeWidth={2}
                opacity={(0.75 * fractureProgress) * (1 - convergenceProgress)}
                strokeDasharray="4 4"
              />
              {/* Labeled Filament Pills */}
              {fractureProgress > 0.4 && convergenceProgress < 0.6 && (
                <g opacity={(fractureProgress - 0.4) * 1.6 * (1 - convergenceProgress)}>
                  <rect
                    x={labelX - 12}
                    y={labelY - 14}
                    width={260}
                    height={28}
                    rx={14}
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke={fil.color}
                    strokeWidth={1}
                  />
                  <text
                    x={labelX + 8}
                    y={labelY + 4}
                    fill="#f8fafc"
                    fontSize={11}
                    fontWeight={600}
                    fontFamily="Inter, sans-serif"
                    letterSpacing="0.04em"
                  >
                    ⚠ {fil.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Leading Glowing Bead Particle */}
        {convergenceProgress < 0.8 && (
          <g transform={`translate(${leadPoint.x}, ${leadPoint.y})`}>
            <circle r={14} fill="#38bdf8" opacity={0.3} filter="url(#glowBlur)" />
            <circle r={6} fill="#ffffff" />
          </g>
        )}
      </svg>

      {/* Frame 175 - 210: Convergence Pulse (Meet Bharat Enterprise) */}
      {frame >= 165 && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: `translate(-50%, -50%) scale(${Math.max(0.01, coreScale)})`,
            opacity: Math.min(1, (frame - 165) / 15),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 16,
          }}
        >
          {/* Glowing Radial Core Hub */}
          <div
            style={{
              width: 96,
              height: 96,
              borderRadius: 28,
              background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 60px rgba(37, 99, 235, 0.75), 0 0 100px rgba(56, 189, 248, 0.45)',
              border: '2px solid rgba(255, 255, 255, 0.3)',
            }}
          >
            <span style={{ color: '#ffffff', fontSize: 44, fontWeight: 900, letterSpacing: '-0.03em' }}>
              B
            </span>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                color: '#ffffff',
                fontSize: 32,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                textShadow: '0 4px 20px rgba(0, 0, 0, 0.8)',
              }}
            >
              Meet Bharat Enterprise
            </div>
            <div
              style={{
                color: '#38bdf8',
                fontSize: 14,
                fontWeight: 600,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                marginTop: 6,
              }}
            >
              The Unified Cloud Operating System
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
