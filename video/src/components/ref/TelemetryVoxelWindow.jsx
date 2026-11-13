import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { refTheme } from '../../refTheme';

export const TelemetryVoxelWindow = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Entrance spring for console panel
  const panelSpring = spring({
    frame,
    fps,
    config: refTheme.spring.hero,
  });

  // Pipeline stages definition
  const stages = useMemo(() => [
    {
      id: 1,
      time: '00:00.012',
      name: 'DEBOUNCED ENTITY LOOKUP',
      detail: 'Patel Medical & Surgicals • GSTIN 24AADCP1254F1Z5',
      badge: 'MATCH 0.4ms',
      badgeColor: '#10b981',
      startFrame: 15,
    },
    {
      id: 2,
      time: '00:00.045',
      name: 'FIFO LOT ALLOCATION',
      detail: 'Dolo 650mg • Lot #DL26A04 (Depleted Oldest Lot First)',
      badge: 'ALLOCATED',
      badgeColor: '#2563eb',
      startFrame: 45,
    },
    {
      id: 3,
      time: '00:00.078',
      name: 'REAL-TIME GST PARTITION',
      detail: 'CGST ₹2,933.28 (9%) + SGST ₹2,933.28 (9%) Slabs Balanced',
      badge: 'BALANCED',
      badgeColor: '#6366f1',
      startFrame: 75,
    },
    {
      id: 4,
      time: '00:00.102',
      name: 'ATOMIC KHATA RECONCILIATION',
      detail: 'Zero Read-Modify-Write • Direct Atomic $inc • Δ = ₹0.0000',
      badge: 'ATOMIC $inc',
      badgeColor: '#10b981',
      startFrame: 105,
    },
    {
      id: 5,
      time: '00:00.125',
      name: 'PUBLIC TOKEN ENCRYPTION',
      detail: 'AES-256-GCM Verified Payload • Instant Shareable Link',
      badge: 'SIGNED',
      badgeColor: '#0ea5e9',
      startFrame: 135,
    },
  ], []);

  // 3D Voxel Cube Rotation Matrix
  const cubeRotY = interpolate(frame, [0, 190], [0, 360]);
  const cubeRotX = 22 + Math.sin(frame * 0.04) * 8;
  const cubeRotZ = -12;

  // Generate 4x4x4 isometric voxel points
  const voxelGrid = useMemo(() => {
    const voxels = [];
    const size = 3;
    const spacing = 34;

    for (let x = -size; x <= size; x += 2) {
      for (let y = -size; y <= size; y += 2) {
        for (let z = -size; z <= size; z += 2) {
          const dist = Math.sqrt(x * x + y * y + z * z);
          voxels.push({ x: x * spacing, y: y * spacing, z: z * spacing, dist });
        }
      }
    }
    return voxels;
  }, []);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#030712',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 80px',
        gap: 60,
      }}
    >
      {/* Background Subtle Tech Guidelines */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse at 70% 50%, rgba(139, 92, 246, 0.12) 0%, rgba(3, 7, 18, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* LEFT: Enterprise Cryptographic Telemetry Inspector (Slate-950, Anti-Vibecoded) */}
      <div
        style={{
          flex: '0 0 680px',
          backgroundColor: '#0b1120',
          borderRadius: 20,
          border: '1.5px solid rgba(56, 189, 248, 0.25)',
          boxShadow: '0 24px 64px -12px rgba(0, 0, 0, 0.9), 0 0 35px rgba(56, 189, 248, 0.12)',
          transform: `scale(${panelSpring})`,
          opacity: panelSpring,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header: Enterprise Telemetry Status Bar */}
        <div
          style={{
            padding: '16px 22px',
            backgroundColor: '#070d18',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 16 }}>⚡</span>
            <span style={{ color: '#f8fafc', fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              BHARAT TRANSACTION ENGINE • MONOTONIC LEDGER PIPELINE
            </span>
          </div>

          {/* Live Pulsing Ping */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 10px',
              borderRadius: 9999,
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                backgroundColor: '#10b981',
                boxShadow: '0 0 10px #10b981',
              }}
            />
            <span style={{ color: '#10b981', fontSize: 10.5, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>
              0.04ms LATENCY
            </span>
          </div>
        </div>

        {/* Pipeline Execution Stages */}
        <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {stages.map((stage) => {
            const isStageActive = frame >= stage.startFrame;
            const stageProgress = spring({
              frame: frame - stage.startFrame,
              fps,
              config: refTheme.spring.snappy,
            });

            return (
              <div
                key={stage.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 10,
                  backgroundColor: isStageActive ? 'rgba(15, 23, 42, 0.75)' : 'rgba(15, 23, 42, 0.25)',
                  border: isStageActive ? '1px solid rgba(255, 255, 255, 0.12)' : '1px solid rgba(255, 255, 255, 0.04)',
                  opacity: isStageActive ? stageProgress : 0.35,
                  transform: isStageActive ? `translateX(${(1 - stageProgress) * -16}px)` : 'none',
                  transition: 'background-color 0.2s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span style={{ color: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>
                    {stage.time}
                  </span>
                  <div>
                    <div style={{ color: '#f8fafc', fontSize: 12.5, fontWeight: 700, letterSpacing: '0.02em' }}>
                      {stage.name}
                    </div>
                    <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 500, marginTop: 2 }}>
                      {stage.detail}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    padding: '3px 9px',
                    borderRadius: 6,
                    backgroundColor: `${stage.badgeColor}22`,
                    color: stage.badgeColor,
                    border: `1px solid ${stage.badgeColor}44`,
                    fontSize: 10,
                    fontWeight: 800,
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  {stage.badge}
                </div>
              </div>
            );
          })}
        </div>

        {/* Cryptographic Verification Footer */}
        <div
          style={{
            padding: '12px 22px',
            backgroundColor: '#070d18',
            borderTop: '1px solid rgba(255, 255, 255, 0.06)',
            fontSize: 10.5,
            fontFamily: 'JetBrains Mono, monospace',
            color: '#64748b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>SHA-256 HASH CHAIN: 9e5b8...f3c2 • MONOTONIC SEQ #875</span>
          <span style={{ color: '#10b981', fontWeight: 700 }}>ACID COMMITTED</span>
        </div>
      </div>

      {/* RIGHT: Rotating 3D LED Voxel Matrix Cube */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1000,
        }}
      >
        <div
          style={{
            width: 320,
            height: 320,
            position: 'relative',
            transformStyle: 'preserve-3d',
            transform: `rotateX(${cubeRotX}deg) rotateY(${cubeRotY}deg) rotateZ(${cubeRotZ}deg)`,
          }}
        >
          {voxelGrid.map((vox, i) => {
            const pulse = (Math.sin(frame * 0.1 + vox.dist * 0.2) + 1) / 2;
            const isCyan = i % 2 === 0;
            const color = isCyan ? '#06b6d4' : '#8b5cf6';

            return (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: 160 + vox.x,
                  top: 160 + vox.y,
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  backgroundColor: color,
                  transform: `translateZ(${vox.z}px)`,
                  boxShadow: `0 0 12px ${color}`,
                  opacity: 0.4 + pulse * 0.6,
                }}
              />
            );
          })}
        </div>

        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <div style={{ color: '#f8fafc', fontSize: 16, fontWeight: 700 }}>
            Atomic Concurrency Matrix
          </div>
          <div style={{ color: '#06b6d4', fontSize: 12, fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', marginTop: 4 }}>
            Zero Read-Modify-Write Race Hazards
          </div>
        </div>
      </div>
    </div>
  );
};
