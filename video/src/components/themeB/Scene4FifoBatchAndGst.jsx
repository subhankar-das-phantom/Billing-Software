import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene4FifoBatchAndGst = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs (12-14 frame settling)
  const headerSpring = spring({ frame, fps, config: { damping: 14, stiffness: 220 } });
  const fifoSpring = spring({ frame: frame - 8, fps, config: { damping: 14, stiffness: 230 } });
  const radarSpring = spring({ frame: frame - 16, fps, config: { damping: 14, stiffness: 220 } });
  const gstSpring = spring({ frame: frame - 24, fps, config: { damping: 14, stiffness: 220 } });

  // Voice sync interactions: At frame 140 ("protected profit margins, and one-click GST tax slab reports"), pulse the export button
  const exportPulse = spring({ frame: frame - 140, fps, config: { damping: 10, stiffness: 260 } });
  const exportScale = 1 + (exportPulse > 0 && exportPulse < 1.4 ? Math.sin(exportPulse * Math.PI) * 0.08 : 0);

  // Subtle floating sway
  const floatY = Math.sin(frame * 0.04) * 4;

  const gstSlabs = [
    { slab: '0% Exempt', sales: '₹1,20,000', cgst: '₹0.00', sgst: '₹0.00', color: '#94a3b8' },
    { slab: '5% Essentials', sales: '₹4,50,000', cgst: '₹11,250', sgst: '₹11,250', color: '#10b981' },
    { slab: '12% Standard', sales: '₹6,80,000', cgst: '₹40,800', sgst: '₹40,800', color: '#38bdf8' },
    { slab: '18% Standard High', sales: '₹8,40,000', cgst: '₹75,600', sgst: '₹75,600', color: '#f59e0b' },
    { slab: '28% Luxury', sales: '₹2,10,000', cgst: '₹29,400', sgst: '₹29,400', color: '#f43f5e' },
  ];

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#05070e',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '30px 60px',
        boxSizing: 'border-box',
      }}
    >
      {/* Background Volumetric Cyan & Emerald Ambient Glow */}
      <div
        style={{
          position: 'absolute',
          top: '30%',
          right: '20%',
          width: 800,
          height: 600,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, rgba(6, 182, 212, 0.12) 40%, rgba(5, 7, 14, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Floating Micro-Particles */}
      {[...Array(16)].map((_, i) => {
        const px = ((i * 139) % width);
        const py = (((frame * 0.8 + i * 40) % height));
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
              backgroundColor: '#10b981',
              opacity: 0.3 + (Math.sin(frame * 0.1 + i) * 0.2),
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* Top Section: Automated FIFO Batch Split Allocation */}
      <div
        style={{
          width: '100%',
          maxWidth: 1400,
          borderRadius: 20,
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          border: '1.5px solid rgba(16, 185, 129, 0.45)',
          padding: '16px 24px',
          boxSizing: 'border-box',
          boxShadow: '0 20px 60px rgba(0, 0, 0, 0.8), 0 0 30px rgba(16, 185, 129, 0.2)',
          transform: `scale(${fifoSpring}) translateY(${floatY}px)`,
          opacity: fifoSpring,
          marginBottom: 20,
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 18 }}>📦</span>
            <span style={{ color: '#ffffff', fontSize: 16, fontWeight: 800 }}>
              Automated FIFO Batch Allocation
            </span>
            <span style={{ color: '#94a3b8', fontSize: 12 }}>
              Item: <b style={{ color: '#ffffff' }}>Amoxicillin 500mg</b> (Customer Requested: 30 Units)
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ backgroundColor: 'rgba(16, 185, 129, 0.2)', border: '1px solid rgba(16, 185, 129, 0.5)', borderRadius: 9999, padding: '3px 12px', color: '#10b981', fontSize: 11, fontWeight: 700 }}>
              ● 0s Dead Stock Risk
            </div>
            <div style={{ backgroundColor: 'rgba(56, 189, 248, 0.2)', border: '1px solid rgba(56, 189, 248, 0.4)', borderRadius: 9999, padding: '3px 12px', color: '#38bdf8', fontSize: 11, fontWeight: 700 }}>
              Gross Margin 34.2% Protected
            </div>
          </div>
        </div>

        {/* 2-Batch Auto-Split Visualization */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
          {/* Batch 1: Primary (Earliest Expiry) */}
          <div
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              border: '1.5px solid #10b981',
              borderRadius: 14,
              padding: '12px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ color: '#10b981', fontSize: 11, fontWeight: 800, backgroundColor: 'rgba(16, 185, 129, 0.2)', padding: '2px 8px', borderRadius: 4 }}>
                  BATCH #1 (FIFO PRIORITY)
                </span>
                <span style={{ color: '#ffffff', fontSize: 14, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
                  CS-881
                </span>
              </div>
              <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 4 }}>
                Expiry: <b style={{ color: '#fbbf24' }}>11/2026 (Earliest Stock)</b> • Cost: ₹72.50
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: '#10b981', fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace' }}>
                Qty: 20
              </div>
              <div style={{ color: '#86efac', fontSize: 11, fontWeight: 700 }}>Dispensed 1st</div>
            </div>
          </div>

          {/* Batch 2: Secondary Remainder */}
          <div
            style={{
              backgroundColor: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 14,
              padding: '12px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ color: '#38bdf8', fontSize: 11, fontWeight: 800, backgroundColor: 'rgba(56, 189, 248, 0.2)', padding: '2px 8px', borderRadius: 4 }}>
                  BATCH #2 (REMAINDER)
                </span>
                <span style={{ color: '#ffffff', fontSize: 14, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
                  CS-894
                </span>
              </div>
              <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 4 }}>
                Expiry: <b style={{ color: '#10b981' }}>04/2027 (Fresh Stock)</b> • Cost: ₹72.50
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: '#38bdf8', fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace' }}>
                Qty: 10
              </div>
              <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 600 }}>Split Auto-Assigned</div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Split: Expiry Radars on Left vs GST Slab Reports on Right */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1.35fr',
          gap: 20,
          width: '100%',
          maxWidth: 1400,
          zIndex: 20,
        }}
      >
        {/* LEFT: 30/60/90-DAY EXPIRY RADAR BANDS */}
        <div
          style={{
            height: 330,
            borderRadius: 20,
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            border: '1.5px solid rgba(56, 189, 248, 0.35)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.8)',
            padding: 20,
            boxSizing: 'border-box',
            transform: `scale(${radarSpring})`,
            opacity: radarSpring,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ color: '#ffffff', fontSize: 15, fontWeight: 800 }}>
                📡 Expiry Radar Watchdog
              </span>
              <span style={{ color: '#38bdf8', fontSize: 11, fontWeight: 700 }}>
                170 Batches Monitored
              </span>
            </div>

            {/* 4 Multi-Tier Radar Bands */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/* Band 1: 0-30 Days Critical Red */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', backgroundColor: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#ef4444' }} />
                  <span style={{ color: '#f87171', fontSize: 12, fontWeight: 700 }}>0–30 Days (Critical)</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ color: '#ffffff', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', fontSize: 12 }}>3 Items</span>
                  <span style={{ color: '#fca5a5', fontSize: 11, marginLeft: 8 }}>(₹14,200)</span>
                </div>
              </div>

              {/* Band 2: 31-60 Days Amber */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', backgroundColor: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.35)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                  <span style={{ color: '#fbbf24', fontSize: 12, fontWeight: 700 }}>31–60 Days (Warning)</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ color: '#ffffff', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', fontSize: 12 }}>7 Items</span>
                  <span style={{ color: '#fde68a', fontSize: 11, marginLeft: 8 }}>(₹32,800)</span>
                </div>
              </div>

              {/* Band 3: 61-90 Days Yellow */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', backgroundColor: 'rgba(234, 179, 8, 0.08)', border: '1px solid rgba(234, 179, 8, 0.3)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#eab308' }} />
                  <span style={{ color: '#fde047', fontSize: 12, fontWeight: 700 }}>61–90 Days (Notice)</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ color: '#ffffff', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', fontSize: 12 }}>12 Items</span>
                  <span style={{ color: '#fef08a', fontSize: 11, marginLeft: 8 }}>(₹58,400)</span>
                </div>
              </div>

              {/* Band 4: 90+ Days Safe Emerald */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', backgroundColor: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#10b981' }} />
                  <span style={{ color: '#86efac', fontSize: 12, fontWeight: 700 }}>90+ Days (Safe Stock)</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ color: '#ffffff', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', fontSize: 12 }}>148 Items</span>
                  <span style={{ color: '#bbf7d0', fontSize: 11, marginLeft: 8 }}>(₹8,92,000)</span>
                </div>
              </div>
            </div>
          </div>

          <div style={{ color: '#94a3b8', fontSize: 11, textAlign: 'center', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8 }}>
            Automatic early discount trigger on &lt;60 day batches
          </div>
        </div>

        {/* RIGHT: STATUTORY GST TAX SLAB REPORTS (GstReportPage.jsx) */}
        <div
          style={{
            height: 330,
            borderRadius: 20,
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            border: '1.5px solid rgba(16, 185, 129, 0.45)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.8)',
            padding: 20,
            boxSizing: 'border-box',
            transform: `scale(${gstSpring})`,
            opacity: gstSpring,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <span style={{ color: '#ffffff', fontSize: 15, fontWeight: 800 }}>
                  🏛️ Statutory GST Tax Slab Report
                </span>
                <span style={{ color: '#94a3b8', fontSize: 11, marginLeft: 8 }}>GSTR-1 Ready</span>
              </div>

              <div style={{ color: '#10b981', fontSize: 11, fontWeight: 700 }}>
                Total Taxable: ₹23,00,000
              </div>
            </div>

            {/* GST Slabs Table */}
            <div style={{ fontSize: 11 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr 1fr 1fr', color: '#64748b', fontWeight: 800, padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                <span>Tax Slab</span>
                <span style={{ textAlign: 'right' }}>Taxable Sales (₹)</span>
                <span style={{ textAlign: 'right' }}>CGST (₹)</span>
                <span style={{ textAlign: 'right' }}>SGST (₹)</span>
              </div>

              {gstSlabs.map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '130px 1fr 1fr 1fr',
                    color: '#e2e8f0',
                    fontWeight: 600,
                    padding: '6px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'Inter, sans-serif' }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: s.color }} />
                    <span style={{ color: s.color, fontWeight: 700 }}>{s.slab}</span>
                  </div>
                  <span style={{ textAlign: 'right' }}>{s.sales}</span>
                  <span style={{ textAlign: 'right', color: '#38bdf8' }}>{s.cgst}</span>
                  <span style={{ textAlign: 'right', color: '#38bdf8' }}>{s.sgst}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Export Action Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 10 }}>
            <div style={{ color: '#94a3b8', fontSize: 11 }}>
              Total GST Liability: <b style={{ color: '#10b981' }}>₹3,14,100.00</b> (Itemized Match)
            </div>

            <div
              style={{
                backgroundColor: '#10b981',
                color: '#070a12',
                padding: '8px 18px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 800,
                boxShadow: '0 4px 15px rgba(16, 185, 129, 0.4)',
                transform: `scale(${exportScale})`,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>📊</span>
              <span>1-Click Excel &amp; JSON Export</span>
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene4" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
