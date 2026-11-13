import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene4SuperAdminControl = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs
  const bannerSpring = spring({ frame: frame - 4, fps, config: { damping: 14, stiffness: 220 } });
  const titleSpring = spring({ frame: frame - 12, fps, config: { damping: 14, stiffness: 220 } });
  const tilesSpring = spring({ frame: frame - 20, fps, config: { damping: 14, stiffness: 220 } });
  const logsSpring = spring({ frame: frame - 28, fps, config: { damping: 14, stiffness: 220 } });

  // Voice sync toggle flip: At frame 150 ("multi-branch sync active"), flip switch to ON
  const isSyncOn = frame >= 145;
  const syncToggleSpring = spring({ frame: frame - 145, fps, config: { damping: 12, stiffness: 240 } });

  // Floating sway
  const floatY = Math.sin(frame * 0.04) * 4;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#050811',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '50px 80px',
        boxSizing: 'border-box',
      }}
    >
      {/* Background Volumetric Glow & Telemetry Grid */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0.2,
          pointerEvents: 'none',
        }}
      >
        <defs>
          <pattern id="telemetryGrid" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M 80 0 L 0 0 0 80" fill="none" stroke="rgba(56, 189, 248, 0.2)" strokeWidth="0.8" />
            <circle cx="80" cy="80" r="1.5" fill="rgba(56, 189, 248, 0.4)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#telemetryGrid)" />
      </svg>

      {/* 1. TOP WARNING BANNER: Diagnostic Support Session (Signature element from Image 5!) */}
      <div
        style={{
          width: '100%',
          maxWidth: 1200,
          borderRadius: 20,
          backgroundColor: 'rgba(245, 158, 11, 0.1)',
          border: '1.5px solid rgba(245, 158, 11, 0.5)',
          padding: '14px 28px',
          boxSizing: 'border-box',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 0 35px rgba(245, 158, 11, 0.15)',
          transform: `scale(${bannerSpring}) translateY(${(1 - bannerSpring) * -30}px)`,
          opacity: bannerSpring,
          marginBottom: 28,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: 20 }}>⚠️</span>
          <span style={{ color: '#fbbf24', fontSize: 16, fontWeight: 700 }}>
            Diagnostic Support Session: <span style={{ color: '#38bdf8' }}>Read-Only &amp; Audited</span>
          </span>
        </div>

        {/* ECG Heartbeat Line Animation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <svg width="60" height="24" viewBox="0 0 60 24">
            <path
              d="M 0 12 L 20 12 L 25 3 L 32 21 L 38 7 L 44 14 L 60 12"
              fill="none"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeLinecap="round"
              filter="drop-shadow(0 0 6px #10b981)"
            />
          </svg>
          <span style={{ color: '#10b981', fontSize: 11, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
            0.02ms
          </span>
        </div>
      </div>

      {/* 2. MIDDLE SECTION: Title & Toggles Header */}
      <div
        style={{
          width: '100%',
          maxWidth: 1200,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 24,
          transform: `translateY(${(1 - titleSpring) * 20}px)`,
          opacity: titleSpring,
        }}
      >
        <h2 style={{ color: '#ffffff', fontSize: 28, fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
          Zero-Trust Super Admin Control Plane
        </h2>

        {/* Interactive Toggles (Right) */}
        <div style={{ display: 'flex', gap: 14 }}>
          {/* Toggle 1: Multi-Branch Sync [Dynamic Flip ON/OFF with voice sync] */}
          <div
            style={{
              backgroundColor: isSyncOn ? 'rgba(6, 182, 212, 0.15)' : 'rgba(30, 41, 59, 0.5)',
              border: `1.5px solid ${isSyncOn ? '#06b6d4' : 'rgba(255, 255, 255, 0.15)'}`,
              borderRadius: 9999,
              padding: '6px 14px 6px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              boxShadow: isSyncOn ? '0 0 25px rgba(6, 182, 212, 0.45)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <span style={{ color: isSyncOn ? '#e0f2fe' : '#94a3b8', fontSize: 12, fontWeight: 700 }}>⇄ Multi-Branch Sync</span>
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 9999,
                backgroundColor: isSyncOn ? '#06b6d4' : '#475569',
                color: isSyncOn ? '#0f172a' : '#ffffff',
                fontSize: 10,
                fontWeight: 900,
                transform: `scale(${isSyncOn ? 1.05 : 0.95})`,
              }}
            >
              {isSyncOn ? 'ON' : 'OFF'}
            </span>
          </div>

          {/* Toggle 2: Tenant Isolation [ON] */}
          <div
            style={{
              backgroundColor: 'rgba(139, 92, 246, 0.12)',
              border: '1.5px solid #8b5cf6',
              borderRadius: 9999,
              padding: '6px 14px 6px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              boxShadow: '0 0 20px rgba(139, 92, 246, 0.3)',
            }}
          >
            <span style={{ color: '#f3e8ff', fontSize: 12, fontWeight: 700 }}>🔒 Tenant Isolation</span>
            <span style={{ padding: '2px 8px', borderRadius: 9999, backgroundColor: '#8b5cf6', color: '#0f172a', fontSize: 10, fontWeight: 900 }}>
              ON
            </span>
          </div>
        </div>
      </div>

      {/* 3. THREE 3D GLASS STAT TILES (Signature element from Image 5!) */}
      <div
        style={{
          width: '100%',
          maxWidth: 1200,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr 1fr',
          gap: 24,
          marginBottom: 28,
          transform: `scale(${tilesSpring}) translateY(${floatY}px)`,
          opacity: tilesSpring,
        }}
      >
        {/* Tile 1: 142 Active Tenants */}
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 22,
            padding: 24,
            boxShadow: '0 20px 50px -10px rgba(0, 0, 0, 0.8), 0 0 30px rgba(56, 189, 248, 0.2)',
            backdropFilter: 'blur(16px)',
          }}
        >
          <div style={{ color: '#38bdf8', fontSize: 44, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace' }}>
            142
          </div>
          <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600, marginTop: 4 }}>
            Active Tenants Sharded
          </div>
        </div>

        {/* Tile 2: ₹18.4L MRR */}
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '1.5px solid rgba(16, 185, 129, 0.45)',
            borderRadius: 22,
            padding: 24,
            boxShadow: '0 20px 50px -10px rgba(0, 0, 0, 0.8), 0 0 30px rgba(16, 185, 129, 0.2)',
            backdropFilter: 'blur(16px)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
          }}
        >
          <div>
            <div style={{ color: '#10b981', fontSize: 44, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace' }}>
              ₹18.4L
            </div>
            <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600, marginTop: 4 }}>
              Monthly Run-Rate (MRR)
            </div>
          </div>
          {/* Audio Telemetry Level Bars */}
          <div style={{ display: 'flex', gap: 4, height: 32, alignItems: 'flex-end' }}>
            {[8, 14, 22, 28, 18, 24, 30].map((h, i) => (
              <div
                key={i}
                style={{
                  width: 4,
                  height: h + Math.sin(frame * 0.2 + i) * 6,
                  borderRadius: 2,
                  backgroundColor: '#10b981',
                }}
              />
            ))}
          </div>
        </div>

        {/* Tile 3: 99.8% Health */}
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '1.5px solid rgba(255, 255, 255, 0.25)',
            borderRadius: 22,
            padding: 24,
            boxShadow: '0 20px 50px -10px rgba(0, 0, 0, 0.8)',
            backdropFilter: 'blur(16px)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
          }}
        >
          <div>
            <div style={{ color: '#ffffff', fontSize: 44, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace' }}>
              99.8%
            </div>
            <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600, marginTop: 4 }}>
              System Health SLA
            </div>
          </div>
          {/* Mini Sparkline SVG */}
          <svg width="80" height="30" viewBox="0 0 80 30">
            <path
              d="M 0 25 L 15 22 L 30 18 L 45 20 L 60 10 L 80 5"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.5"
            />
          </svg>
        </div>
      </div>

      {/* 4. BOTTOM DUAL SHA-256 AUDIT LOG STREAMS (Signature element from Image 5!) */}
      <div
        style={{
          width: '100%',
          maxWidth: 1200,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 24,
          transform: `translateY(${(1 - logsSpring) * 20}px)`,
          opacity: logsSpring,
        }}
      >
        {/* Stream 1 */}
        <div
          style={{
            backgroundColor: '#070b14',
            borderRadius: 16,
            border: '1px solid rgba(56, 189, 248, 0.2)',
            padding: '14px 18px',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 10.5,
            color: '#38bdf8',
            lineHeight: 1.6,
          }}
        >
          <div>AUDIT_OK [sha256:e3b0c442...391a0ad53566795ad...]</div>
          <div>AUDIT_OK [sha256:e3d184a8...d7538525b8153bd634...]</div>
          <div style={{ color: '#94a3b8' }}>SEC_TRACE: Session active • B-Tree Index Locked</div>
        </div>

        {/* Stream 2 */}
        <div
          style={{
            backgroundColor: '#070b14',
            borderRadius: 16,
            border: '1px solid rgba(16, 185, 129, 0.2)',
            padding: '14px 18px',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 10.5,
            color: '#10b981',
            lineHeight: 1.6,
          }}
        >
          <div>AUDIT_OK [sha256:e3b0c442...3f8656067b84...]</div>
          <div>AUDIT_OK [sha256:e3b0c442...3f8555071a12...]</div>
          <div style={{ color: '#94a3b8' }}>SEC_TRACE: Session active • ACID Monotonic Sequence Verified</div>
        </div>
      </div>

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene4" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
