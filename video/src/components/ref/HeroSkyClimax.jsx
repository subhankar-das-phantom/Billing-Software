import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { refTheme } from '../../refTheme';

export const HeroSkyClimax = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Camera glide upward
  const cameraY = interpolate(frame, [0, 90], [30, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: refTheme.easing.outExpo,
  });

  // Staggered word springs
  const word1 = spring({ frame, fps, config: refTheme.spring.hero });
  const word2 = spring({ frame: frame - 12, fps, config: refTheme.spring.hero });
  const word3 = spring({ frame: frame - 24, fps, config: refTheme.spring.hero });
  const ctaSpring = spring({ frame: frame - 38, fps, config: refTheme.spring.snappy });

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(180deg, #38bdf8 0%, #60a5fa 40%, #bae6fd 80%, #fef08a 100%)',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        transform: `translateY(${cameraY}px)`,
      }}
    >
      {/* Sun Ray & Atmospheric Glow */}
      <div
        style={{
          position: 'absolute',
          top: -100,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 900,
          height: 600,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255, 255, 255, 0.45) 0%, rgba(255, 255, 255, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Main Editorial Typography */}
      <div style={{ textAlign: 'center', zIndex: 20 }}>
        {/* Line 1: One Cloud to Bill. */}
        <div
          style={{
            fontSize: 68,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            color: '#0f172a',
            lineHeight: 1.1,
            transform: `translateY(${(1 - word1) * 30}px) scale(${word1})`,
            opacity: word1,
            textShadow: '0 2px 20px rgba(255, 255, 255, 0.5)',
          }}
        >
          One Cloud to Bill.
        </div>

        {/* Line 2: One Cloud to Control. */}
        <div
          style={{
            fontSize: 68,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            lineHeight: 1.1,
            marginTop: 4,
            transform: `translateY(${(1 - word2) * 30}px) scale(${word2})`,
            opacity: word2,
          }}
        >
          <span style={{ color: '#0f172a' }}>One Cloud to </span>
          <span
            style={{
              background: 'linear-gradient(135deg, #1d4ed8 0%, #0284c7 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            Control.
          </span>
        </div>

        {/* Subtitle */}
        <div
          style={{
            fontSize: 20,
            fontWeight: 600,
            color: '#1e293b',
            letterSpacing: '-0.01em',
            marginTop: 20,
            transform: `translateY(${(1 - word3) * 20}px)`,
            opacity: word3,
          }}
        >
          Next-Generation Multi-Tenant GST Billing & Inventory Cloud
        </div>

        {/* CTA Button Pill */}
        <div
          style={{
            marginTop: 36,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 16,
            backgroundColor: '#0f172a',
            color: '#ffffff',
            padding: '16px 36px',
            borderRadius: 9999,
            boxShadow: '0 20px 40px -10px rgba(15, 23, 42, 0.5), 0 0 0 2px rgba(255, 255, 255, 0.3)',
            transform: `scale(${ctaSpring})`,
            opacity: ctaSpring,
          }}
        >
          <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
            Start Free 14-Day Trial
          </span>
          <span style={{ fontSize: 20, fontWeight: 700 }}>→</span>
          <span
            style={{
              borderLeft: '1px solid rgba(255,255,255,0.25)',
              paddingLeft: 14,
              fontSize: 14,
              color: '#38bdf8',
              fontWeight: 600,
            }}
          >
            app.bharatenterprise.com
          </span>
        </div>
      </div>

      {/* Wildflower & Meadow Silhouettes in Foreground */}
      <svg
        style={{
          position: 'absolute',
          bottom: -10,
          left: 0,
          right: 0,
          width: '100%',
          height: 120,
          pointerEvents: 'none',
        }}
        viewBox="0 0 1920 120"
        preserveAspectRatio="none"
      >
        <path
          d="M 0 120 L 0 50 Q 120 20, 240 60 Q 360 90, 480 40 Q 600 10, 720 50 Q 840 80, 960 30 Q 1080 10, 1200 60 Q 1320 90, 1440 35 Q 1560 10, 1680 55 Q 1800 80, 1920 40 L 1920 120 Z"
          fill="#15803d"
          opacity="0.9"
        />
        <path
          d="M 0 120 L 0 70 Q 160 40, 320 80 Q 480 100, 640 60 Q 800 30, 960 70 Q 1120 100, 1280 50 Q 1440 20, 1600 70 Q 1760 100, 1920 60 L 1920 120 Z"
          fill="#166534"
        />
        {/* Wildflower Blossoms */}
        <circle cx="240" cy="55" r="7" fill="#f43f5e" />
        <circle cx="480" cy="35" r="8" fill="#f59e0b" />
        <circle cx="720" cy="45" r="6" fill="#a855f7" />
        <circle cx="960" cy="25" r="9" fill="#38bdf8" />
        <circle cx="1200" cy="55" r="7" fill="#ec4899" />
        <circle cx="1440" cy="30" r="8" fill="#facc15" />
        <circle cx="1680" cy="50" r="7" fill="#f43f5e" />
      </svg>
    </div>
  );
};
