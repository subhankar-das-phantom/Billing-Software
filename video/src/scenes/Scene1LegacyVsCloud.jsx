import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BgMesh } from '../components/BgMesh';
import { Grade } from '../components/Grade';
import { Grain } from '../components/Grain';
import { CameraRig } from '../components/CameraRig';
import { TabularCounter } from '../components/TabularCounter';
import { GlassCard } from '../components/GlassCard';
import { Pill } from '../components/Pill';
import { IconCheck, IconCross, IconLock, IconAlertCircle, IconSparkles } from '../components/SvgIcons';
import { theme } from '../theme';
import { FONT_BODY, FONT_HEADING, FONT_MONO } from '../fonts';

export const Scene1LegacyVsCloud = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // -------------------------------------------------------------
  // Phase 1: Revenue Ledger Card (Frames 0 - 110)
  // -------------------------------------------------------------
  const ledgerEntrance = spring({
    frame,
    fps,
    config: theme.spring.hero,
  });
  const ledgerScale = interpolate(ledgerEntrance, [0, 1], [0.92, 1]);
  const ledgerOpacity = interpolate(ledgerEntrance, [0, 1], [0, 1]);

  // Phase 1 Exit / Fade (Frames 100 - 120)
  const phase1Exit = spring({
    frame: frame - 105,
    fps,
    config: theme.spring.snappy,
  });
  const phase1Opacity = interpolate(phase1Exit, [0, 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const phase1TranslateY = interpolate(phase1Exit, [0, 1], [0, -30], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Where did it go? Question tag (Frames 82 - 115)
  const questionSpring = spring({ frame: frame - 82, fps, config: theme.spring.pop });

  // -------------------------------------------------------------
  // Phase 2: Archaic Legacy Bottleneck (Frames 115 - 225)
  // -------------------------------------------------------------
  const legacyEntrance = spring({
    frame: frame - 115,
    fps,
    config: theme.spring.hero,
  });
  const legacyOpacity = interpolate(legacyEntrance, [0, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const legacyY = interpolate(legacyEntrance, [0, 1], [30, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Tally & Marg Cards staggered pop
  const cardTally = spring({ frame: frame - 125, fps, config: theme.spring.snappy });
  const cardMarg = spring({ frame: frame - 165, fps, config: theme.spring.snappy });
  const cardKhataDrain = spring({ frame: frame - 195, fps, config: theme.spring.snappy });

  // Phase 2 Exit (Frames 220 - 235)
  const legacyExit = spring({
    frame: frame - 222,
    fps,
    config: theme.spring.snappy,
  });
  const legacyExitOpacity = interpolate(legacyExit, [0, 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const legacyExitScale = interpolate(legacyExit, [0, 1], [1, 0.94], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // -------------------------------------------------------------
  // Phase 3: Cloud Breakthrough & Brand Reveal (Frames 228 - 315)
  // -------------------------------------------------------------
  const brandEntrance = spring({
    frame: frame - 228,
    fps,
    config: theme.spring.hero,
  });
  const brandOpacity = interpolate(brandEntrance, [0, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const brandScale = interpolate(brandEntrance, [0, 1], [0.88, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const brandY = interpolate(brandEntrance, [0, 1], [25, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const badgeStagger = spring({ frame: frame - 250, fps, config: theme.spring.pop });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <CameraRig panXRange={[0, -10]} zoomRange={[1, 1.03]} rotateYRange={[0, -0.8]}>
        <BgMesh
          primaryColor={frame < 225 ? theme.colors.amber : theme.colors.saffron}
          centerColor={theme.colors.ashokaBlue}
          accentColor={frame < 225 ? theme.colors.critical : theme.colors.indiaGreen}
        />

        {/* ========================================================= */}
        {/* PHASE 1: Revenue Ledger Card (Frames 0 - 115)             */}
        {/* ========================================================= */}
        {frame < 120 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 20,
            }}
          >
            <div
              style={{
                width: 900,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 20,
                opacity: ledgerOpacity * phase1Opacity,
                transform: `scale(${ledgerScale}) translateY(${phase1TranslateY}px)`,
                position: 'relative',
              }}
            >
              <Pill
                label="ANNUAL FINANCIAL AUDIT • FY 2025-26"
                accentColor={theme.colors.saffron}
                fontSize={14}
              />

              <GlassCard
                glow={theme.colors.shadowMockup}
                style={{
                  width: '100%',
                  padding: '44px 50px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 20,
                }}
              >
                <span
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 16,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: theme.colors.textMuted,
                  }}
                >
                  Calculated Gross Revenue Recorded
                </span>

                {/* Counter up to ₹12,84,250.00 */}
                <TabularCounter
                  from={0}
                  to={1284250.0}
                  startFrame={4}
                  durationInFrames={60}
                  decimals={2}
                  fontSize={68}
                  color={theme.colors.textHeadings}
                />

                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    alignItems: 'center',
                    paddingTop: 12,
                    borderTop: `1px solid ${theme.colors.border}`,
                    width: '100%',
                    justifyContent: 'space-around',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>Total Invoices</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>2,480 Slips</div>
                  </div>
                  <div style={{ width: 1, height: 32, backgroundColor: theme.colors.border }} />
                  <div>
                    <div style={{ fontSize: 13, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>GST Outward Split</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>₹1,95,902.54</div>
                  </div>
                  <div style={{ width: 1, height: 32, backgroundColor: theme.colors.border }} />
                  <div>
                    <div style={{ fontSize: 13, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>Ledger Status</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: FONT_BODY, color: theme.colors.success }}>Reconciled</div>
                  </div>
                </div>
              </GlassCard>

              {/* "Where did it go?" Reveal Pill */}
              {frame >= 82 && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 20px)',
                    opacity: interpolate(questionSpring, [0, 1], [0, 1]),
                    transform: `scale(${interpolate(questionSpring, [0, 1], [0.85, 1])}) translateY(${interpolate(questionSpring, [0, 1], [10, 0])}px)`,
                  }}
                >
                  <Pill
                    label="Wait... Where did your actual cash go?"
                    accentColor={theme.colors.critical}
                    bgColor={theme.colors.criticalBg}
                    textColor={theme.colors.critical}
                    fontSize={16}
                    icon={<IconAlertCircle size={18} color={theme.colors.critical} />}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* PHASE 2: Archaic Legacy Bottleneck (Frames 115 - 228)     */}
        {/* ========================================================= */}
        {frame >= 115 && frame < 235 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 20,
            }}
          >
            <div
              style={{
                width: 1240,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 24,
                opacity: legacyOpacity * legacyExitOpacity,
                transform: `scale(${legacyExitScale}) translateY(${legacyY}px)`,
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <Pill
                  label="THE LEGACY SOFTWARE TRAP"
                  accentColor={theme.colors.critical}
                  fontSize={13}
                  style={{ marginBottom: 12 }}
                />
                <h2
                  style={{
                    fontFamily: FONT_HEADING,
                    fontSize: 42,
                    fontWeight: 800,
                    color: theme.colors.textHeadings,
                    letterSpacing: '-0.02em',
                    margin: 0,
                  }}
                >
                  Trapped in 1990s Menus. Locked to One PC.
                </h2>
              </div>

              {/* Split Cards: Tally archaic vs Marg locked vs Khata drain */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20, width: '100%' }}>
                {/* Tally Card */}
                <div
                  style={{
                    opacity: interpolate(cardTally, [0, 1], [0, 1]),
                    transform: `translateY(${interpolate(cardTally, [0, 1], [25, 0])}px)`,
                  }}
                >
                  <GlassCard
                    style={{
                      padding: '28px 24px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 16,
                      height: '100%',
                      backgroundColor: theme.colors.cardBgDark,
                      border: `1px solid ${theme.colors.border}`,
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: '#090d16',
                        borderRadius: 10,
                        padding: '16px 14px',
                        color: '#38bdf8',
                        fontFamily: FONT_MONO,
                        fontSize: 12.5,
                        lineHeight: 1.5,
                        boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.5)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                      }}
                    >
                      <div style={{ color: '#94a3b8' }}>GATEWAY OF TALLY</div>
                      <div style={{ color: '#fbbf24' }}>▸ F12: Configure Ledger</div>
                      <div style={{ color: '#ef4444' }}>⚠ Error: Memory Overflow</div>
                      <div style={{ color: '#64748b' }}>No Cloud Sync Available</div>
                    </div>
                    <div>
                      <h4 style={{ fontFamily: FONT_HEADING, fontSize: 18, fontWeight: 700, margin: '0 0 6px 0', color: theme.colors.textHeadings }}>
                        TallyPrime
                      </h4>
                      <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: theme.colors.textSecondary, margin: 0, lineHeight: 1.5 }}>
                        Hides vital cash flow in dozens of nested keyboard sub-menus. Zero remote access.
                      </p>
                    </div>
                  </GlassCard>
                </div>

                {/* Marg Card */}
                <div
                  style={{
                    opacity: interpolate(cardMarg, [0, 1], [0, 1]),
                    transform: `translateY(${interpolate(cardMarg, [0, 1], [25, 0])}px)`,
                  }}
                >
                  <GlassCard
                    style={{
                      padding: '28px 24px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 16,
                      height: '100%',
                      backgroundColor: theme.colors.cardBgDark,
                      border: `1px solid ${theme.colors.border}`,
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: 'rgba(244, 63, 94, 0.08)',
                        border: `1px dashed ${theme.colors.critical}`,
                        borderRadius: 10,
                        padding: '16px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8,
                        textAlign: 'center',
                      }}
                    >
                      <IconLock size={26} color={theme.colors.critical} />
                      <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 700, color: theme.colors.critical }}>
                        HARDWARE DONGLE LOCKED
                      </div>
                      <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: theme.colors.textMuted }}>
                        Tied to 1 Physical Machine
                      </div>
                    </div>
                    <div>
                      <h4 style={{ fontFamily: FONT_HEADING, fontSize: 18, fontWeight: 700, margin: '0 0 6px 0', color: theme.colors.textHeadings }}>
                        Marg ERP
                      </h4>
                      <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: theme.colors.textSecondary, margin: 0, lineHeight: 1.5 }}>
                        Traps your entire business on one desktop computer. Hard disk crash equals instant total data loss.
                      </p>
                    </div>
                  </GlassCard>
                </div>

                {/* Uncollected Khata Card */}
                <div
                  style={{
                    opacity: interpolate(cardKhataDrain, [0, 1], [0, 1]),
                    transform: `translateY(${interpolate(cardKhataDrain, [0, 1], [25, 0])}px)`,
                  }}
                >
                  <GlassCard
                    style={{
                      padding: '28px 24px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 16,
                      height: '100%',
                      backgroundColor: theme.colors.cardBgDark,
                      border: `1px solid ${theme.colors.border}`,
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: theme.colors.criticalBg,
                        border: '1px solid rgba(244, 63, 94, 0.25)',
                        borderRadius: 10,
                        padding: '16px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontFamily: FONT_BODY, fontSize: 12, fontWeight: 600, color: theme.colors.critical }}>
                          Uncollected Khata
                        </span>
                        <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: theme.colors.critical, fontWeight: 700 }}>
                          -₹3,47,250
                        </span>
                      </div>
                      <div style={{ height: 6, backgroundColor: 'rgba(244, 63, 94, 0.2)', borderRadius: 999, overflow: 'hidden' }}>
                        <div style={{ width: '68%', height: '100%', backgroundColor: theme.colors.critical }} />
                      </div>
                      <div style={{ fontSize: 11, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                        No payment reminders • Zero WhatsApp sync
                      </div>
                    </div>
                    <div>
                      <h4 style={{ fontFamily: FONT_HEADING, fontSize: 18, fontWeight: 700, margin: '0 0 6px 0', color: theme.colors.textHeadings }}>
                        Uncollected Profits
                      </h4>
                      <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: theme.colors.textSecondary, margin: 0, lineHeight: 1.5 }}>
                        Manual notebooks and lost bills silently drain your hard-earned margins every month.
                      </p>
                    </div>
                  </GlassCard>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* PHASE 3: Cloud Breakthrough & Brand Reveal (Frames 228+)   */}
        {/* ========================================================= */}
        {frame >= 225 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 30,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 24,
                opacity: brandOpacity,
                transform: `scale(${brandScale}) translateY(${brandY}px)`,
              }}
            >
              {/* Authenticated Brand Icon (Tri-Color Tiranga Gradient with bold 'B') */}
              <div
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 24,
                  background: 'linear-gradient(135deg, #f97316 0%, #2563eb 50%, #10b981 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 20px 45px -10px rgba(249, 115, 22, 0.45), 0 0 35px rgba(16, 185, 129, 0.3)',
                  border: '2px solid rgba(255, 255, 255, 0.25)',
                }}
              >
                <span
                  style={{
                    fontFamily: FONT_HEADING,
                    fontSize: 56,
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1,
                    display: 'block',
                    transform: 'translateY(-2px)',
                  }}
                >
                  B
                </span>
              </div>

              <div>
                <Pill
                  label="THE ENTERPRISE CLOUD REVOLUTION"
                  accentColor={theme.colors.saffron}
                  fontSize={13}
                  style={{ marginBottom: 14 }}
                />
                <h1
                  style={{
                    fontFamily: FONT_HEADING,
                    fontSize: 62,
                    fontWeight: 800,
                    color: theme.colors.textHeadings,
                    letterSpacing: '-0.03em',
                    margin: '0 0 12px 0',
                  }}
                >
                  BHARAT ENTERPRISE
                </h1>
                <p
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 22,
                    fontWeight: 500,
                    color: theme.colors.textSecondary,
                    maxWidth: 720,
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  Next-Generation Multi-Tenant GST Billing & Inventory Cloud
                </p>
              </div>

              {/* Staggered Tri-Color Feature Badges */}
              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  marginTop: 8,
                  opacity: interpolate(badgeStagger, [0, 1], [0, 1]),
                  transform: `translateY(${interpolate(badgeStagger, [0, 1], [15, 0])}px)`,
                }}
              >
                <Pill
                  label="100% Multi-Device Cloud"
                  accentColor={theme.colors.saffron}
                  fontSize={15}
                  icon={<IconCheck size={16} color={theme.colors.saffron} />}
                />
                <Pill
                  label="Real-Time Paisa Parity"
                  accentColor={theme.colors.ashokaBlue}
                  fontSize={15}
                  icon={<IconCheck size={16} color="#60a5fa" />}
                />
                <Pill
                  label="Zero-Trust Multi-Tenancy"
                  accentColor={theme.colors.indiaGreen}
                  fontSize={15}
                  icon={<IconCheck size={16} color={theme.colors.indiaGreen} />}
                />
              </div>
            </div>
          </div>
        )}

        <Grade tint={frame < 225 ? theme.colors.amber : theme.colors.saffron} intensity={0.03} />
        <Grain />
      </CameraRig>
    </AbsoluteFill>
  );
};
