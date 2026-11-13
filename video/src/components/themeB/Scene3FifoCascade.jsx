import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { SparkleStar } from './SparkleStar';
import { KineticCaptions } from './KineticCaptions';

export const Scene3FifoCascade = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Snappy high-velocity entrance springs (12-14 frame settling)
  const khataSpring = spring({ frame, fps, config: { damping: 14, stiffness: 220 } });
  const closeoutSpring = spring({ frame: frame - 16, fps, config: { damping: 14, stiffness: 230 } });
  const balancePulse = spring({ frame: frame - 60, fps, config: { damping: 10, stiffness: 260 } });

  // Voice sync interactions: At frame 130 ("Automatic ledger reconciliation and instant daily cashier closeouts"), highlight closeout drawer
  const closeoutHighlight = spring({ frame: frame - 130, fps, config: { damping: 12, stiffness: 240 } });
  const closeoutScale = 1 + (closeoutHighlight > 0 && closeoutHighlight < 1.4 ? Math.sin(closeoutHighlight * Math.PI) * 0.05 : 0);

  // Subtle floating sway
  const floatY = Math.sin(frame * 0.04) * 4;

  const khataRows = [
    { date: '10-Nov-2026', ref: 'INV-1038', type: 'Invoice Debit', debit: '14,850.00', credit: '—', bal: '₹14,850.00 Dr' },
    { date: '11-Nov-2026', ref: 'NEFT-8831', type: 'Bank NEFT', debit: '—', credit: '14,850.00', bal: '₹0.00' },
    { date: '12-Nov-2026', ref: 'INV-1042', type: 'Invoice Debit', debit: '38,400.00', credit: '—', bal: '₹38,400.00 Dr' },
    { date: '13-Nov-2026', ref: 'UPI-9920', type: 'UPI Transfer', debit: '—', credit: '10,150.00', bal: '₹28,250.00 Dr' },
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
        justifyContent: 'center',
        padding: '0 60px',
      }}
    >
      {/* Background Volumetric Cyan & Emerald Ambient Glow */}
      <div
        style={{
          position: 'absolute',
          top: '25%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 900,
          height: 600,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(6, 182, 212, 0.16) 0%, rgba(16, 185, 129, 0.12) 40%, rgba(5, 7, 14, 0) 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Floating Micro-Particles */}
      {[...Array(16)].map((_, i) => {
        const px = ((i * 149) % width);
        const py = (((frame * 0.7 + i * 45) % height));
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
              backgroundColor: '#06b6d4',
              opacity: 0.3 + (Math.sin(frame * 0.1 + i) * 0.2),
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* 2-Column Split Stage: Customer Khata Ledger on Left vs Cashier Closeout Drawer on Right */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 40,
          width: '100%',
          maxWidth: 1480,
          perspective: 1200,
          transform: `translateY(${floatY}px)`,
          zIndex: 20,
        }}
      >
        {/* LEFT CARD: CUSTOMER KHATA STATEMENT (Exact Paisa Precision) */}
        <div
          style={{
            flex: 1.2,
            height: 510,
            borderRadius: 24,
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            border: '1.5px solid rgba(6, 182, 212, 0.45)',
            boxShadow: '0 30px 80px -15px rgba(0, 0, 0, 0.95), 0 0 35px rgba(6, 182, 212, 0.25)',
            backdropFilter: 'blur(20px)',
            padding: 24,
            boxSizing: 'border-box',
            transform: `scale(${khataSpring}) rotateY(6deg)`,
            opacity: khataSpring,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Header & Customer Title */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: 'rgba(6, 182, 212, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>
                  📖
                </div>
                <div>
                  <div style={{ color: '#ffffff', fontSize: 16, fontWeight: 800 }}>Customer Khata Statement</div>
                  <div style={{ color: '#94a3b8', fontSize: 11 }}>Mehta Pharmaceuticals &amp; Wholesalers</div>
                </div>
              </div>

              {/* Status Badge */}
              <div style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.4)', borderRadius: 9999, padding: '4px 12px', color: '#10b981', fontSize: 11, fontWeight: 700 }}>
                ● Real-Time Paisa Parity
              </div>
            </div>

            {/* KPI Cards: Net Due vs Credit Limit */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
              {/* Due Balance Card */}
              <div style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: 14, padding: '12px 14px' }}>
                <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 600 }}>Total Outstanding Due</div>
                <div style={{ color: '#f87171', fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  ₹28,250.00
                </div>
                <div style={{ color: '#fca5a5', fontSize: 10, fontWeight: 700, marginTop: 2 }}>Debit Balance (Dr)</div>
              </div>

              {/* Credit Limit */}
              <div style={{ backgroundColor: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: 14, padding: '12px 14px' }}>
                <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 600 }}>Approved Credit Limit</div>
                <div style={{ color: '#ffffff', fontSize: 20, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  ₹50,000.00
                </div>
                <div style={{ color: '#38bdf8', fontSize: 10, fontWeight: 700, marginTop: 2 }}>₹21,750.00 Available</div>
              </div>

              {/* Days Overdue */}
              <div style={{ backgroundColor: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 14, padding: '12px 14px' }}>
                <div style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 600 }}>Payment Health</div>
                <div style={{ color: '#fbbf24', fontSize: 20, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  98.4%
                </div>
                <div style={{ color: '#fbbf24', fontSize: 10, fontWeight: 700, marginTop: 2 }}>On-Time Settlement</div>
              </div>
            </div>

            {/* Ledger Transactions Table */}
            <div style={{ fontSize: 11 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '80px 85px 110px 1fr 1fr 1fr', color: '#64748b', fontWeight: 800, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                <span>Date</span>
                <span>Ref #</span>
                <span>Type</span>
                <span style={{ textAlign: 'right' }}>Debit (₹)</span>
                <span style={{ textAlign: 'right' }}>Credit (₹)</span>
                <span style={{ textAlign: 'right' }}>Balance (₹)</span>
              </div>

              {khataRows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '80px 85px 110px 1fr 1fr 1fr',
                    color: '#e2e8f0',
                    fontWeight: 600,
                    padding: '8px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: 11,
                  }}
                >
                  <span style={{ color: '#94a3b8', fontFamily: 'Inter, sans-serif' }}>{row.date}</span>
                  <span style={{ color: '#38bdf8' }}>{row.ref}</span>
                  <span style={{ color: '#cbd5e1', fontFamily: 'Inter, sans-serif' }}>{row.type}</span>
                  <span style={{ textAlign: 'right', color: row.debit !== '—' ? '#f87171' : '#64748b' }}>{row.debit}</span>
                  <span style={{ textAlign: 'right', color: row.credit !== '—' ? '#10b981' : '#64748b' }}>{row.credit}</span>
                  <span style={{ textAlign: 'right', color: '#ffffff', fontWeight: 800 }}>{row.bal}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Footer Ledger Parity Guarantee */}
          <div style={{ backgroundColor: 'rgba(30, 41, 59, 0.4)', borderRadius: 12, padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
            <span style={{ color: '#94a3b8' }}>
              Mathematical Invariant: Header KPI equals Ledger Balance down to <b>₹0.01 paisa</b>
            </span>
            <span style={{ color: '#10b981', fontWeight: 700 }}>Zero Truncation Guard Active</span>
          </div>
        </div>

        {/* RIGHT CARD: CASHIER DAILY CLOSEOUT DRAWER (DailyCloseoutPrintModal.jsx) */}
        <div
          style={{
            flex: 1,
            height: 510,
            borderRadius: 24,
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            border: '1.5px solid rgba(16, 185, 129, 0.45)',
            boxShadow: '0 30px 80px -15px rgba(0, 0, 0, 0.95), 0 0 35px rgba(16, 185, 129, 0.25)',
            backdropFilter: 'blur(20px)',
            padding: 24,
            boxSizing: 'border-box',
            transform: `scale(${closeoutSpring * closeoutScale}) rotateY(-6deg)`,
            opacity: closeoutSpring,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: 'rgba(16, 185, 129, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>
                  💰
                </div>
                <div>
                  <div style={{ color: '#ffffff', fontSize: 16, fontWeight: 800 }}>Cashier Daily Closeout</div>
                  <div style={{ color: '#94a3b8', fontSize: 11 }}>Shift #CLS-2026-11-13 • Terminal #02</div>
                </div>
              </div>

              <div style={{ backgroundColor: 'rgba(16, 185, 129, 0.2)', border: '1px solid rgba(16, 185, 129, 0.5)', borderRadius: 9999, padding: '4px 12px', color: '#10b981', fontSize: 11, fontWeight: 800 }}>
                ● Shift Reconciled
              </div>
            </div>

            {/* Total Intake Display */}
            <div
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                borderRadius: 16,
                padding: '16px 20px',
                marginBottom: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600 }}>Total Collected Intake</div>
                <div style={{ color: '#10b981', fontSize: 32, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', marginTop: 2 }}>
                  ₹70,550.00
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ color: '#38bdf8', fontSize: 12, fontWeight: 700 }}>46 Transactions</div>
                <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 2 }}>Zero Discrepancy</div>
              </div>
            </div>

            {/* Split Breakdown: Cash vs Digital */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              {/* Physical Cash */}
              <div style={{ backgroundColor: 'rgba(30, 41, 59, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 600 }}>Physical Cash in Drawer</div>
                <div style={{ color: '#ffffff', fontSize: 18, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 4 }}>
                  ₹48,250.00
                </div>
                <div style={{ color: '#10b981', fontSize: 11, fontWeight: 700, marginTop: 2 }}>68.4% of Total</div>
              </div>

              {/* Digital & Bank */}
              <div style={{ backgroundColor: 'rgba(30, 41, 59, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 600 }}>Digital &amp; Bank Intake</div>
                <div style={{ color: '#ffffff', fontSize: 18, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', marginTop: 4 }}>
                  ₹22,300.00
                </div>
                <div style={{ color: '#38bdf8', fontSize: 11, fontWeight: 700, marginTop: 2 }}>31.6% of Total</div>
              </div>
            </div>

            {/* Payment Method Breakdown List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', backgroundColor: 'rgba(15, 23, 42, 0.6)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ color: '#cbd5e1' }}>💵 Cash Currency Tally</span>
                <span style={{ color: '#ffffff', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700 }}>₹48,250.00</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', backgroundColor: 'rgba(15, 23, 42, 0.6)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ color: '#cbd5e1' }}>⚡ UPI Instant Transfer</span>
                <span style={{ color: '#ffffff', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700 }}>₹14,500.00</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', backgroundColor: 'rgba(15, 23, 42, 0.6)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ color: '#cbd5e1' }}>🏦 Bank NEFT / Cards</span>
                <span style={{ color: '#ffffff', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700 }}>₹5,800.00</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', backgroundColor: 'rgba(15, 23, 42, 0.6)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ color: '#cbd5e1' }}>📝 Clearing Cheque</span>
                <span style={{ color: '#ffffff', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700 }}>₹2,000.00</span>
              </div>
            </div>
          </div>

          {/* Action Button: Print Closeout Receipt */}
          <div
            style={{
              backgroundColor: '#10b981',
              color: '#070a12',
              padding: '12px 18px',
              borderRadius: 12,
              fontSize: 13,
              fontWeight: 800,
              textAlign: 'center',
              boxShadow: '0 8px 20px rgba(16, 185, 129, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <span>🖨️</span>
            <span>Print Cashier Daily Closeout Slip</span>
          </div>
        </div>
      </div>

      {/* Synchronized Kinetic Captions */}
      <KineticCaptions sceneId="vo-themeB-scene3" bottomOffset={26} />

      {/* Signature 4-Point Sparkle Star */}
      <SparkleStar />
    </div>
  );
};
