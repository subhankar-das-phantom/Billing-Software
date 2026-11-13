import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BgMesh } from '../components/BgMesh';
import { Grade } from '../components/Grade';
import { Grain } from '../components/Grain';
import { BrowserMockup } from '../components/BrowserMockup';
import { GlassCard } from '../components/GlassCard';
import { Pill } from '../components/Pill';
import { IconCheck, IconCross, IconArrowRight, IconShield, IconSparkles } from '../components/SvgIcons';
import { theme } from '../theme';
import { FONT_BODY, FONT_HEADING, FONT_MONO } from '../fonts';

export const Scene6UnfairAdvantageCTA = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // -------------------------------------------------------------
  // BEAT A: Commercial Positioning (Local Frames 0 - 135)
  // BEAT B: Clean 50/50 Split Stage & Final CTA (Local Frames 135 - 300)
  // -------------------------------------------------------------

  // Beat A Entrance (Local Frames 5 - 35)
  const beatAEntrance = spring({
    frame: frame - 5,
    fps,
    config: theme.spring.hero,
  });

  // Beat A Exit (Local Frames 125 - 135)
  const beatAExit = spring({
    frame: frame - 122,
    fps,
    config: theme.spring.snappy,
  });

  const beatAOpacity =
    interpolate(beatAEntrance, [0, 1], [0, 1]) *
    interpolate(beatAExit, [0, 1], [1, 0]);
  const beatAY =
    interpolate(beatAEntrance, [0, 1], [30, 0]) +
    interpolate(beatAExit, [0, 1], [0, -35]);

  // Staggered cards in Beat A
  const tallyCardSpring = spring({ frame: frame - 18, fps, config: theme.spring.snappy });
  const bharatCardSpring = spring({ frame: frame - 38, fps, config: theme.spring.snappy });

  // -------------------------------------------------------------
  // Beat B Entrance (Local Frames 135 - 170)
  // -------------------------------------------------------------
  const beatBEntrance = spring({
    frame: frame - 135,
    fps,
    config: theme.spring.hero,
  });

  const beatBOpacity = interpolate(beatBEntrance, [0, 1], [0, 1]);
  const beatBY = interpolate(beatBEntrance, [0, 1], [35, 0]);

  // CTA Button entrance
  const ctaEntrance = spring({
    frame: frame - 160,
    fps,
    config: theme.spring.bouncy,
  });
  const ctaScale = interpolate(ctaEntrance, [0, 1], [0.9, 1]);

  // Dashboard 3D angled perspective entrance on Right 50%
  const dashboardSpring = spring({
    frame: frame - 145,
    fps,
    config: theme.spring.smooth,
  });
  const dashboardOpacity = interpolate(dashboardSpring, [0, 1], [0, 1]);
  const dashboardScale = interpolate(dashboardSpring, [0, 1], [0.92, 1]);
  const dashboardBreathe = Math.sin((frame - 135) / 16) * 4;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <BgMesh primaryColor={theme.colors.saffron} centerColor={theme.colors.ashokaBlue} accentColor={theme.colors.indiaGreen} />

      {/* ========================================================= */}
      {/* BEAT A: Commercial Positioning (Frames 0 - 135)           */}
      {/* Zero background mockups, high-clarity comparison          */}
      {/* ========================================================= */}
      {frame < 138 && (
        <div
          style={{
            position: 'absolute',
            width: 1180,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            opacity: beatAOpacity,
            transform: `translateY(${beatAY}px)`,
            zIndex: 20,
          }}
        >
          <Pill
            label="COMMERCIAL POSITIONING"
            accentColor={theme.colors.saffron}
            fontSize={13}
            style={{ marginBottom: 14 }}
          />

          <h2
            style={{
              fontFamily: FONT_HEADING,
              fontSize: 38,
              fontWeight: 800,
              color: theme.colors.textHeadings,
              letterSpacing: '-0.02em',
              margin: '0 0 10px 0',
              maxWidth: 960,
              lineHeight: 1.3,
            }}
          >
            Powerful business management shouldn't feel like a big upfront commitment.
          </h2>

          <p
            style={{
              fontFamily: FONT_BODY,
              fontSize: 18,
              color: theme.colors.textSecondary,
              margin: '0 0 32px 0',
            }}
          >
            Compare legacy single-PC software against pure cloud agility.
          </p>

          {/* Side-by-Side Comparison Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32, width: '100%', textAlign: 'left' }}>
            {/* TallyPrime / Legacy Card */}
            <div
              style={{
                opacity: interpolate(tallyCardSpring, [0, 1], [0, 1]),
                transform: `translateY(${interpolate(tallyCardSpring, [0, 1], [25, 0])}px)`,
              }}
            >
              <GlassCard
                style={{
                  padding: '32px 30px',
                  backgroundColor: theme.colors.cardBgDark,
                  border: `1px solid ${theme.colors.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 18,
                  height: '100%',
                }}
              >
                <div>
                  <span style={{ fontSize: 13, fontFamily: FONT_MONO, color: theme.colors.textMuted, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Legacy Desktop License
                  </span>
                  <h3 style={{ fontFamily: FONT_HEADING, fontSize: 24, fontWeight: 700, margin: '4px 0 12px 0', color: theme.colors.textHeadings }}>
                    TallyPrime Silver
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span style={{ fontFamily: FONT_MONO, fontSize: 36, fontWeight: 800, color: theme.colors.textHeadings }}>
                      ₹675
                    </span>
                    <span style={{ fontSize: 14, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      / month (annual subscription)
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: theme.colors.critical, fontFamily: FONT_MONO, marginTop: 4, fontWeight: 600 }}>
                    or ₹22,500 single-PC upfront license + AMC
                  </div>
                </div>

                <div style={{ width: '100%', height: 1, backgroundColor: theme.colors.border }} />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textSecondary }}>
                    <IconCross size={18} color={theme.colors.critical} />
                    <span>Single PC locked with hardware dongle</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textSecondary }}>
                    <IconCross size={18} color={theme.colors.critical} />
                    <span>No real-time mobile app or remote sync</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textSecondary }}>
                    <IconCross size={18} color={theme.colors.critical} />
                    <span>Manual data backup & crash hazard</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textSecondary }}>
                    <IconCross size={18} color={theme.colors.critical} />
                    <span>Heavy upfront capital commitment</span>
                  </div>
                </div>
              </GlassCard>
            </div>

            {/* Bharat Enterprise Cloud Starter Card */}
            <div
              style={{
                opacity: interpolate(bharatCardSpring, [0, 1], [0, 1]),
                transform: `translateY(${interpolate(bharatCardSpring, [0, 1], [25, 0])}px)`,
              }}
            >
              <GlassCard
                glow="0 20px 50px -10px rgba(249, 115, 22, 0.35), 0 0 30px rgba(16, 185, 129, 0.2)"
                style={{
                  padding: '32px 30px',
                  backgroundColor: theme.colors.cardBgDark,
                  border: `2px solid ${theme.colors.saffron}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 18,
                  height: '100%',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: -14,
                    right: 24,
                    backgroundColor: theme.colors.saffron,
                    color: '#ffffff',
                    fontFamily: FONT_BODY,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '4px 14px',
                    borderRadius: 999,
                    boxShadow: '0 4px 14px rgba(249, 115, 22, 0.5)',
                  }}
                >
                  RECOMMENDED CLOUD
                </div>

                <div>
                  <span style={{ fontSize: 13, fontFamily: FONT_MONO, color: theme.colors.saffron, textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>
                    Pure Multi-Tenant SaaS
                  </span>
                  <h3 style={{ fontFamily: FONT_HEADING, fontSize: 24, fontWeight: 700, margin: '4px 0 12px 0', color: theme.colors.textHeadings }}>
                    Bharat Enterprise Cloud Starter
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span style={{ fontFamily: FONT_MONO, fontSize: 36, fontWeight: 800, color: theme.colors.indiaGreen }}>
                      ₹299
                    </span>
                    <span style={{ fontSize: 14, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      / month (all-inclusive)
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: theme.colors.indiaGreen, fontFamily: FONT_MONO, marginTop: 4, fontWeight: 700 }}>
                    90% Lower Cost • Cancel Anytime
                  </div>
                </div>

                <div style={{ width: '100%', height: 1, backgroundColor: theme.colors.border }} />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textPrimary, fontWeight: 500 }}>
                    <IconCheck size={18} color={theme.colors.indiaGreen} />
                    <span>Multi-device cloud (Mac, PC, Phone, Tablet)</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textPrimary, fontWeight: 500 }}>
                    <IconCheck size={18} color={theme.colors.indiaGreen} />
                    <span>Unlimited staff logins with role-based ACL</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.indiaGreen, fontWeight: 500 }}>
                    <IconCheck size={18} color={theme.colors.indiaGreen} />
                    <span>Public Invoice Link Sharing & Instant WhatsApp Billing</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontFamily: FONT_BODY, color: theme.colors.textPrimary, fontWeight: 500 }}>
                    <IconCheck size={18} color={theme.colors.indiaGreen} />
                    <span>Zero installation, zero server maintenance</span>
                  </div>
                </div>
              </GlassCard>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* BEAT B: Clean 50/50 Split Stage & Final CTA (Frames 135+)  */}
      {/* Zero visual collision, generous breathing room            */}
      {/* ========================================================= */}
      {frame >= 135 && (
        <div
          style={{
            position: 'absolute',
            width: '92%',
            height: '86%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            opacity: beatBOpacity,
            transform: `translateY(${beatBY}px)`,
            zIndex: 30,
          }}
        >
          {/* Left 48%: Bold Editorial Headlines & Clear CTA */}
          <div
            style={{
              width: '48%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            <div style={{ marginBottom: 16 }}>
              <Pill
                label="BHARAT ENTERPRISE CLOUD"
                accentColor={theme.colors.saffron}
                fontSize={13}
              />
            </div>

            <h1
              style={{
                fontFamily: FONT_HEADING,
                fontSize: 52,
                fontWeight: 800,
                color: theme.colors.textHeadings,
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
                margin: '0 0 16px 0',
              }}
            >
              Run Every Store.
              <br />
              <span style={{ color: theme.colors.saffron }}>Control Every Tenant.</span>
            </h1>

            <p
              style={{
                fontFamily: FONT_BODY,
                fontSize: 19,
                color: theme.colors.textSecondary,
                lineHeight: 1.55,
                margin: 0,
                maxWidth: 540,
              }}
            >
              The unified GST billing, running khata, and multi-tenant inventory cloud engineered for high-growth enterprises.
            </p>

            {/* Hero CTA Button with Guaranteed 32px Vertical Clearance */}
            <div
              style={{
                marginTop: 32,
                marginBottom: 32,
                transform: `scale(${ctaScale})`,
                transformOrigin: 'left center',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 12,
                  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                  color: '#ffffff',
                  fontFamily: FONT_HEADING,
                  fontSize: 18,
                  fontWeight: 700,
                  padding: '16px 36px',
                  borderRadius: 12,
                  boxShadow: '0 12px 32px -4px rgba(249, 115, 22, 0.55), 0 0 25px rgba(249, 115, 22, 0.35)',
                  cursor: 'pointer',
                  letterSpacing: '0.01em',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                }}
              >
                <span>Start Free 14-Day Cloud Trial</span>
                <IconArrowRight size={20} color="#ffffff" />
              </div>
            </div>

            {/* Trust Markers Below CTA */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                fontSize: 13,
                fontFamily: FONT_BODY,
                color: theme.colors.textMuted,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconShield size={16} color={theme.colors.indiaGreen} />
                <span>No Credit Card Required</span>
              </div>
              <span>•</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconCheck size={16} color={theme.colors.indiaGreen} />
                <span>Instant 60s Setup</span>
              </div>
              <span>•</span>
              <span>ISO 27001 & GST Compliant</span>
            </div>
          </div>

          {/* Right 50%: Heroic 3D Angled Perspective of Light-Mode Dashboard */}
          <div
            style={{
              width: '50%',
              height: '92%',
              opacity: dashboardOpacity,
              transform: `scale(${dashboardScale}) translateY(${dashboardBreathe}px)`,
              perspective: 1200,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                transform: 'rotateY(-8deg) rotateX(2deg)',
                transformOrigin: 'center center',
              }}
            >
              <BrowserMockup
                src="dashboard-v2.png"
                title="app.bharatenterprise.com/dashboard"
                scale={1.0}
                height="100%"
                glow={theme.colors.shadowMockup}
              />
            </div>
          </div>
        </div>
      )}

      <Grade tint={theme.colors.saffron} intensity={0.03} />
      <Grain />
    </AbsoluteFill>
  );
};
