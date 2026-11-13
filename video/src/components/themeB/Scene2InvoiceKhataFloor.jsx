import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene2InvoiceKhataFloor = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs (12-14 frame settling)
  const entrance = spring({ frame, fps, config: { damping: 14, stiffness: 220 } });
  const formatSelectorSpring = spring({ frame: frame - 10, fps, config: { damping: 14, stiffness: 240 } });
  const thermalSpring = spring({ frame: frame - 20, fps, config: { damping: 14, stiffness: 220 } });

  // Voice sync interactions:
  // At frame 135 ("or two-in-one half-sheet cuts with smart row overflow alerts"), dialog pops in
  const alertSpring = spring({ frame: frame - 135, fps, config: { damping: 13, stiffness: 250 } });
  const alertScale = 1 + (alertSpring > 0 && alertSpring < 1.4 ? Math.sin(alertSpring * Math.PI) * 0.08 : 0);

  // Format toggle switch click at frame 70 ("Choose full-sheet A4, thermal rolls...")
  const activeFormat = frame < 70 ? 'A4' : 'A5';

  // Floating gentle perspective tilt
  const tiltY = Math.sin(frame * 0.04) * 2.5;
  const floatY = Math.cos(frame * 0.05) * 4;

  // Sample canonical 12-column items (Patel Medical & Surgicals)
  const invoiceItems = [
    { qty: '10', fr: '0', name: 'Dolo 650mg Tab', hsn: '3004', batch: 'DL-891', exp: '11/27', mrp: '34.50', rate: '28.00', net: '28.00', disc: '0%', gst: '12%', amt: '313.60' },
    { qty: '20', fr: '2', name: 'Augmentin 625 Duo', hsn: '3004', batch: 'AG-102', exp: '08/26', mrp: '210.00', rate: '175.00', net: '175.00', disc: '5%', gst: '12%', amt: '3,727.50' },
    { qty: '15', fr: '0', name: 'Pantocid 40mg Tab', hsn: '3004', batch: 'PN-404', exp: '04/28', mrp: '162.00', rate: '135.00', net: '135.00', disc: '0%', gst: '12%', amt: '2,268.00' },
    { qty: '30', fr: '5', name: 'Azithral 500mg', hsn: '3004', batch: 'AZ-773', exp: '01/27', mrp: '130.00', rate: '105.00', net: '105.00', disc: '3%', gst: '12%', amt: '3,414.60' },
  ];

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#050811',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Background Volumetric Blue Lens Flare */}
      <div
        style={{
          position: 'absolute',
          top: -120,
          left: 120,
          width: 700,
          height: 500,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(56, 189, 248, 0.28) 0%, rgba(37, 99, 235, 0.15) 40%, rgba(5, 8, 17, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Floating Micro-Particles */}
      {[...Array(18)].map((_, i) => {
        const px = ((i * 137) % width);
        const py = (((frame * 0.8 + i * 50) % height));
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: px,
              top: py,
              width: (i % 3) + 2,
              height: (i % 3) + 2,
              borderRadius: '50%',
              backgroundColor: '#38bdf8',
              opacity: 0.35 + (Math.sin(frame * 0.1 + i) * 0.25),
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* TOP CONTROLS: 3-Way Print Format Selector */}
      <div
        style={{
          position: 'absolute',
          top: 36,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          backgroundColor: 'rgba(15, 23, 42, 0.88)',
          border: '1.2px solid rgba(56, 189, 248, 0.4)',
          borderRadius: 9999,
          padding: '6px 14px',
          boxShadow: '0 12px 30px rgba(0, 0, 0, 0.8)',
          transform: `scale(${formatSelectorSpring}) translateY(${(1 - formatSelectorSpring) * -20}px)`,
          opacity: formatSelectorSpring,
        }}
      >
        <span style={{ color: '#94a3b8', fontSize: 12, fontWeight: 700, marginRight: 6 }}>
          🖨️ Print Layout Engine:
        </span>

        {/* Option 1: 1x Full Page (A4) */}
        <div
          style={{
            padding: '6px 14px',
            borderRadius: 9999,
            fontSize: 12,
            fontWeight: 700,
            backgroundColor: activeFormat === 'A4' ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
            color: activeFormat === 'A4' ? '#38bdf8' : '#94a3b8',
            border: activeFormat === 'A4' ? '1px solid #38bdf8' : '1px solid transparent',
            transition: 'all 0.15s ease',
          }}
        >
          1x Full Page (A4)
        </div>

        {/* Option 2: 2x Half Sheet (A5 Cut) - Active */}
        <div
          style={{
            padding: '6px 14px',
            borderRadius: 9999,
            fontSize: 12,
            fontWeight: 800,
            backgroundColor: activeFormat === 'A5' ? 'rgba(16, 185, 129, 0.25)' : 'transparent',
            color: activeFormat === 'A5' ? '#10b981' : '#94a3b8',
            border: activeFormat === 'A5' ? '1px solid #10b981' : '1px solid transparent',
            boxShadow: activeFormat === 'A5' ? '0 0 14px rgba(16, 185, 129, 0.4)' : 'none',
          }}
        >
          2x Half Sheet (A5 Cut) ●
        </div>

        {/* Option 3: Thermal 80mm POS */}
        <div
          style={{
            padding: '6px 14px',
            borderRadius: 9999,
            fontSize: 12,
            fontWeight: 700,
            backgroundColor: 'transparent',
            color: '#94a3b8',
            border: '1px solid transparent',
          }}
        >
          Thermal 80mm POS
        </div>
      </div>

      {/* Main 3D Stage Container */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 40,
          perspective: 1200,
          transform: `scale(${entrance}) translateY(${floatY}px)`,
          opacity: entrance,
          zIndex: 20,
          marginTop: 40,
        }}
      >
        {/* LEFT 3D GLASS CARD: A5 2-in-1 TAX INVOICE WITH 50% MIDPOINT CUT LINE */}
        <div
          style={{
            width: 760,
            height: 520,
            borderRadius: 24,
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            boxShadow: '0 30px 80px -15px rgba(0, 0, 0, 0.95), 0 0 35px rgba(56, 189, 248, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.3)',
            backdropFilter: 'blur(20px)',
            padding: 24,
            boxSizing: 'border-box',
            transform: `rotateY(${10 + tiltY}deg) rotateX(3deg)`,
            transformStyle: 'preserve-3d',
            WebkitBoxReflect: 'below 12px linear-gradient(to bottom, transparent 40%, rgba(0, 0, 0, 0.45) 100%)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
          }}
        >
          {/* Top Window Dots & Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <div style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#f43f5e' }} />
              <div style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#f59e0b' }} />
              <div style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#10b981' }} />
            </div>

            <div style={{ color: '#ffffff', fontSize: 16, fontWeight: 800, letterSpacing: '0.04em' }}>
              TAX INVOICE — 2x A5 TWO-IN-ONE SHEET
            </div>

            <div style={{ color: '#10b981', fontSize: 11, fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.15)', padding: '3px 10px', borderRadius: 9999 }}>
              GST Compliant
            </div>
          </div>

          {/* TOP HALF: ORIGINAL FOR RECIPIENT */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '6px 0' }}>
            {/* Meta Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#94a3b8', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 6 }}>
              <div>
                <b style={{ color: '#ffffff' }}>Patel Medical &amp; Surgicals</b> • GSTIN: 24AADCP1254F1Z5 • Ahmedabad
              </div>
              <div>
                Inv #: <b style={{ color: '#ffffff' }}>INV-2026-0042</b> | Date: <b style={{ color: '#ffffff' }}>13-Nov-2026</b>
              </div>
            </div>

            {/* Canonical 12-Column Table */}
            <div style={{ fontSize: 9.5 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '26px 20px 140px 42px 52px 44px 44px 44px 44px 38px 38px 1fr',
                  color: '#64748b',
                  fontWeight: 800,
                  padding: '4px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.1)',
                  textAlign: 'right',
                }}
              >
                <span style={{ textAlign: 'center' }}>Qty</span>
                <span style={{ textAlign: 'center' }}>Fr</span>
                <span style={{ textAlign: 'left' }}>Product Name</span>
                <span style={{ textAlign: 'center' }}>HSN</span>
                <span style={{ textAlign: 'center' }}>Batch</span>
                <span style={{ textAlign: 'center' }}>Expiry</span>
                <span>MRP</span>
                <span>Rate</span>
                <span>Net</span>
                <span>Disc%</span>
                <span>GST%</span>
                <span>Amount (₹)</span>
              </div>

              {invoiceItems.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '26px 20px 140px 42px 52px 44px 44px 44px 44px 38px 38px 1fr',
                    color: '#e2e8f0',
                    fontWeight: 600,
                    padding: '3px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    textAlign: 'right',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  <span style={{ textAlign: 'center', color: '#38bdf8' }}>{item.qty}</span>
                  <span style={{ textAlign: 'center', color: '#94a3b8' }}>{item.fr}</span>
                  <span style={{ textAlign: 'left', fontFamily: 'Inter, sans-serif', color: '#ffffff', fontWeight: 600 }}>{item.name}</span>
                  <span style={{ textAlign: 'center', color: '#94a3b8' }}>{item.hsn}</span>
                  <span style={{ textAlign: 'center', color: '#f59e0b' }}>{item.batch}</span>
                  <span style={{ textAlign: 'center', color: '#10b981' }}>{item.exp}</span>
                  <span>{item.mrp}</span>
                  <span>{item.rate}</span>
                  <span>{item.net}</span>
                  <span style={{ color: '#94a3b8' }}>{item.disc}</span>
                  <span style={{ color: '#38bdf8' }}>{item.gst}</span>
                  <span style={{ color: '#ffffff', fontWeight: 700 }}>{item.amt}</span>
                </div>
              ))}
            </div>

            {/* Total Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#94a3b8', paddingTop: 4 }}>
              <div>Total Taxable: <b style={{ color: '#f8fafc' }}>₹8,682.00</b> | CGST: <b style={{ color: '#38bdf8' }}>₹520.92</b> | SGST: <b style={{ color: '#38bdf8' }}>₹520.92</b></div>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#ffffff' }}>
                Invoice Total: <span style={{ color: '#10b981', fontFamily: 'JetBrains Mono, monospace' }}>₹9,723.84</span>
              </div>
            </div>
          </div>

          {/* EXACT 50% MIDPOINT CUT LINE DIVIDER (✂ Cut Here with 1.0mm cushion) */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              margin: '8px 0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div style={{ flex: 1, borderTop: '1.5px dashed rgba(245, 158, 11, 0.7)' }} />
            <div
              style={{
                backgroundColor: 'rgba(245, 158, 11, 0.2)',
                border: '1px solid rgba(245, 158, 11, 0.6)',
                borderRadius: 9999,
                padding: '2px 14px',
                color: '#fbbf24',
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.08em',
                margin: '0 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>✂</span>
              <span>CUT HERE — 50% MIDPOINT DIVIDER (DUPLICATE COPY)</span>
            </div>
            <div style={{ flex: 1, borderTop: '1.5px dashed rgba(245, 158, 11, 0.7)' }} />
          </div>

          {/* BOTTOM HALF: DUPLICATE COPY FOR TRANSPORTER */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: 0.85, padding: '6px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#94a3b8' }}>
              <div><b style={{ color: '#cbd5e1' }}>DUPLICATE COPY FOR TRANSPORTER</b> • Patel Medical &amp; Surgicals</div>
              <div>Inv #: <b style={{ color: '#ffffff' }}>INV-2026-0042</b> | Due Balance: <b style={{ color: '#f59e0b' }}>₹9,723.84</b></div>
            </div>

            <div style={{ fontSize: 9.5, color: '#94a3b8' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.06)', padding: '2px 0' }}>
                <span>4 Items Consolidated (Dolo, Augmentin, Pantocid, Azithral)</span>
                <span style={{ color: '#10b981', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700 }}>Payable: ₹9,723.84</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 9.5, color: '#64748b' }}>
              <span>Generated via Bharat Enterprise Cloud Billing System</span>
              <span style={{ color: '#38bdf8', fontWeight: 600 }}>Standard A5 148mm Partition Verified</span>
            </div>
          </div>
        </div>

        {/* RIGHT CARD: THERMAL 80MM POS RECEIPT PREVIEW */}
        <div
          style={{
            width: 320,
            height: 480,
            borderRadius: 20,
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '1.5px solid rgba(16, 185, 129, 0.45)',
            boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.9), 0 0 30px rgba(16, 185, 129, 0.2)',
            backdropFilter: 'blur(16px)',
            padding: 20,
            boxSizing: 'border-box',
            transform: `scale(${thermalSpring}) rotateY(${-12 + tiltY}deg) rotateX(3deg)`,
            opacity: thermalSpring,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ color: '#ffffff', fontSize: 13, fontWeight: 800 }}>
                🧾 Thermal 80mm POS Roll
              </span>
              <span style={{ color: '#10b981', fontSize: 10, fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.2)', padding: '2px 8px', borderRadius: 9999 }}>
                Direct ESC/POS
              </span>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 10, padding: 12, color: '#0f172a', fontFamily: 'monospace', fontSize: 10, lineHeight: 1.4 }}>
              <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: 11 }}>PATEL MEDICAL</div>
              <div style={{ textAlign: 'center', fontSize: 9, color: '#475569' }}>C.G. Road, Ahmedabad</div>
              <div style={{ borderBottom: '1px dashed #94a3b8', margin: '6px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Bill: #0042</span>
                <span>13-Nov-2026</span>
              </div>
              <div style={{ borderBottom: '1px dashed #94a3b8', margin: '6px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                <span>Item</span>
                <span>Qty x Rate</span>
                <span>Amt</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
                <span>Dolo 650</span>
                <span>10 x 28.00</span>
                <span>313.60</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
                <span>Augmentin</span>
                <span>20 x 175.00</span>
                <span>3727.50</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
                <span>Pantocid 40</span>
                <span>15 x 135.00</span>
                <span>2268.00</span>
              </div>
              <div style={{ borderBottom: '1px dashed #94a3b8', margin: '6px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: 11 }}>
                <span>NET TOTAL:</span>
                <span>₹9,723.84</span>
              </div>
              <div style={{ textAlign: 'center', fontSize: 8.5, color: '#64748b', marginTop: 8 }}>
                Thank You • Visit Again!
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: 10, padding: '8px 12px', fontSize: 11, color: '#94a3b8' }}>
            <span style={{ color: '#38bdf8', fontWeight: 700 }}>58mm &amp; 80mm</span> auto-formatted. Zero page margins wasted.
          </div>
        </div>
      </div>

      {/* POP-IN MODAL: SMART A5 CAPACITY WARNING DIALOG (A5CapacityWarningDialog.jsx) */}
      {frame >= 130 && (
        <div
          style={{
            position: 'absolute',
            top: '52%',
            left: '42%',
            transform: `translate(-50%, -50%) scale(${alertSpring * alertScale})`,
            opacity: alertSpring,
            zIndex: 60,
            width: 520,
            backgroundColor: 'rgba(15, 23, 42, 0.98)',
            border: '2px solid #f59e0b',
            borderRadius: 22,
            padding: 24,
            boxShadow: '0 30px 90px rgba(0, 0, 0, 0.95), 0 0 50px rgba(245, 158, 11, 0.45)',
            backdropFilter: 'blur(24px)',
            fontFamily: 'Inter, system-ui, sans-serif',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                backgroundColor: 'rgba(245, 158, 11, 0.2)',
                border: '1.5px solid #f59e0b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 22,
              }}
            >
              ⚠️
            </div>
            <div>
              <div style={{ color: '#fbbf24', fontSize: 18, fontWeight: 800 }}>
                Half-Sheet (A5) Limit Exceeded
              </div>
              <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600 }}>
                Smart Document Printing Safeguard
              </div>
            </div>
          </div>

          {/* Row Threshold Badge */}
          <div
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              borderRadius: 12,
              padding: '10px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
            }}
          >
            <span style={{ color: '#cbd5e1', fontSize: 13, fontWeight: 600 }}>
              Printed Line Items:
            </span>
            <span
              style={{
                color: '#fbbf24',
                fontSize: 13,
                fontWeight: 800,
                backgroundColor: 'rgba(245, 158, 11, 0.25)',
                padding: '3px 10px',
                borderRadius: 9999,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            >
              13 Rows / ~12 Max (+1 over)
            </span>
          </div>

          <p style={{ color: '#94a3b8', fontSize: 12.5, lineHeight: 1.5, margin: '0 0 18px 0' }}>
            This invoice contains 13 items. Half-sheet (A5) layout is optimized for up to 12 items. Printing on A5 will trigger a blank 2nd page overflow.
          </p>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: 12 }}>
            <div
              style={{
                flex: 1.2,
                backgroundColor: '#f59e0b',
                color: '#070a12',
                padding: '10px 18px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 800,
                textAlign: 'center',
                boxShadow: '0 4px 15px rgba(245, 158, 11, 0.4)',
              }}
            >
              Switch to Full-Sheet A4 →
            </div>
            <div
              style={{
                flex: 1,
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: '#cbd5e1',
                padding: '10px 18px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'center',
                border: '1px solid rgba(255, 255, 255, 0.15)',
              }}
            >
              Continue A5 Anyway
            </div>
          </div>
        </div>
      )}

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene2" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
