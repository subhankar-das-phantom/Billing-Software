import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene6PricingClimax = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs (12-14 frame settling)
  const headerSpring = spring({ frame, fps, config: { damping: 14, stiffness: 220 } });
  const card1 = spring({ frame: frame - 6, fps, config: { damping: 14, stiffness: 220 } });
  const card2 = spring({ frame: frame - 16, fps, config: { damping: 12, stiffness: 240 } });
  const card3 = spring({ frame: frame - 26, fps, config: { damping: 14, stiffness: 220 } });
  const footerSpring = spring({ frame: frame - 36, fps, config: { damping: 14, stiffness: 220 } });

  // Voice sync interactions: At frame 163 ("Plans start from just 299 rupees per month"), explosive scale punch
  const punch299 = spring({ frame: frame - 163, fps, config: { damping: 10, stiffness: 260 } });
  const card2Scale = 1 + (punch299 > 0 && punch299 < 1.4 ? Math.sin(punch299 * Math.PI) * 0.14 : 0);
  const shockwaveScale = interpolate(frame - 163, [0, 24], [1, 2.4], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shockwaveOpacity = interpolate(frame - 163, [0, 24], [0.85, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // Animated rolling counter up to 299 starting at frame 150
  const priceVal = Math.min(299, Math.floor(interpolate(frame - 150, [0, 18], [149, 299], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })));

  // Floating sway
  const floatY = Math.sin(frame * 0.04) * 3;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#050711',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 80px',
      }}
    >
      {/* Background Ambient Radial Flare */}
      <div
        style={{
          position: 'absolute',
          top: '30%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 950,
          height: 650,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.2) 0%, rgba(37, 99, 235, 0.15) 40%, rgba(5, 7, 17, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Main Headline */}
      <div
        style={{
          textAlign: 'center',
          marginBottom: 32,
          transform: `translateY(${(1 - headerSpring) * -20}px)`,
          opacity: headerSpring,
        }}
      >
        <h1 style={{ fontSize: 46, fontWeight: 800, color: '#ffffff', margin: 0, letterSpacing: '-0.02em' }}>
          One Business. Transparent Plans.
        </h1>
        <p style={{ color: '#94a3b8', fontSize: 16, marginTop: 8 }}>
          Enterprise cloud billing designed for scale — without the heavy legacy upfront tax.
        </p>
      </div>

      {/* 3-Column Comparative Pricing Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1.2fr 1fr',
          gap: 28,
          width: '100%',
          maxWidth: 1140,
          marginBottom: 28,
          alignItems: 'center',
          transform: `translateY(${floatY}px)`,
        }}
      >
        {/* Card 1: TallyPrime Desktop Rental */}
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 22,
            padding: '28px 24px',
            textAlign: 'center',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
            transform: `scale(${card1})`,
            opacity: card1,
          }}
        >
          <div style={{ color: '#94a3b8', fontSize: 16, fontWeight: 700 }}>
            TallyPrime Desktop
          </div>
          <div style={{ color: '#ffffff', fontSize: 36, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', margin: '14px 0 6px' }}>
            ₹675
          </div>
          <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>
            /month + GST<br />(₹8,100/year rental)
          </div>
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.06)', color: '#94a3b8', fontSize: 11.5, lineHeight: 1.5 }}>
            Single-PC Desktop Locked<br />Manual Backups • Costly Upgrades
          </div>
        </div>

        {/* Card 2: Bharat Enterprise (Most Popular Highlighted) */}
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            border: '2px solid #10b981',
            borderRadius: 24,
            padding: '32px 28px',
            textAlign: 'center',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.9), 0 0 45px rgba(16, 185, 129, 0.45)',
            transform: `scale(${card2 * card2Scale})`,
            opacity: card2,
            position: 'relative',
          }}
        >
          {/* Shockwave ring on ₹299 punch */}
          {frame >= 163 && frame <= 195 && (
            <div
              style={{
                position: 'absolute',
                inset: -6,
                borderRadius: 28,
                border: '2.5px solid #10b981',
                transform: `scale(${shockwaveScale})`,
                opacity: shockwaveOpacity,
                pointerEvents: 'none',
              }}
            />
          )}

          {/* Most Popular Badge */}
          <div
            style={{
              position: 'absolute',
              top: -14,
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: '#10b981',
              color: '#070a12',
              padding: '4px 18px',
              borderRadius: 9999,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.06em',
              boxShadow: '0 4px 15px rgba(16, 185, 129, 0.5)',
            }}
          >
            MOST POPULAR • CLOUD ERP
          </div>

          <div style={{ color: '#ffffff', fontSize: 20, fontWeight: 800 }}>
            Bharat Enterprise
          </div>

          <div style={{ color: '#10b981', fontSize: 48, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', margin: '12px 0 4px' }}>
            ₹{frame >= 150 ? priceVal : 299}
          </div>

          {/* User's Exact Mandated Phrasing */}
          <div style={{ color: '#86efac', fontSize: 14, fontWeight: 800, letterSpacing: '-0.01em' }}>
            Plans start from just ₹299 per month.
          </div>

          <div style={{ marginTop: 6, color: '#38bdf8', fontSize: 11.5, fontWeight: 600 }}>
            ₹3,588/year • 55.7% Lower Upfront Commitment
          </div>

          {/* Feature Checklist Pills */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 16, fontSize: 10.5, color: '#cbd5e1', textAlign: 'left' }}>
            <div>✓ Unlimited Invoices</div>
            <div>✓ A4 / A5 / Thermal POS</div>
            <div>✓ Exact Paisa Khata</div>
            <div>✓ FIFO &amp; Expiry Radars</div>
            <div>✓ Multi-Branch Sync</div>
            <div>✓ Auto Cloud Backups</div>
          </div>

          {/* CTA Button */}
          <div
            style={{
              marginTop: 20,
              backgroundColor: '#10b981',
              color: '#070a12',
              padding: '12px 24px',
              borderRadius: 12,
              fontSize: 15,
              fontWeight: 800,
              boxShadow: '0 8px 20px rgba(16, 185, 129, 0.5)',
            }}
          >
            Get Started Free →
          </div>
        </div>

        {/* Card 3: Tally Lifetime */}
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 22,
            padding: '28px 24px',
            textAlign: 'center',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
            transform: `scale(${card3})`,
            opacity: card3,
          }}
        >
          <div style={{ color: '#94a3b8', fontSize: 16, fontWeight: 700 }}>
            Tally Lifetime
          </div>
          <div style={{ color: '#ffffff', fontSize: 36, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', margin: '14px 0 6px' }}>
            ₹22,500
          </div>
          <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>
            + 18% GST<br />One-Time High Capital Upfront
          </div>
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.06)', color: '#94a3b8', fontSize: 11.5, lineHeight: 1.5 }}>
            Heavy Upfront Commitment<br />Separate Annual TSS Renewal
          </div>
        </div>
      </div>

      {/* Footer Pill: ZERO DOMAIN / ZERO URL (High-Prestige Subtext) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
          border: '1.5px solid rgba(56, 189, 248, 0.35)',
          borderRadius: 9999,
          padding: '10px 28px',
          transform: `translateY(${(1 - footerSpring) * 20}px)`,
          opacity: footerSpring,
        }}
      >
        <span style={{ color: '#ffffff', fontSize: 13.5, fontWeight: 700 }}>
          Next-Generation Cloud ERP
        </span>
        <span style={{ color: 'rgba(255,255,255,0.3)' }}>•</span>
        <span style={{ color: '#10b981', fontSize: 13.5, fontWeight: 700 }}>
          Zero Lock-In
        </span>
        <span style={{ color: 'rgba(255,255,255,0.3)' }}>•</span>
        <span style={{ color: '#38bdf8', fontSize: 13.5, fontWeight: 700 }}>
          Cancel Anytime
        </span>
      </div>

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene6" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
