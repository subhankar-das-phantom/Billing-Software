import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { refTheme } from '../../refTheme';

export const PromptBar = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Entrance spring for pill
  const pillEntrance = spring({
    frame,
    fps,
    config: refTheme.spring.hero,
  });

  // Typewriter text logic
  const fullText = "Patel Medical & Surgicals • Dolo 650mg, Pan 40mg • A4 Tax Sheet";
  const charProgress = Math.floor(
    interpolate(frame, [12, 58], [0, fullText.length], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  );
  const displayedText = fullText.slice(0, charProgress);

  // Submit button click ripple & depression at frame 65
  const isClicked = frame >= 65;
  const clickDepress = spring({
    frame: frame - 65,
    fps,
    config: refTheme.spring.snappy,
  });

  // Expansion of the generated invoice preview (frame 72+)
  const invoiceReveal = spring({
    frame: frame - 72,
    fps,
    config: refTheme.spring.hero,
  });

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(180deg, #dbeafe 0%, #bfdbfe 50%, #93c5fd 100%)',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingTop: 100,
      }}
    >
      {/* Background Soft Atmospheric Clouds */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '60%',
          background: 'radial-gradient(ellipse at 50% 20%, rgba(255, 255, 255, 0.7) 0%, rgba(255, 255, 255, 0) 80%)',
          pointerEvents: 'none',
        }}
      />

      {/* Heading: What will we bill? */}
      <div
        style={{
          color: '#0f172a',
          fontSize: 38,
          fontWeight: 800,
          letterSpacing: '-0.03em',
          marginBottom: 32,
          opacity: pillEntrance,
          transform: `translateY(${(1 - pillEntrance) * 20}px)`,
          textAlign: 'center',
        }}
      >
        What will we bill?
      </div>

      {/* Floating Frosted Glass Prompt Search Bar */}
      <div
        style={{
          width: 820,
          height: 72,
          borderRadius: 36,
          backgroundColor: 'rgba(255, 255, 255, 0.92)',
          border: '1.5px solid rgba(255, 255, 255, 0.95)',
          boxShadow: '0 24px 60px -12px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(255, 255, 255, 0.5)',
          backdropFilter: 'blur(16px)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 12px 0 20px',
          justifyContent: 'space-between',
          transform: `scale(${pillEntrance})`,
          opacity: pillEntrance,
          zIndex: 40,
        }}
      >
        {/* Left: Plus Action Trigger */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: '#f1f5f9',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748b',
              fontWeight: 700,
              fontSize: 20,
            }}
          >
            +
          </div>

          {/* Typewriter text stream */}
          <div style={{ color: '#0f172a', fontSize: 16, fontWeight: 500, letterSpacing: '-0.01em', display: 'flex', alignItems: 'center' }}>
            <span>{displayedText}</span>
            {frame < 68 && (
              <span
                style={{
                  display: 'inline-block',
                  width: 2,
                  height: 20,
                  backgroundColor: '#2563eb',
                  marginLeft: 3,
                  opacity: Math.sin(frame * 0.4) > 0 ? 1 : 0,
                }}
              />
            )}
          </div>
        </div>

        {/* Right Action Controls: Format Dropdown, Mic, Blue Submit (↑) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Format Selector Pill */}
          <div
            style={{
              padding: '6px 14px',
              borderRadius: 20,
              backgroundColor: '#f1f5f9',
              border: '1px solid #e2e8f0',
              fontSize: 12,
              fontWeight: 700,
              color: '#334155',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>A4 Tax Sheet</span>
            <span style={{ fontSize: 9 }}>⌵</span>
          </div>

          {/* Mic Icon */}
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748b',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          </div>

          {/* Blue Submit Arrow Button (↑) */}
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: '#2563eb',
              boxShadow: isClicked ? '0 0 20px rgba(37, 99, 235, 0.8)' : '0 8px 16px rgba(37, 99, 235, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              transform: isClicked ? `scale(${0.9 + clickDepress * 0.1})` : 'scale(1)',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="19" x2="12" y2="5" />
              <polyline points="5 12 12 5 19 12" />
            </svg>
          </div>
        </div>
      </div>

      {/* Generated Invoice Floating Dark Preview (Frame 70+) */}
      {frame >= 70 && (
        <div
          style={{
            marginTop: 28,
            width: 820,
            borderRadius: 20,
            backgroundColor: '#0f172a',
            border: '1.5px solid rgba(56, 189, 248, 0.35)',
            boxShadow: '0 32px 80px -16px rgba(15, 23, 42, 0.7), 0 0 40px rgba(56, 189, 248, 0.2)',
            padding: 24,
            boxSizing: 'border-box',
            transform: `translateY(${(1 - invoiceReveal) * 40}px) scale(${invoiceReveal})`,
            opacity: invoiceReveal,
            color: '#f8fafc',
          }}
        >
          {/* Header Row */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ padding: '4px 10px', borderRadius: 8, backgroundColor: '#10b98122', color: '#10b981', border: '1px solid #10b98144', fontSize: 11, fontWeight: 700 }}>
                INV-2026-001 • GENERATED
              </div>
              <span style={{ fontSize: 13, color: '#94a3b8', fontWeight: 600 }}>
                Patel Medical & Surgicals (24AADCP1254F1Z5)
              </span>
            </div>
            <div style={{ padding: '4px 12px', borderRadius: 9999, backgroundColor: '#2563eb22', color: '#38bdf8', fontSize: 11, fontWeight: 700, border: '1px solid #2563eb44' }}>
              PUBLIC TOKEN VERIFIED
            </div>
          </div>

          {/* Line Items Table */}
          <div style={{ marginTop: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 1fr', fontSize: 11, color: '#64748b', fontWeight: 700, paddingBottom: 8, letterSpacing: '0.05em' }}>
              <span>PRODUCT & BATCH</span>
              <span>QTY</span>
              <span>RATE</span>
              <span style={{ textAlign: 'right' }}>TAXABLE</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 1fr', fontSize: 13, color: '#f1f5f9', fontWeight: 600, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <span>Dolo 650mg Tablets <span style={{ color: '#94a3b8', fontSize: 11 }}>(Lot #DL26A04 • Exp 10/28)</span></span>
              <span>400</span>
              <span>₹45.00</span>
              <span style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>₹18,000.00</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 1fr', fontSize: 13, color: '#f1f5f9', fontWeight: 600, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <span>Pan 40 Gastro-Resistant <span style={{ color: '#94a3b8', fontSize: 11 }}>(Lot #PN27B08 • Exp 06/29)</span></span>
              <span>114</span>
              <span>₹128.00</span>
              <span style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>₹14,592.00</span>
            </div>
          </div>

          {/* Footer Totals */}
          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 20, fontSize: 12, color: '#94a3b8' }}>
              <span>CGST (9%): <b style={{ color: '#f8fafc' }}>₹2,933.28</b></span>
              <span>SGST (9%): <b style={{ color: '#f8fafc' }}>₹2,933.28</b></span>
              <span>Rounding: <b style={{ color: '#10b981' }}>₹0.00</b></span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={{ fontSize: 11, color: '#94a3b8', marginRight: 10, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Net Payable:</span>
              <span style={{ fontSize: 24, fontWeight: 800, color: '#ffffff', fontFamily: 'JetBrains Mono, monospace' }}>₹38,400.00</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
