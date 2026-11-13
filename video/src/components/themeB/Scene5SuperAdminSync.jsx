import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene5SuperAdminSync = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs (12-14 frame settling)
  const bannerSpring = spring({ frame: frame - 4, fps, config: { damping: 14, stiffness: 220 } });
  const titleSpring = spring({ frame: frame - 12, fps, config: { damping: 14, stiffness: 220 } });
  const tilesSpring = spring({ frame: frame - 20, fps, config: { damping: 14, stiffness: 220 } });
  const logsSpring = spring({ frame: frame - 28, fps, config: { damping: 14, stiffness: 220 } });

  // Voice sync interactions: At frame 86 ("instant multi-branch sync"), flip switch to ON with bright glow
  const isSyncOn = frame >= 86;
  const syncToggleSpring = spring({ frame: frame - 86, fps, config: { damping: 12, stiffness: 240 } });
  const togglePos = isSyncOn ? interpolate(syncToggleSpring, [0, 1], [4, 30]) : 4;
  const toggleGlow = isSyncOn ? '0 0 25px rgba(6, 182, 212, 0.8), 0 0 45px rgba(16, 185, 129, 0.4)' : 'none';

  // Floating sway
  const floatY = Math.sin(frame * 0.04) * 4;

  const auditLogs = [
    { hash: 'sha256:e3b0c442...98f1', action: 'Diagnostic Session Started', target: 'Tenant #T-882 (Read-Only)', status: 'AUDITED' },
    { hash: 'sha256:7a92f1b0...d402', action: 'Multi-Branch Sync Reconciled', target: 'Branch AMD-01 ↔ SUR-02', status: 'SYNCED' },
    { hash: 'sha256:9c12e841...33a9', action: 'Tenant Isolation Verification', target: 'Partition Key Encrypted', status: 'VERIFIED' },
    { hash: 'sha256:3d88b40a...19e5', action: 'Ledger Hash Chain Checksum', target: 'Root Block Match 100%', status: 'IMMUTABLE' },
  ];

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
        padding: '40px 80px',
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

      {/* 1. TOP WARNING BANNER: Diagnostic Support Session (ActiveSupportBanner.jsx) */}
      <div
        style={{
          width: '100%',
          maxWidth: 1240,
          borderRadius: 20,
          backgroundColor: 'rgba(245, 158, 11, 0.12)',
          border: '1.5px solid rgba(245, 158, 11, 0.6)',
          padding: '12px 24px',
          boxSizing: 'border-box',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 0 35px rgba(245, 158, 11, 0.2)',
          transform: `scale(${bannerSpring}) translateY(${(1 - bannerSpring) * -30}px)`,
          opacity: bannerSpring,
          marginBottom: 20,
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: 22 }}>⚠️</span>
          <div>
            <div style={{ color: '#fbbf24', fontSize: 16, fontWeight: 800 }}>
              Diagnostic Support Session: <span style={{ color: '#38bdf8' }}>Read-Only &amp; Audited</span>
            </div>
            <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 500 }}>
              Zero-Trust Super Admin Control Plane • Cryptographically Sealed
            </div>
          </div>
        </div>

        {/* Live Countdown Timer & ECG Pulse */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ backgroundColor: 'rgba(245, 158, 11, 0.2)', border: '1px solid rgba(245, 158, 11, 0.4)', borderRadius: 8, padding: '4px 10px', color: '#fbbf24', fontSize: 12, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
            ⏱️ 14:32 remaining
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width="50" height="20" viewBox="0 0 50 20">
              <path
                d="M 0 10 L 16 10 L 21 2 L 27 18 L 32 6 L 37 12 L 50 10"
                fill="none"
                stroke="#10b981"
                strokeWidth="2.2"
                strokeLinecap="round"
                filter="drop-shadow(0 0 6px #10b981)"
              />
            </svg>
            <span style={{ color: '#10b981', fontSize: 11, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
              LIVE
            </span>
          </div>
        </div>
      </div>

      {/* Main Control Plane Stage */}
      <div
        style={{
          width: '100%',
          maxWidth: 1240,
          transform: `translateY(${floatY}px)`,
          zIndex: 20,
        }}
      >
        {/* Title Bar & Multi-Branch Sync Toggle */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
            transform: `scale(${titleSpring})`,
            opacity: titleSpring,
          }}
        >
          <div>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: '#ffffff', margin: 0 }}>
              Super Admin Multi-Tenant Control Plane
            </h2>
            <p style={{ color: '#94a3b8', fontSize: 13, margin: '4px 0 0 0' }}>
              Multi-store orchestration with tenant data isolation
            </p>
          </div>

          {/* Multi-Branch Sync Toggle Control */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              border: '1.5px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 9999,
              padding: '8px 20px',
              boxShadow: toggleGlow,
              transition: 'box-shadow 0.2s ease',
            }}
          >
            <span style={{ color: '#ffffff', fontSize: 13, fontWeight: 700 }}>
              🔄 Multi-Branch Sync:
            </span>
            <span
              style={{
                color: isSyncOn ? '#10b981' : '#94a3b8',
                fontWeight: 800,
                fontSize: 13,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            >
              {isSyncOn ? 'ACTIVE (ON)' : 'STANDBY (OFF)'}
            </span>

            {/* Toggle switch visual */}
            <div
              style={{
                width: 54,
                height: 28,
                borderRadius: 14,
                backgroundColor: isSyncOn ? '#10b981' : '#334155',
                position: 'relative',
                transition: 'background-color 0.2s ease',
                boxShadow: isSyncOn ? '0 0 16px #10b981' : 'none',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 4,
                  left: togglePos,
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  backgroundColor: '#ffffff',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.4)',
                }}
              />
            </div>
          </div>
        </div>

        {/* 3 Metrics Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: 20,
            marginBottom: 20,
            transform: `scale(${tilesSpring})`,
            opacity: tilesSpring,
          }}
        >
          {/* Tile 1: Active Tenants */}
          <div
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              border: '1.5px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 20,
              padding: '18px 24px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
            }}
          >
            <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600 }}>Active Tenants</div>
            <div style={{ color: '#38bdf8', fontSize: 36, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', margin: '6px 0' }}>
              142
            </div>
            <div style={{ color: '#10b981', fontSize: 11.5, fontWeight: 700 }}>
              Across 28 Indian Cities
            </div>
          </div>

          {/* Tile 2: Monthly Recurring Revenue */}
          <div
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              border: '1.5px solid rgba(16, 185, 129, 0.45)',
              borderRadius: 20,
              padding: '18px 24px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6), 0 0 25px rgba(16, 185, 129, 0.2)',
            }}
          >
            <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600 }}>Monthly Recurring (MRR)</div>
            <div style={{ color: '#10b981', fontSize: 36, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', margin: '6px 0' }}>
              ₹18.4L
            </div>
            {/* Live equalizer bars */}
            <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 16 }}>
              {[8, 14, 11, 16, 13, 15, 12, 16].map((h, i) => (
                <div key={i} style={{ width: 4, height: h, backgroundColor: '#10b981', borderRadius: 2 }} />
              ))}
            </div>
          </div>

          {/* Tile 3: System Health */}
          <div
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              border: '1.5px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 20,
              padding: '18px 24px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
            }}
          >
            <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600 }}>Cluster System Health</div>
            <div style={{ color: '#ffffff', fontSize: 36, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', margin: '6px 0' }}>
              99.8%
            </div>
            <div style={{ color: '#38bdf8', fontSize: 11.5, fontWeight: 700 }}>
              0 Lost Packets • ACID Guaranteed
            </div>
          </div>
        </div>

        {/* Cryptographic SHA-256 Audit Logs Terminal */}
        <div
          style={{
            backgroundColor: 'rgba(11, 15, 25, 0.95)',
            border: '1.5px solid rgba(56, 189, 248, 0.35)',
            borderRadius: 20,
            padding: '16px 22px',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85)',
            transform: `scale(${logsSpring})`,
            opacity: logsSpring,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#38bdf8', fontSize: 13, fontWeight: 800 }}>
                🔐 Cryptographic SHA-256 Audit Log Ledger
              </span>
              <span style={{ color: '#10b981', fontSize: 10, fontWeight: 800, backgroundColor: 'rgba(16, 185, 129, 0.2)', padding: '2px 8px', borderRadius: 4 }}>
                CHAIN INTEGRITY 100% VERIFIED
              </span>
            </div>

            <span style={{ color: '#94a3b8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}>
              ECDSA P-256 Validated
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11.5 }}>
            {auditLogs.map((log, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '7px 12px',
                  backgroundColor: 'rgba(15, 23, 42, 0.7)',
                  borderRadius: 8,
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: '#f59e0b', fontSize: 11 }}>{log.hash}</span>
                  <span style={{ color: '#e2e8f0', fontFamily: 'Inter, sans-serif', fontWeight: 600 }}>{log.action}</span>
                  <span style={{ color: '#94a3b8', fontSize: 11 }}>[{log.target}]</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: '#94a3b8', fontSize: 10, backgroundColor: 'rgba(255, 255, 255, 0.08)', padding: '2px 6px', borderRadius: 4 }}>
                    [REDACTED]
                  </span>
                  <span style={{ color: '#10b981', fontWeight: 800, fontSize: 11 }}>
                    {log.status} ●
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene5" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
