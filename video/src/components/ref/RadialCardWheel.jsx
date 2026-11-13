import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { refTheme } from '../../refTheme';

export const RadialCardWheel = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Entrance spring for central hub & camera zoom
  const zoomSpring = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 90, mass: 1 },
  });

  // Fan-out progress (frames 15 - 55)
  const fanOut = spring({
    frame: frame - 15,
    fps,
    config: { damping: 16, stiffness: 100 },
  });

  // 3D Rotation momentum (frames 20 - 180)
  const rotationY = interpolate(frame, [20, 190], [0, 420], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: refTheme.easing.outExpo,
  });

  const cards = refTheme.colors.cardDeck;
  const count = cards.length;
  const radius = interpolate(fanOut, [0, 1], [40, 360]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#07090e',
        perspective: 1200,
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Ambient Radial Under-glow */}
      <div
        style={{
          position: 'absolute',
          width: 800,
          height: 800,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(37, 99, 235, 0.18) 0%, rgba(15, 23, 42, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* 3D Rotating Wheel Container */}
      <div
        style={{
          position: 'relative',
          width: 0,
          height: 0,
          transformStyle: 'preserve-3d',
          transform: `scale(${interpolate(zoomSpring, [0, 1], [0.65, 1])}) rotateX(24deg) rotateZ(-12deg) rotateY(${rotationY}deg)`,
        }}
      >
        {/* The 10 Radial 3D Cards */}
        {cards.map((card, idx) => {
          const angleDeg = (idx / count) * 360;
          const angleRad = (angleDeg * Math.PI) / 180;

          // Trigonometric offsets along elliptical orbit
          const tx = Math.sin(angleRad) * radius * 1.15;
          const ty = Math.sin(angleRad * 2) * 20; // Subtle undulating vertical wave
          const tz = Math.cos(angleRad) * radius;

          // Individual card pop-in delay
          const cardSpring = spring({
            frame: frame - 10 - idx * 2,
            fps,
            config: refTheme.spring.snappy,
          });

          // Dynamic counter-rotation to ensure card front always faces viewer (Zero Mirrored Text!)
          const worldAngle = (rotationY + angleDeg) % 360;
          const localTiltY = Math.sin((worldAngle * Math.PI) / 180) * -22;
          const localTiltZ = Math.cos((worldAngle * Math.PI) / 180) * 8;

          return (
            <div
              key={card.id}
              style={{
                position: 'absolute',
                left: -130,
                top: -85,
                width: 260,
                height: 170,
                borderRadius: 18,
                backgroundColor: '#0f172a',
                border: `1.5px solid ${card.color}88`,
                boxShadow: `0 20px 40px -12px rgba(0,0,0,0.8), 0 0 30px ${card.color}25`,
                transformStyle: 'preserve-3d',
                // Counter-rotate around Y so card stays facing front while orbiting
                transform: `translateX(${tx}px) translateY(${ty}px) translateZ(${tz}px) rotateY(${(-rotationY) + localTiltY}deg) rotateZ(${localTiltZ}deg) scale(${cardSpring})`,
                opacity: cardSpring,
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
                backdropFilter: 'blur(10px)',
              }}
            >
              {/* Card Top Tag */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    backgroundColor: `${card.color}22`,
                    color: card.color,
                    padding: '4px 10px',
                    borderRadius: 9999,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                    border: `1px solid ${card.color}44`,
                  }}
                >
                  {card.tag}
                </span>
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, fontWeight: 700 }}>
                  0{idx + 1}
                </span>
              </div>

              {/* Title & Core Value */}
              <div>
                <div style={{ color: '#ffffff', fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em', marginBottom: 4 }}>
                  {card.title}
                </div>
                <div style={{ color: card.color, fontSize: 20, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
                  {card.stat}
                </div>
              </div>

              {/* Card Subtitle */}
              <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 500 }}>
                {card.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Central Persistent Blue Hub Button (↗) */}
      <div
        style={{
          position: 'absolute',
          width: 88,
          height: 88,
          borderRadius: 24,
          background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
          boxShadow: '0 0 50px rgba(37, 99, 235, 0.6), 0 16px 32px rgba(0, 0, 0, 0.6)',
          border: '2px solid rgba(255, 255, 255, 0.35)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${zoomSpring})`,
          zIndex: 50,
        }}
      >
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="7" y1="17" x2="17" y2="7" />
          <polyline points="7 7 17 7 17 17" />
        </svg>
      </div>

      {/* Top Scene Caption */}
      <div
        style={{
          position: 'absolute',
          top: 60,
          textAlign: 'center',
          opacity: Math.min(1, frame / 20),
        }}
      >
        <div style={{ color: '#ffffff', fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>
          Autonomous Cloud Operating Suite
        </div>
        <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 500, marginTop: 4 }}>
          10 Integrated Modules • Zero Fragile Third-Party Plugins
        </div>
      </div>
    </div>
  );
};
