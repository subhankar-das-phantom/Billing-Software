import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BgMesh } from '../components/BgMesh';
import { Grade } from '../components/Grade';
import { Grain } from '../components/Grain';
import { BrowserMockup } from '../components/BrowserMockup';
import { GlassCard } from '../components/GlassCard';
import { Pill } from '../components/Pill';
import { TabularCounter } from '../components/TabularCounter';
import { IconPrinter, IconCheck, IconWhatsApp, IconFileText, IconZap } from '../components/SvgIcons';
import { theme } from '../theme';
import { FONT_BODY, FONT_HEADING, FONT_MONO } from '../fonts';

export const Scene2InvoicingPrinting = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // -------------------------------------------------------------
  // Phase A: 3-Step Fast Invoicing (/invoices/create): Frames 0 - 170
  // Phase B: Print Preview & WhatsApp Sharing (/invoices/inv_001): Frames 160 - 365
  // -------------------------------------------------------------

  // Entrance spring for Scene 2
  const stageEntrance = spring({
    frame,
    fps,
    config: theme.spring.hero,
  });
  const stageOpacity = interpolate(stageEntrance, [0, 1], [0, 1]);
  const stageY = interpolate(stageEntrance, [0, 1], [30, 0]);

  // Phase A Browser pan/zoom (Kept stable at 1.0 to eliminate vertical cutoff)
  const invoiceScale = 1.0;
  const invoicePanY = 0;

  // Staggered HUD cards in Phase A
  const card1 = spring({ frame: frame - 20, fps, config: theme.spring.snappy });
  const card2 = spring({ frame: frame - 55, fps, config: theme.spring.snappy });
  const card3 = spring({ frame: frame - 90, fps, config: theme.spring.snappy });

  // Phase transition (Frames 155 - 180)
  const phaseSwitch = spring({
    frame: frame - 155,
    fps,
    config: theme.spring.smooth,
  });
  const phaseAOpacity = interpolate(phaseSwitch, [0, 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const phaseBOpacity = interpolate(phaseSwitch, [0, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const phaseBTranslateY = interpolate(phaseSwitch, [0, 1], [25, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Phase B: Thermal / A4 Print selection switch
  const formatTabSpring = spring({ frame: frame - 190, fps, config: theme.spring.snappy });
  const whatsappCardSpring = spring({ frame: frame - 225, fps, config: theme.spring.snappy });
  const printerCardSpring = spring({ frame: frame - 255, fps, config: theme.spring.snappy });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <BgMesh primaryColor={theme.colors.saffron} centerColor={theme.colors.ashokaBlue} accentColor={theme.colors.indiaGreen} />

      {/* ========================================================= */}
      {/* PHASE A: 3-Step Instant Billing (Frames 0 - 170)           */}
      {/* ========================================================= */}
      {frame < 175 && (
        <div
          style={{
            position: 'absolute',
            width: '94%',
            height: '86%',
            display: 'flex',
            gap: 28,
            alignItems: 'stretch',
            opacity: stageOpacity * phaseAOpacity,
            transform: `translateY(${stageY}px)`,
            zIndex: 10,
          }}
        >
          {/* Left 60%: Invoice Creator in Crisp Light macOS Chrome */}
          <div
            style={{
              flex: '0 0 60%',
              height: '100%',
            }}
          >
            <BrowserMockup
              src="invoice-fresh.png"
              title="app.bharatenterprise.com/invoices/create (3-Step Invoicing)"
              scale={invoiceScale}
              translateY={invoicePanY}
              height="100%"
            />
          </div>

          {/* Right 38%: High-Precision Telemetry HUD Cards */}
          <div
            style={{
              flex: '0 0 38%',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              justifyContent: 'center',
            }}
          >
            {/* HUD Card 1: 3-Step Workflow */}
            <div
              style={{
                opacity: interpolate(card1, [0, 1], [0, 1]),
                transform: `translateX(${interpolate(card1, [0, 1], [25, 0])}px)`,
              }}
            >
              <GlassCard
                style={{
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 700, color: theme.colors.textHeadings }}>
                    3-Step Lightning Flow
                  </span>
                  <Pill label="15s Target" accentColor={theme.colors.saffron} fontSize={12} style={{ padding: '3px 10px' }} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontFamily: FONT_BODY, color: theme.colors.textPrimary }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: 'rgba(249, 115, 22, 0.2)', color: theme.colors.saffron, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>1</div>
                    <span>Instant Customer Lookup (Debounced & Auto-fill)</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontFamily: FONT_BODY, color: theme.colors.textPrimary }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: 'rgba(37, 99, 235, 0.2)', color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>2</div>
                    <span>Barcode / SKU Scan with Automatic FIFO Batch</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontFamily: FONT_BODY, color: theme.colors.textPrimary }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: 'rgba(16, 185, 129, 0.2)', color: theme.colors.indiaGreen, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>3</div>
                    <span>1-Click Generate, Print & WhatsApp</span>
                  </div>
                </div>
              </GlassCard>
            </div>

            {/* HUD Card 2: 12-Column Automatic GST Splits */}
            <div
              style={{
                opacity: interpolate(card2, [0, 1], [0, 1]),
                transform: `translateX(${interpolate(card2, [0, 1], [25, 0])}px)`,
              }}
            >
              <GlassCard
                style={{
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 700, color: theme.colors.textHeadings }}>
                    Real-Time GST Calculation
                  </span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: '#60a5fa', fontWeight: 600 }}>HSN 8528</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={{ backgroundColor: 'rgba(255, 255, 255, 0.05)', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                    <div style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>CGST (9%)</div>
                    <div style={{ fontSize: 16, fontWeight: 700, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>₹3,825.00</div>
                  </div>
                  <div style={{ backgroundColor: 'rgba(255, 255, 255, 0.05)', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                    <div style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>SGST (9%)</div>
                    <div style={{ fontSize: 16, fontWeight: 700, fontFamily: FONT_MONO, color: theme.colors.textPrimary }}>₹3,825.00</div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: `1px solid ${theme.colors.border}` }}>
                  <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: theme.colors.textMuted }}>Net Payable:</span>
                  <TabularCounter
                    from={42500}
                    to={50150}
                    startFrame={40}
                    durationInFrames={35}
                    fontSize={22}
                    color={theme.colors.textHeadings}
                  />
                </div>
              </GlassCard>
            </div>

            {/* HUD Card 3: Trust Badge */}
            <div
              style={{
                opacity: interpolate(card3, [0, 1], [0, 1]),
                transform: `translateX(${interpolate(card3, [0, 1], [25, 0])}px)`,
              }}
            >
              <Pill
                label="Zero Rounding Drift • Paise Compliant"
                accentColor={theme.colors.success}
                fontSize={14}
                icon={<IconCheck size={16} color={theme.colors.success} />}
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* PHASE B: Universal Printing & WhatsApp Share (Frames 160+) */}
      {/* ========================================================= */}
      {frame >= 155 && (
        <div
          style={{
            position: 'absolute',
            width: '94%',
            height: '86%',
            display: 'flex',
            gap: 28,
            alignItems: 'stretch',
            opacity: phaseBOpacity,
            transform: `translateY(${phaseBTranslateY}px)`,
            zIndex: 20,
          }}
        >
          {/* Left 58%: Public / Printable Invoice Mockup */}
          <div
            style={{
              flex: '0 0 58%',
              height: '100%',
              position: 'relative',
            }}
          >
            <BrowserMockup
              src="invoice.png"
              title="app.bharatenterprise.com/invoices/inv_001 (Universal Print Engine)"
              scale={1.0}
              height="100%"
            />

            {/* Format Selector Pills Floating at Top Right of Mockup */}
            <div
              style={{
                position: 'absolute',
                top: 54,
                right: 20,
                display: 'flex',
                gap: 8,
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                padding: '6px 8px',
                borderRadius: 10,
                boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                opacity: interpolate(formatTabSpring, [0, 1], [0, 1]),
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 6, backgroundColor: theme.colors.saffron, color: '#ffffff', fontFamily: FONT_BODY, boxShadow: '0 0 10px rgba(249, 115, 22, 0.4)' }}>
                A4 Tax Sheet
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 6, color: '#cbd5e1', fontFamily: FONT_BODY }}>
                A5 Compact
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 6, color: '#cbd5e1', fontFamily: FONT_BODY }}>
                3" Thermal Slip
              </span>
            </div>
          </div>

          {/* Right 40%: Multi-Channel Delivery HUD Cards */}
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
            {/* WhatsApp Billing Card */}
            <div
              style={{
                opacity: interpolate(whatsappCardSpring, [0, 1], [0, 1]),
                transform: `translateX(${interpolate(whatsappCardSpring, [0, 1], [25, 0])}px)`,
              }}
            >
              <GlassCard
                style={{
                  padding: '24px 26px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      backgroundColor: 'rgba(16, 185, 129, 0.18)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconWhatsApp size={22} color={theme.colors.indiaGreen} />
                  </div>
                  <div>
                    <h4 style={{ fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                      Instant WhatsApp Billing
                    </h4>
                    <span style={{ fontSize: 12.5, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      Cloud API Delivery in 1 Click
                    </span>
                  </div>
                </div>

                {/* Message snippet preview */}
                <div
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    padding: '12px 14px',
                    fontFamily: FONT_BODY,
                    fontSize: 13,
                    color: theme.colors.textPrimary,
                    lineHeight: 1.5,
                  }}
                >
                  <span style={{ fontWeight: 600, color: theme.colors.indiaGreen }}>✓ Sent to +91 98201 54321</span>
                  <div style={{ color: theme.colors.textSecondary, marginTop: 4 }}>
                    "Dear Patel Medical & Surgicals, invoice #INV-2026-001 for ₹38,400.00 is ready. Tap to view PDF & pay via UPI."
                  </div>
                </div>
              </GlassCard>
            </div>

            {/* Print Engine Card */}
            <div
              style={{
                opacity: interpolate(printerCardSpring, [0, 1], [0, 1]),
                transform: `translateX(${interpolate(printerCardSpring, [0, 1], [25, 0])}px)`,
              }}
            >
              <GlassCard
                style={{
                  padding: '24px 26px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      backgroundColor: 'rgba(37, 99, 235, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconPrinter size={22} color="#60a5fa" />
                  </div>
                  <div>
                    <h4 style={{ fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 700, margin: 0, color: theme.colors.textHeadings }}>
                      Universal Hardware Support
                    </h4>
                    <span style={{ fontSize: 12.5, color: theme.colors.textMuted, fontFamily: FONT_BODY }}>
                      A4, A5, and Thermal POS Slips
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '4px 10px', borderRadius: 6, fontFamily: FONT_MONO, color: theme.colors.textSecondary }}>
                    80mm Thermal
                  </span>
                  <span style={{ fontSize: 12, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '4px 10px', borderRadius: 6, fontFamily: FONT_MONO, color: theme.colors.textSecondary }}>
                    58mm POS
                  </span>
                  <span style={{ fontSize: 12, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '4px 10px', borderRadius: 6, fontFamily: FONT_MONO, color: theme.colors.textSecondary }}>
                    A4 Laser / Inkjet
                  </span>
                  <span style={{ fontSize: 12, backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '4px 10px', borderRadius: 6, fontFamily: FONT_MONO, color: theme.colors.textSecondary }}>
                    A5 Landscape
                  </span>
                </div>
              </GlassCard>
            </div>

            {/* Bottom Guarantee */}
            <Pill
              label="Zero Driver Installation Required • Direct Browser Print"
              accentColor={theme.colors.saffron}
              fontSize={13.5}
            />
          </div>
        </div>
      )}

      <Grade tint={theme.colors.saffron} intensity={0.03} />
      <Grain />
    </AbsoluteFill>
  );
};
