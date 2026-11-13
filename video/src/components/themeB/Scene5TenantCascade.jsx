import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene5TenantCascade = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs
  const textSpring1 = spring({ frame, fps, config: { damping: 14, stiffness: 220 } });
  const textSpring2 = spring({ frame: frame - 38, fps, config: { damping: 14, stiffness: 220 } });
  const ctaSpring = spring({ frame: frame - 24, fps, config: { damping: 14, stiffness: 220 } });
  const cascadeSpring = spring({ frame: frame - 8, fps, config: { damping: 14, stiffness: 210 } });

  // Floating sway
  const floatY = Math.sin(frame * 0.04) * 4;
  const floatRot = Math.sin(frame * 0.03) * 1.5;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#050711',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 100px',
        boxSizing: 'border-box',
      }}
    >
      {/* Background Volumetric Blue Spotlight (Signature element from Image 4!) */}
      <div
        style={{
          position: 'absolute',
          top: '20%',
          right: '15%',
          width: 800,
          height: 600,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(37, 99, 235, 0.4) 0%, rgba(6, 182, 212, 0.2) 40%, rgba(5, 7, 17, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* LEFT: Typography & Neon CTA Button */}
      <div
        style={{
          maxWidth: 620,
          zIndex: 30,
        }}
      >
        <h1
          style={{
            fontSize: 64,
            fontWeight: 800,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
            color: '#ffffff',
            margin: 0,
            textShadow: '0 4px 30px rgba(0, 0, 0, 0.8)',
          }}
        >
          <div style={{ transform: `scale(${0.92 + textSpring1 * 0.08}) translateY(${(1 - textSpring1) * 20}px)`, opacity: textSpring1 }}>
            Run Every Store.
          </div>
          <div style={{ transform: `scale(${0.92 + textSpring2 * 0.08}) translateY(${(1 - textSpring2) * 20}px)`, opacity: textSpring2, marginTop: 4 }}>
            Control Every Tenant.
          </div>
        </h1>

        <p
          style={{
            fontSize: 18,
            color: '#94a3b8',
            marginTop: 20,
            marginBottom: 36,
            lineHeight: 1.5,
          }}
        >
          Complete multi-tenant isolation with unified executive oversight across retail branches and wholesale hubs.
        </p>

        {/* Glowing Neon CTA Button (Signature element from Image 4!) */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: '16px 36px',
            borderRadius: 16,
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '2px solid transparent',
            backgroundImage: 'linear-gradient(rgba(15, 23, 42, 0.95), rgba(15, 23, 42, 0.95)), linear-gradient(135deg, #06b6d4, #8b5cf6)',
            backgroundOrigin: 'border-box',
            backgroundClip: 'padding-box, border-box',
            boxShadow: '0 0 35px rgba(6, 182, 212, 0.45), 0 15px 30px rgba(0, 0, 0, 0.6)',
            transform: `scale(${ctaSpring})`,
            opacity: ctaSpring,
            cursor: 'pointer',
          }}
        >
          <span style={{ color: '#ffffff', fontSize: 18, fontWeight: 700, letterSpacing: '-0.01em' }}>
            Launch Your Billing Platform
          </span>
          <span style={{ color: '#06b6d4', fontSize: 20, fontWeight: 800 }}>
            →
          </span>
        </div>
      </div>

      {/* RIGHT: Isometric 3D Layered Cascade of Multi-Tenant Dashboards (Signature element from Image 4!) */}
      <div
        style={{
          position: 'relative',
          width: 700,
          height: 640,
          perspective: 1200,
          transform: `scale(${cascadeSpring}) translateY(${floatY}px)`,
          opacity: cascadeSpring,
        }}
      >
        {/* Cascade Container */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transformStyle: 'preserve-3d',
            transform: `rotateY(-24deg) rotateX(16deg) rotateZ(${-6 + floatRot}deg)`,
          }}
        >
          {/* Card 3: Deepest Layer (Database Partition Monitor) */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 80,
              width: 580,
              height: 380,
              borderRadius: 24,
              backgroundColor: 'rgba(15, 23, 42, 0.7)',
              border: '1.5px solid rgba(139, 92, 246, 0.35)',
              boxShadow: '0 30px 70px -15px rgba(0, 0, 0, 0.9)',
              transform: 'translateZ(-90px)',
              padding: 24,
              boxSizing: 'border-box',
              filter: 'blur(1px)',
              opacity: 0.65,
            }}
          >
            <div style={{ color: '#8b5cf6', fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
              SHARDED CLUSTER • US-EAST-TENANT-04
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              {[...Array(8)].map((_, i) => (
                <div key={i} style={{ height: 36, backgroundColor: 'rgba(139, 92, 246, 0.15)', borderRadius: 8 }} />
              ))}
            </div>
          </div>

          {/* Card 2: Middle Layer (Branch Stock & Orders) */}
          <div
            style={{
              position: 'absolute',
              top: 50,
              left: 40,
              width: 580,
              height: 380,
              borderRadius: 24,
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              border: '1.5px solid rgba(6, 182, 212, 0.45)',
              boxShadow: '0 30px 70px -15px rgba(0, 0, 0, 0.9)',
              transform: 'translateZ(-40px)',
              padding: 24,
              boxSizing: 'border-box',
              opacity: 0.85,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#06b6d4', fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
              <span>BRANCH TELEMETRY</span>
              <span>12 Stores Active</span>
            </div>
            <div style={{ display: 'flex', gap: 12, height: 60, alignItems: 'flex-end', marginBottom: 16 }}>
              {[40, 65, 50, 85, 70, 95, 60, 80].map((h, i) => (
                <div key={i} style={{ flex: 1, height: `${h}%`, backgroundColor: '#06b6d4', borderRadius: 4 }} />
              ))}
            </div>
          </div>

          {/* Card 1: Topmost Foreground Layer (Live Executive Dashboard) */}
          <div
            style={{
              position: 'absolute',
              top: 100,
              left: 0,
              width: 600,
              height: 420,
              borderRadius: 24,
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              border: '2px solid rgba(56, 189, 248, 0.65)',
              boxShadow: '0 35px 90px -15px rgba(0, 0, 0, 0.95), 0 0 50px rgba(56, 189, 248, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.3)',
              backdropFilter: 'blur(20px)',
              transform: 'translateZ(20px)',
              padding: 26,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {/* Window Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#10b981', boxShadow: '0 0 10px #10b981' }} />
                <span style={{ color: '#ffffff', fontSize: 15, fontWeight: 800 }}>
                  Master Tenant Dashboard
                </span>
              </div>
              <span style={{ padding: '3px 10px', borderRadius: 9999, backgroundColor: '#2563eb', color: '#ffffff', fontSize: 10, fontWeight: 800 }}>
                ENTERPRISE
              </span>
            </div>

            {/* Glowing Analytics Wave */}
            <div style={{ margin: '14px 0' }}>
              <svg width="100%" height="90" viewBox="0 0 550 90">
                <path
                  d="M 10 70 Q 140 20, 260 50 T 540 20"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="3.5"
                  filter="drop-shadow(0 0 10px #38bdf8)"
                />
              </svg>
            </div>

            {/* Customer List Telemetry */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94a3b8', fontSize: 11, fontWeight: 700, marginBottom: 8 }}>
                <span>Store Name</span>
                <span>Location</span>
                <span style={{ textAlign: 'right' }}>Revenue</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#ffffff', fontSize: 12, fontWeight: 600, padding: '4px 0' }}>
                <span>Patel Healthcare Ahmedabad</span>
                <span style={{ color: '#94a3b8' }}>Gujarat</span>
                <span style={{ color: '#10b981', fontFamily: 'JetBrains Mono, monospace' }}>₹14,58,200</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#ffffff', fontSize: 12, fontWeight: 600, padding: '4px 0' }}>
                <span>Surat Central Distribution</span>
                <span style={{ color: '#94a3b8' }}>Gujarat</span>
                <span style={{ color: '#10b981', fontFamily: 'JetBrains Mono, monospace' }}>₹6,96,615</span>
              </div>
            </div>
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
