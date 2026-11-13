import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BgMesh } from '../components/BgMesh';
import { Grade } from '../components/Grade';
import { Grain } from '../components/Grain';
import { BrowserMockup } from '../components/BrowserMockup';
import { GlassCard } from '../components/GlassCard';
import { TabularCounter } from '../components/TabularCounter';
import { Pill } from '../components/Pill';
import { IconBox, IconTrending, IconShield, IconAlertCircle, IconCheck } from '../components/SvgIcons';
import { theme } from '../theme';
import { FONT_BODY, FONT_HEADING, FONT_MONO } from '../fonts';

export const Scene4BatchInventory = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Entrance spring
  const entrance = spring({ frame, fps, config: theme.spring.hero });
  const opacity = interpolate(entrance, [0, 1], [0, 1]);
  const translateY = interpolate(entrance, [0, 1], [30, 0]);

  // Stable scale and pan to keep 100% of the UI visible without vertical cut
  const inventoryScale = 1.0;
  const inventoryPanY = 0;

  // Staggered HUD cards on right
  const fifoCardSpring = spring({ frame: frame - 20, fps, config: theme.spring.snappy });
  const radarCardSpring = spring({ frame: frame - 60, fps, config: theme.spring.snappy });
  const deadStockCardSpring = spring({ frame: frame - 120, fps, config: theme.spring.snappy });

  // Expiry buckets animated widths
  const bucketProgress = interpolate(frame, [65, 120], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const buckets = [
    { label: 'EXPIRED', count: '14 items', color: theme.colors.critical, bg: 'rgba(244, 63, 94, 0.12)', width: '8%' },
    { label: '0-30d', count: '28 items', color: theme.colors.saffron, bg: 'rgba(249, 115, 22, 0.12)', width: '15%' },
    { label: '31-60d', count: '46 items', color: theme.colors.warning, bg: 'rgba(245, 158, 11, 0.12)', width: '22%' },
    { label: '61-90d', count: '74 items', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', width: '25%' },
    { label: '90+d', count: '312 items', color: theme.colors.indiaGreen, bg: 'rgba(16, 185, 129, 0.12)', width: '45%' },
    { label: 'No Expiry', count: '520 items', color: theme.colors.textMuted, bg: 'rgba(148, 163, 184, 0.12)', width: '60%' },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <BgMesh primaryColor={theme.colors.saffron} centerColor={theme.colors.ashokaBlue} accentColor={theme.colors.indiaGreen} />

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
        {/* Left 56%: Inventory & Batch Management Mockup */}
        <div
          style={{
            flex: '0 0 56%',
            height: '100%',
          }}
        >
          <BrowserMockup
            src="inventory-batches-fresh.png"
            title="app.bharatenterprise.com/reports/inventory (FIFO Batch & Expiry Radar)"
            scale={inventoryScale}
            translateY={inventoryPanY}
            height="100%"
          />
        </div>

        {/* Right 42%: FIFO Telemetry & 6-Bucket Expiry Radar */}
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
          {/* Card 1: Automated FIFO Batch Allocation */}
          <div
            style={{
              opacity: interpolate(fifoCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(fifoCardSpring, [0, 1], [25, 0])}px)`,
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
                    <IconBox size={18} color={theme.colors.saffron} />
                  </div>
                  <div>
                    <h4 style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                      Automated FIFO Engine
                    </h4>
                    <span style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      Strict First-In-First-Out Lot Depletion
                    </span>
                  </div>
                </div>
                <Pill label="Auto Allocation" accentColor={theme.colors.saffron} fontSize={11.5} style={{ padding: '3px 8px' }} />
              </div>

              <div style={{ backgroundColor: 'rgba(255, 255, 255, 0.05)', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: FONT_MONO }}>
                  <span style={{ color: theme.colors.indiaGreen, fontWeight: 700 }}>✓ Lot #B-2024-09</span>
                  <span style={{ color: theme.colors.textSecondary }}>Exp: 11/2026 • Oldest First</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: FONT_MONO }}>
                  <span style={{ color: theme.colors.textMuted }}>• Lot #B-2025-04</span>
                  <span style={{ color: theme.colors.textMuted }}>Exp: 05/2027 • Reserved in Queue</span>
                </div>
              </div>
            </GlassCard>
          </div>

          {/* Card 2: All 6 Real Expiry Buckets */}
          <div
            style={{
              opacity: interpolate(radarCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(radarCardSpring, [0, 1], [25, 0])}px)`,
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
                <span style={{ fontFamily: FONT_HEADING, fontSize: 15, fontWeight: 700, color: theme.colors.textHeadings }}>
                  Comprehensive Expiry Radar (6 Buckets)
                </span>
                <span style={{ fontSize: 11.5, fontFamily: FONT_MONO, color: theme.colors.textMuted }}>
                  Zero Dead Stock
                </span>
              </div>

              {/* Grid of the 6 Real Expiry Buckets */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {buckets.map((b, idx) => (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: b.bg,
                      border: `1px solid ${b.color}33`,
                      borderRadius: 8,
                      padding: '8px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: FONT_BODY, fontSize: 12, fontWeight: 700, color: b.color }}>
                        {b.label}
                      </span>
                      <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: theme.colors.textPrimary, fontWeight: 600 }}>
                        {b.count}
                      </span>
                    </div>
                    {/* Micro Progress Bar */}
                    <div style={{ height: 4, backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Number(b.width.replace('%', '')) * bucketProgress}%`,
                          backgroundColor: b.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>

          {/* Card 3: Dead Stock Prevented Valuation */}
          <div
            style={{
              opacity: interpolate(deadStockCardSpring, [0, 1], [0, 1]),
              transform: `translateX(${interpolate(deadStockCardSpring, [0, 1], [25, 0])}px)`,
            }}
          >
            <GlassCard
              style={{
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(16, 185, 129, 0.45)',
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.indiaGreen, fontFamily: FONT_BODY }}>
                  Dead Stock Prevented This Quarter
                </div>
                <TabularCounter
                  from={0}
                  to={142800.0}
                  startFrame={120}
                  durationInFrames={40}
                  fontSize={24}
                  color={theme.colors.indiaGreen}
                />
              </div>
              <Pill label="100% Capital Saved" accentColor={theme.colors.indiaGreen} fontSize={12} style={{ padding: '4px 10px', backgroundColor: 'rgba(15, 23, 42, 0.9)' }} />
            </GlassCard>
          </div>
        </div>
      </div>

      <Grade tint={theme.colors.saffron} intensity={0.03} />
      <Grain />
    </AbsoluteFill>
  );
};
