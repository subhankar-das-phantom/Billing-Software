import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene1DosVsTablet = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // High-velocity snappy entrance springs (Anti-sluggish, 12-14 frame settling)
  const titleSpring = spring({ frame, fps, config: { damping: 14, stiffness: 240 } });
  const crtSpring = spring({ frame: frame - 6, fps, config: { damping: 14, stiffness: 220 } });
  const tabletSpring = spring({ frame: frame - 18, fps, config: { damping: 14, stiffness: 220 } });
  const cloudBadgeSpring = spring({ frame: frame - 32, fps, config: { damping: 12, stiffness: 240 } });

  // Voice sync scale punch: At frame 159 ("Modern cloud billing designed for scale"), punch scale
  const punchScale = spring({ frame: frame - 159, fps, config: { damping: 10, stiffness: 260 } });
  const pillScale = 1 + (punchScale > 0 && punchScale < 1.4 ? Math.sin(punchScale * Math.PI) * 0.22 : 0);
  const shockwaveScale = interpolate(frame - 159, [0, 24], [1, 2.2], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shockwaveOpacity = interpolate(frame - 159, [0, 24], [0.8, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // Error glitch flicker on legacy CRT
  const isCrtGlitch = frame > 45 && frame < 160 && (Math.sin(frame * 0.8) > 0.6);

  // Subtle floating sway
  const floatY = Math.sin(frame * 0.05) * 4;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#070a12',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingTop: 65,
      }}
    >
      {/* Background Blueprint Grid */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0.25,
          pointerEvents: 'none',
        }}
      >
        <defs>
          <pattern id="blueprintGrid" width="60" height="60" patternUnits="userSpaceOnUse">
            <path d="M 60 0 L 0 0 0 60" fill="none" stroke="rgba(56, 189, 248, 0.2)" strokeWidth="0.8" />
            <circle cx="0" cy="0" r="1.5" fill="rgba(56, 189, 248, 0.5)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#blueprintGrid)" />
      </svg>

      {/* Ambient Blue Core Glow */}
      <div
        style={{
          position: 'absolute',
          top: '35%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 900,
          height: 600,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.12) 0%, rgba(37, 99, 235, 0.12) 40%, rgba(7, 10, 18, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Main Headline: One platform. Every store. Total control. */}
      <div
        style={{
          textAlign: 'center',
          zIndex: 30,
          marginBottom: 40,
          transform: `translateY(${(1 - titleSpring) * -20}px)`,
          opacity: titleSpring,
        }}
      >
        <h1
          style={{
            fontSize: 52,
            fontWeight: 800,
            letterSpacing: '-0.03em',
            margin: 0,
            color: '#ffffff',
          }}
        >
          One platform. Every store.{' '}
          <span
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #34d399 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 0 25px rgba(16, 185, 129, 0.45))',
            }}
          >
            Total control.
          </span>
        </h1>
      </div>

      {/* Split Comparison Stage: Retro CRT on Left vs Glowing Tablet on Right */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 60,
          width: '100%',
          maxWidth: 1540,
          zIndex: 20,
        }}
      >
        {/* LEFT: Retro 1990s CRT Monitor (Legacy Software) */}
        <div
          style={{
            transform: `scale(${crtSpring}) translateX(${(1 - crtSpring) * -60}px)`,
            opacity: crtSpring,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          {/* CRT Monitor Outer Chassis */}
          <div
            style={{
              width: 550,
              height: 440,
              backgroundColor: '#171922',
              borderRadius: 32,
              padding: 24,
              boxShadow: '0 30px 70px -15px rgba(0, 0, 0, 0.95), inset 0 2px 4px rgba(255, 255, 255, 0.15)',
              border: '2px solid #232736',
              position: 'relative',
              boxSizing: 'border-box',
            }}
          >
            {/* Curved CRT Screen Bezel */}
            <div
              style={{
                width: '100%',
                height: '100%',
                backgroundColor: isCrtGlitch ? '#1a0505' : '#0a0d0a',
                borderRadius: 20,
                border: '4px solid #11141c',
                overflow: 'hidden',
                position: 'relative',
                boxShadow: 'inset 0 0 40px rgba(0, 0, 0, 0.9), 0 0 20px rgba(34, 197, 94, 0.15)',
                fontFamily: 'monospace',
                padding: '14px 18px',
                color: isCrtGlitch ? '#f87171' : '#4ade80',
                fontSize: 12,
                lineHeight: 1.4,
                boxSizing: 'border-box',
              }}
            >
              {/* Scanline CRT overlay */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.25) 0px, rgba(0,0,0,0.25) 2px, transparent 2px, transparent 4px)',
                  pointerEvents: 'none',
                }}
              />

              {/* Menu Bar */}
              <div
                style={{
                  backgroundColor: '#1f2937',
                  color: '#e5e7eb',
                  padding: '2px 8px',
                  display: 'flex',
                  gap: 14,
                  fontSize: 11,
                  fontWeight: 700,
                  marginBottom: 10,
                }}
              >
                <span>File</span>
                <span>Edit</span>
                <span>Database</span>
                <span>Reports</span>
                <span>Utilities</span>
              </div>

              {/* Legacy Error Alert Banner on CRT */}
              <div
                style={{
                  backgroundColor: 'rgba(239, 68, 68, 0.25)',
                  border: '1px solid #ef4444',
                  borderRadius: 6,
                  padding: '5px 10px',
                  color: '#fca5a5',
                  fontSize: 10.5,
                  fontWeight: 700,
                  marginBottom: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>[ERROR 0x7B]: DATAFILE CORRUPTED</span>
                <span style={{ fontSize: 9.5, opacity: 0.8 }}>Rebuild Required</span>
              </div>

              {/* Mock MS-DOS Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5, color: '#86efac' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #15803d', textAlign: 'left' }}>
                    <th style={{ padding: '3px 0' }}>Data File</th>
                    <th>Date</th>
                    <th>Records</th>
                    <th style={{ textAlign: 'right' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '3px 0' }}>ACCOUNTS.DAT</td>
                    <td>14/02/1998</td>
                    <td>14,290</td>
                    <td style={{ textAlign: 'right', color: '#f87171' }}>LOCKED</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '3px 0' }}>INVOICE.DBF</td>
                    <td>14/02/1998</td>
                    <td>52,180</td>
                    <td style={{ textAlign: 'right', color: '#f87171' }}>CORRUPT</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '3px 0' }}>CUSTOMER.IDX</td>
                    <td>14/02/1998</td>
                    <td>8,910</td>
                    <td style={{ textAlign: 'right', color: '#facc15' }}>RE-INDEX</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '3px 0' }}>STOCK_BAL.DAT</td>
                    <td>14/02/1998</td>
                    <td>12,400</td>
                    <td style={{ textAlign: 'right', color: '#86efac' }}>OK</td>
                  </tr>
                </tbody>
              </table>

              {/* Bottom DOS Command Prompt */}
              <div style={{ marginTop: 14, color: '#facc15', fontSize: 11 }}>
                <div>C:\ACCOUNTING\DATA&gt; REINDEX.EXE /FORCE</div>
                <div style={{ color: '#94a3b8', fontSize: 9.5, marginTop: 2 }}>
                  Warning: Single-user PC lock active. Network sharing unavailable.
                </div>
                <div style={{ marginTop: 4, display: 'flex', alignItems: 'center' }}>
                  <span style={{ color: '#4ade80' }}>C:\&gt; </span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 7,
                      height: 12,
                      backgroundColor: '#facc15',
                      marginLeft: 4,
                      opacity: Math.sin(frame * 0.3) > 0 ? 1 : 0,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* CRT Power LED */}
            <div
              style={{
                position: 'absolute',
                bottom: 10,
                right: 36,
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: '#22c55e',
                boxShadow: '0 0 8px #22c55e',
              }}
            />
          </div>

          {/* CRT Monitor Stand */}
          <div
            style={{
              width: 140,
              height: 22,
              backgroundColor: '#1f2430',
              borderBottomLeftRadius: 12,
              borderBottomRightRadius: 12,
              boxShadow: '0 10px 20px rgba(0,0,0,0.8)',
            }}
          />
          <div
            style={{
              width: 240,
              height: 10,
              backgroundColor: '#131620',
              borderRadius: 6,
            }}
          />
        </div>

        {/* RIGHT: Modern Cyan-Emerald Glass Tablet (Bharat Enterprise Cloud) */}
        <div
          style={{
            position: 'relative',
            transform: `scale(${tabletSpring}) translateY(${floatY}px)`,
            opacity: tabletSpring,
          }}
        >
          {/* Tablet Outer Glass Chassis */}
          <div
            style={{
              width: 630,
              height: 440,
              backgroundColor: 'rgba(15, 23, 42, 0.88)',
              borderRadius: 28,
              padding: 24,
              border: '1.5px solid rgba(56, 189, 248, 0.45)',
              boxShadow: '0 30px 80px -15px rgba(0, 0, 0, 0.9), 0 0 45px rgba(16, 185, 129, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.25)',
              backdropFilter: 'blur(20px)',
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxSizing: 'border-box',
            }}
          >
            {/* Header: Bharat Enterprise & Live SSE Status */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: 'linear-gradient(135deg, #10b981, #06b6d4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: 16,
                  }}
                >
                  B
                </div>
                <div>
                  <div style={{ color: '#ffffff', fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em' }}>
                    Bharat Enterprise
                  </div>
                  <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 500 }}>
                    Multi-Tenant Cloud Billing
                  </div>
                </div>
              </div>

              {/* Live Status Badge */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  padding: '5px 12px',
                  borderRadius: 9999,
                }}
              >
                <div
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    backgroundColor: '#10b981',
                    boxShadow: '0 0 10px #10b981',
                  }}
                />
                <span style={{ color: '#86efac', fontSize: 11, fontWeight: 700 }}>
                  Live SSE Connected
                </span>
              </div>
            </div>

            {/* Top Stat Pills Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
              {/* Stat 1: Total Revenue */}
              <div
                style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: 14,
                  padding: '10px 14px',
                }}
              >
                <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 600 }}>Total Revenue</div>
                <div style={{ color: '#ffffff', fontSize: 18, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  ₹18,42,950
                </div>
                <div style={{ color: '#10b981', fontSize: 10, fontWeight: 700, marginTop: 2 }}>+24.8% MoM</div>
              </div>

              {/* Stat 2: Active Invoices */}
              <div
                style={{
                  backgroundColor: 'rgba(6, 182, 212, 0.1)',
                  border: '1px solid rgba(6, 182, 212, 0.35)',
                  borderRadius: 14,
                  padding: '10px 14px',
                }}
              >
                <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 600 }}>Invoices Issued</div>
                <div style={{ color: '#ffffff', fontSize: 18, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  1,428
                </div>
                <div style={{ color: '#06b6d4', fontSize: 10, fontWeight: 700, marginTop: 2 }}>100% GST Valid</div>
              </div>

              {/* Stat 3: Due Balance */}
              <div
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  borderRadius: 14,
                  padding: '10px 14px',
                }}
              >
                <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 600 }}>Customer Khata</div>
                <div style={{ color: '#ffffff', fontSize: 18, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  ₹4,22,450
                </div>
                <div style={{ color: '#f59e0b', fontSize: 10, fontWeight: 700, marginTop: 2 }}>2-Dec Paisa Track</div>
              </div>
            </div>

            {/* Middle Section: Real-time telemetry bar */}
            <div
              style={{
                backgroundColor: 'rgba(30, 41, 59, 0.5)',
                borderRadius: 12,
                padding: '10px 14px',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ color: '#e2e8f0', fontSize: 11, fontWeight: 700 }}>Real-Time Cloud Synchronization</span>
                <span style={{ color: '#10b981', fontSize: 10.5, fontWeight: 600 }}>● 0.04s latency • Multi-Branch</span>
              </div>
              <div style={{ display: 'flex', gap: 6, height: 6, borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ flex: 5, backgroundColor: '#10b981', borderRadius: 3 }} />
                <div style={{ flex: 3, backgroundColor: '#06b6d4', borderRadius: 3 }} />
                <div style={{ flex: 2, backgroundColor: '#3b82f6', borderRadius: 3 }} />
              </div>
            </div>

            {/* Bottom Velocity Bar Chart */}
            <div
              style={{
                backgroundColor: 'rgba(30, 41, 59, 0.4)',
                borderRadius: 14,
                padding: '12px 14px',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#94a3b8' }}>
                <span style={{ fontWeight: 600, color: '#e2e8f0' }}>Sales &amp; Collections Velocity</span>
                <span>Real-Time Cloud Ledger</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', height: 64, padding: '0 6px' }}>
                {[38, 52, 45, 72, 60, 82, 68, 88, 76, 95].map((h, i) => (
                  <div
                    key={i}
                    style={{
                      width: 15,
                      height: `${h}%`,
                      borderRadius: 4,
                      background: i % 2 === 0 ? 'linear-gradient(180deg, #10b981, #059669)' : 'linear-gradient(180deg, #06b6d4, #0284c7)',
                      boxShadow: '0 0 10px rgba(16, 185, 129, 0.3)',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Floating Neon Badge: "Multi-Tenant Cloud Ready" with Voice Scale Punch at Frame 159 */}
          <div
            style={{
              position: 'absolute',
              bottom: 20,
              right: -32,
              transform: `scale(${cloudBadgeSpring * pillScale})`,
              opacity: cloudBadgeSpring,
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              border: '2px solid #10b981',
              borderRadius: 20,
              padding: '12px 22px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.8), 0 0 35px rgba(16, 185, 129, 0.55)',
              zIndex: 40,
            }}
          >
            {/* Shockwave ring on frame 159 voice punch */}
            {frame >= 159 && frame <= 190 && (
              <div
                style={{
                  position: 'absolute',
                  inset: -4,
                  borderRadius: 24,
                  border: '2px solid #10b981',
                  transform: `scale(${shockwaveScale})`,
                  opacity: shockwaveOpacity,
                  pointerEvents: 'none',
                }}
              />
            )}
            <span style={{ fontSize: 20 }}>⚡</span>
            <div>
              <div style={{ color: '#10b981', fontSize: 16, fontWeight: 900 }}>
                Multi-Tenant Cloud Ready
              </div>
              <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 600 }}>
                Instant Sync • 0s Downtime
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene1" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
