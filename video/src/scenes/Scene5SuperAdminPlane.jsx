import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BgMesh } from '../components/BgMesh';
import { Grade } from '../components/Grade';
import { Grain } from '../components/Grain';
import { BrowserMockup } from '../components/BrowserMockup';
import { GlassCard } from '../components/GlassCard';
import { TabularCounter } from '../components/TabularCounter';
import { Pill } from '../components/Pill';
import { IconShield, IconLock, IconServer, IconCheck, IconFileText, IconZap } from '../components/SvgIcons';
import { theme } from '../theme';
import { FONT_BODY, FONT_HEADING, FONT_MONO } from '../fonts';

export const Scene5SuperAdminPlane = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Entrance spring
  const entrance = spring({ frame, fps, config: theme.spring.hero });
  const opacity = interpolate(entrance, [0, 1], [0, 1]);
  const translateY = interpolate(entrance, [0, 1], [30, 0]);

  // Stable scale to ensure zero vertical clipping
  const adminScale = 1.0;
  const adminPanY = 0;

  // Staggered HUD cards on right
  const tenantCardSpring = spring({ frame: frame - 20, fps, config: theme.spring.snappy });
  const gstReportSpring = spring({ frame: frame - 65, fps, config: theme.spring.snappy });
  const aesGcmCardSpring = spring({ frame: frame - 110, fps, config: theme.spring.snappy });
  const toggleFlipSpring = spring({ frame: frame - 160, fps, config: theme.spring.snappy });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <BgMesh primaryColor={theme.colors.ashokaBlue} centerColor={theme.colors.saffron} accentColor={theme.colors.indiaGreen} />

      <div
        style={{
          width: '94%',
          height: '86%',
          display: 'flex',
          gap: 28,
          alignItems: 'stretch',
          opacity,
          transform: `translateY(${translateY}px)`,
          zIndex: 10,
        }}
      >
        {/* Left 56%: Super Admin Control Plane Mockup */}
        <div
          style={{
            flex: '0 0 56%',
            height: '100%',
          }}
        >
          <BrowserMockup
            src="admin-control-plane-fresh.png"
            title="app.bharatenterprise.com/admin/tenants (Multi-Tenant SuperAdmin Control Plane)"
            scale={adminScale}
            translateY={adminPanY}
            height="100%"
          />
        </div>

        {/* Right 42%: Multi-Tenant Sharding, GST Reports & 256-Bit Cryptography */}
        <div
          style={{
            flex: '0 0 42%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            justifyContent: 'center',
          }}
        >
          {/* Card 1: Multi-Tenant Sharding & Live Isolation */}
          <div
            style={{
              opacity: interpolate(tenantCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(tenantCardSpring, [0, 1], [25, 0])}px)`,
            }}
          >
            <GlassCard
              style={{
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      backgroundColor: 'rgba(37, 99, 235, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconServer size={18} color="#60a5fa" />
                  </div>
                  <div>
                    <h4 style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                      Multi-Tenant Sharding
                    </h4>
                    <span style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      100% Strict Database Partitioning
                    </span>
                  </div>
                </div>
                <Pill label="Zero Leakage" accentColor={theme.colors.ashokaBlue} fontSize={11.5} style={{ padding: '3px 8px' }} />
              </div>

              {/* Sharded Tenant Nodes */}
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '8px 10px', borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>Tenant A (Retail)</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>Sharded DB #01</div>
                </div>
                <div style={{ flex: 1, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '8px 10px', borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>Tenant B (Pharma)</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>Sharded DB #02</div>
                </div>
              </div>
            </GlassCard>
          </div>

          {/* Card 2: Operational GST Reports (/reports/gst) */}
          <div
            style={{
              opacity: interpolate(gstReportSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(gstReportSpring, [0, 1], [25, 0])}px)`,
            }}
          >
            <GlassCard
              style={{
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      backgroundColor: 'rgba(249, 115, 22, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconFileText size={18} color={theme.colors.saffron} />
                  </div>
                  <div>
                    <h4 style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                      Operational GST Engine
                    </h4>
                    <span style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      /reports/gst Auto-Computation
                    </span>
                  </div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: theme.colors.indiaGreen, fontFamily: FONT_MONO }}>
                  Portal-Ready JSON
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <span style={{ fontSize: 12, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '5px 12px', borderRadius: 6, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>
                  GSTR-1 Outward Supplies
                </span>
                <span style={{ fontSize: 12, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '5px 12px', borderRadius: 6, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>
                  GSTR-3B Tax Liability
                </span>
              </div>
            </GlassCard>
          </div>

          {/* Card 3: Authenticated 256-bit AES-GCM Share Tokens */}
          <div
            style={{
              opacity: interpolate(aesGcmCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(aesGcmCardSpring, [0, 1], [25, 0])}px)`,
            }}
          >
            <GlassCard
              style={{
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      backgroundColor: 'rgba(16, 185, 129, 0.18)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconLock size={18} color={theme.colors.indiaGreen} />
                  </div>
                  <div>
                    <h4 style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                      256-Bit AES-GCM Share Tokens
                    </h4>
                    <span style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      Expiring, Cryptographically Verified Links
                    </span>
                  </div>
                </div>
                <Pill label="SHA-256 Signed" accentColor={theme.colors.indiaGreen} fontSize={11.5} style={{ padding: '3px 8px' }} />
              </div>

              <div
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontFamily: FONT_MONO,
                  fontSize: 11.5,
                  color: '#cbd5e1',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <code>https://app.bharatenterprise.com/share/inv_enc_9a8f4c2e...</code>
              </div>

              {/* Instant Feature Override Switch */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: `1px solid ${theme.colors.border}` }}>
                <span style={{ fontSize: 12.5, fontFamily: FONT_BODY, color: theme.colors.textSecondary }}>
                  Enterprise Policy: Enforce 2FA & Audit Log
                </span>
                <div
                  style={{
                    width: 36,
                    height: 20,
                    borderRadius: 999,
                    backgroundColor: theme.colors.indiaGreen,
                    display: 'flex',
                    alignItems: 'center',
                    padding: '2px 3px',
                    justifyContent: 'flex-end',
                    boxShadow: '0 0 10px rgba(16, 185, 129, 0.4)',
                  }}
                >
                  <div style={{ width: 16, height: 16, borderRadius: '50%', backgroundColor: '#ffffff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                </div>
              </div>
            </GlassCard>
          </div>
        </div>
      </div>

      <Grade tint={theme.colors.ashokaBlue} intensity={0.03} />
      <Grain />
    </AbsoluteFill>
  );
};
