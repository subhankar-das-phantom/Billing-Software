import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BgMesh } from '../components/BgMesh';
import { Grade } from '../components/Grade';
import { Grain } from '../components/Grain';
import { BrowserMockup } from '../components/BrowserMockup';
import { GlassCard } from '../components/GlassCard';
import { TabularCounter } from '../components/TabularCounter';
import { Pill } from '../components/Pill';
import { IconCheck, IconShield, IconLink, IconShare, IconTrending, IconZap } from '../components/SvgIcons';
import { theme } from '../theme';
import { FONT_BODY, FONT_HEADING, FONT_MONO } from '../fonts';

export const Scene3KhataPaisaParity = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Entrance spring
  const entrance = spring({ frame, fps, config: theme.spring.hero });
  const opacity = interpolate(entrance, [0, 1], [0, 1]);
  const translateY = interpolate(entrance, [0, 1], [30, 0]);

  // Stable scale to ensure zero vertical clipping
  const ledgerScale = 1.0;
  const ledgerPanY = 0;

  // Staggered HUD cards on right
  const balanceCardSpring = spring({ frame: frame - 20, fps, config: theme.spring.snappy });
  const selfHealingSpring = spring({ frame: frame - 65, fps, config: theme.spring.snappy });
  const upiCardSpring = spring({ frame: frame - 110, fps, config: theme.spring.snappy });
  const paymentPingSpring = spring({ frame: frame - 175, fps, config: theme.spring.pop });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <BgMesh primaryColor={theme.colors.indiaGreen} centerColor={theme.colors.ashokaBlue} accentColor={theme.colors.saffron} />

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
        {/* Left 58%: Customer Ledger in Clean Light macOS Chrome */}
        <div
          style={{
            flex: '0 0 58%',
            height: '100%',
          }}
        >
          <BrowserMockup
            src="customer-ledger-fresh.png"
            title="app.bharatenterprise.com/customers/cust_001 (Live Khata & Statement)"
            scale={ledgerScale}
            translateY={ledgerPanY}
            height="100%"
          />
        </div>

        {/* Right 40%: Telemetry HUD & Live Reconciliation */}
        <div
          style={{
            flex: '0 0 40%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            justifyContent: 'center',
          }}
        >
          {/* Card 1: Exact Paisa Balance Header */}
          <div
            style={{
              opacity: interpolate(balanceCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(balanceCardSpring, [0, 1], [25, 0])}px)`,
            }}
          >
            <GlassCard
              style={{
                padding: '22px 26px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, color: theme.colors.textHeadings }}>
                  Customer Outstanding Khata
                </span>
                <Pill
                  label="Zero Drift"
                  accentColor={theme.colors.indiaGreen}
                  fontSize={12}
                  style={{ padding: '3px 10px' }}
                />
              </div>

              {/* Exact Paisa Running Total */}
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                <TabularCounter
                  from={38400.0}
                  to={23400.0}
                  startFrame={175}
                  durationInFrames={35}
                  fontSize={38}
                  decimals={2}
                  color={theme.colors.textHeadings}
                />
                <span style={{ fontSize: 14, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                  Due Balance
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: theme.colors.textSecondary, fontFamily: FONT_MONO, borderTop: `1px solid ${theme.colors.border}`, paddingTop: 10 }}>
                <span>Total Invoiced: ₹38,400.00</span>
                <span style={{ color: theme.colors.indiaGreen }}>{frame >= 200 ? 'Paid: ₹15,000.00' : 'Paid: ₹0.00'}</span>
              </div>
            </GlassCard>
          </div>

          {/* Card 2: Self-Healing Architecture (> ₹0.01 auto-repair) */}
          <div
            style={{
              opacity: interpolate(selfHealingSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(selfHealingSpring, [0, 1], [25, 0])}px)`,
            }}
          >
            <GlassCard
              style={{
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    backgroundColor: 'rgba(37, 99, 235, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconShield size={18} color="#60a5fa" />
                </div>
                <div>
                  <h4 style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                    Self-Healing Dynamic Parity
                  </h4>
                  <span style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                    Background DB Reconciliation on Read
                  </span>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontFamily: FONT_MONO,
                  fontSize: 12,
                  color: '#cbd5e1',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <code>|stored - liveDue| &gt; ₹0.01 ➔ Self-Heal (0ms lag)</code>
              </div>
            </GlassCard>
          </div>

          {/* Card 3: Public Invoice Link Sharing (Replaced non-existent Dynamic QR) */}
          <div
            style={{
              opacity: interpolate(upiCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(upiCardSpring, [0, 1], [25, 0])}px)`,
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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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
                    <IconLink size={18} color="#60a5fa" />
                  </div>
                  <span style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, color: theme.colors.textHeadings }}>
                    Public Invoice Link Sharing
                  </span>
                </div>
                <Pill label="AES-256 Encrypted" accentColor={theme.colors.indiaGreen} fontSize={11} style={{ padding: '2px 8px' }} />
              </div>

              {/* Secure Token Link Bar */}
              <div
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.9)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: '#93c5fd', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  app.bharatenterprise.com/invoices/public/inv_sec_892a...
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: theme.colors.indiaGreen,
                    backgroundColor: 'rgba(16, 185, 129, 0.2)',
                    padding: '2px 8px',
                    borderRadius: 4,
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <IconCheck size={12} color={theme.colors.indiaGreen} /> Link Copied
                </span>
              </div>

              <p style={{ fontFamily: FONT_BODY, fontSize: 12, color: theme.colors.textSecondary, margin: 0, lineHeight: 1.4 }}>
                Instant WhatsApp delivery. Customers view real-time invoices on any mobile or desktop browser and pay directly via UPI.
              </p>
            </GlassCard>
          </div>

          {/* Payment Arrival Toast Ping */}
          {frame >= 175 && (
            <div
              style={{
                opacity: interpolate(paymentPingSpring, [0, 1], [0, 1]),
                transform: `scale(${interpolate(paymentPingSpring, [0, 1], [0.92, 1])}) translateY(${interpolate(paymentPingSpring, [0, 1], [10, 0])}px)`,
              }}
            >
              <GlassCard
                style={{
                  padding: '12px 18px',
                  backgroundColor: 'rgba(16, 185, 129, 0.18)',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <IconCheck size={18} color={theme.colors.indiaGreen} />
                <span style={{ fontFamily: FONT_BODY, fontSize: 13, fontWeight: 600, color: theme.colors.indiaGreen }}>
                  ₹15,000.00 Received via UPI • Ledger Reconciled in Real-Time
                </span>
              </GlassCard>
            </div>
          )}
        </div>
      </div>

      <Grade tint={theme.colors.indiaGreen} intensity={0.03} />
      <Grain />
    </AbsoluteFill>
  );
};
