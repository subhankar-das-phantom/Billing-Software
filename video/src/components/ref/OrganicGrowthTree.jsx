import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { refTheme } from '../../refTheme';

export const OrganicGrowthTree = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Tree growth progress (frame 0 to 80)
  const growth = interpolate(frame, [5, 75], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: refTheme.easing.outExpo,
  });

  // Business Metric Nodes mapped to branch endpoints
  const metricNodes = useMemo(() => [
    {
      id: 'gst_total',
      title: 'GST Total Sales',
      value: '₹21,54,815.49',
      sub: '875 Invoices Verified',
      x: 480,
      y: 220,
      color: '#6366f1',
      popFrame: 35,
    },
    {
      id: 'slab_5',
      title: '5% GST Slab Share',
      value: '₹16,07,251.80',
      sub: '74.6% Volume • CGST/SGST Matched',
      x: 780,
      y: 180,
      color: '#2563eb',
      popFrame: 48,
    },
    {
      id: 'slab_0',
      title: '0% Nil-Rated Slab',
      value: '₹4,52,118.21',
      sub: '21.0% Volume Compliant',
      x: 1040,
      y: 240,
      color: '#0ea5e9',
      popFrame: 56,
    },
    {
      id: 'khata',
      title: 'Customer Khata Balance',
      value: '₹63,720.50',
      sub: 'Exact ₹0.00 Paisa Drift',
      x: 640,
      y: 420,
      color: '#10b981',
      popFrame: 42,
    },
    {
      id: 'active_inv',
      title: 'Active Invoices',
      value: '853 Active',
      sub: '22 Cancelled Audited',
      x: 360,
      y: 450,
      color: '#f59e0b',
      popFrame: 30,
    },
    {
      id: 'fifo_lots',
      title: 'FIFO Batches',
      value: '142 Lots',
      sub: 'Zero Expiry Wastage',
      x: 920,
      y: 460,
      color: '#e11d48',
      popFrame: 62,
    },
  ], []);

  // Cherry blossom petals particle system
  const petals = useMemo(() => {
    const list = [];
    for (let i = 0; i < 28; i++) {
      const baseX = (i * 73) % width;
      const speed = 1.2 + (i % 5) * 0.4;
      const size = 12 + (i % 4) * 4;
      const rotSpeed = 0.8 + (i % 3) * 0.5;
      list.push({ id: i, baseX, speed, size, rotSpeed });
    }
    return list;
  }, [width]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#faf7f0',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Background Soft Paper Texture Wash */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse at 50% 50%, rgba(254, 243, 199, 0.4) 0%, rgba(250, 247, 240, 1) 80%)',
          pointerEvents: 'none',
        }}
      />

      {/* Organic Tree Trunk & Branches SVG */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
        }}
        viewBox={`0 0 ${width} ${height}`}
      >
        <defs>
          <linearGradient id="barkGrad" x1="0%" y1="100%" x2="50%" y2="0%">
            <stop offset="0%" stopColor="#2c1a0e" />
            <stop offset="60%" stopColor="#452a16" />
            <stop offset="100%" stopColor="#633c20" />
          </linearGradient>
        </defs>

        {/* Root and Main Trunk Growing Upwards */}
        <path
          d={`M 140 ${height + 20} Q 180 800, 240 680 Q 300 560, 420 480 Q 520 420, 580 340`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={28 * growth}
          strokeLinecap="round"
          strokeDasharray="1000"
          strokeDashoffset={1000 * (1 - growth)}
        />

        {/* Secondary Branch: To GST Total Sales */}
        <path
          d={`M 420 480 Q 450 360, 480 235`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={16 * Math.max(0, (growth - 0.2) / 0.8)}
          strokeLinecap="round"
          strokeDasharray="400"
          strokeDashoffset={400 * Math.max(0, 1 - (growth - 0.2) / 0.8)}
        />

        {/* Secondary Branch: To 5% Slab */}
        <path
          d={`M 580 340 Q 680 260, 780 195`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={14 * Math.max(0, (growth - 0.3) / 0.7)}
          strokeLinecap="round"
          strokeDasharray="400"
          strokeDashoffset={400 * Math.max(0, 1 - (growth - 0.3) / 0.7)}
        />

        {/* Extended Branch: To 0% Nil-Rated */}
        <path
          d={`M 780 195 Q 920 190, 1040 250`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={10 * Math.max(0, (growth - 0.45) / 0.55)}
          strokeLinecap="round"
          strokeDasharray="400"
          strokeDashoffset={400 * Math.max(0, 1 - (growth - 0.45) / 0.55)}
        />

        {/* Lower Branch: To Khata */}
        <path
          d={`M 300 560 Q 480 500, 640 435`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={14 * Math.max(0, (growth - 0.25) / 0.75)}
          strokeLinecap="round"
          strokeDasharray="400"
          strokeDashoffset={400 * Math.max(0, 1 - (growth - 0.25) / 0.75)}
        />

        {/* Lower Left Branch: To Active Invoices */}
        <path
          d={`M 240 680 Q 280 560, 360 465`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={12 * Math.max(0, (growth - 0.15) / 0.85)}
          strokeLinecap="round"
          strokeDasharray="300"
          strokeDashoffset={300 * Math.max(0, 1 - (growth - 0.15) / 0.85)}
        />

        {/* Lower Right Branch: To FIFO Lots */}
        <path
          d={`M 640 435 Q 780 440, 920 470`}
          fill="none"
          stroke="url(#barkGrad)"
          strokeWidth={10 * Math.max(0, (growth - 0.4) / 0.6)}
          strokeLinecap="round"
          strokeDasharray="300"
          strokeDashoffset={300 * Math.max(0, 1 - (growth - 0.4) / 0.6)}
        />
      </svg>

      {/* Metric Node Badges Popping at Branch Tips */}
      {metricNodes.map((node) => {
        const isPopped = frame >= node.popFrame;
        const popSpring = spring({
          frame: frame - node.popFrame,
          fps,
          config: refTheme.spring.bouncy,
        });

        if (!isPopped) return null;

        return (
          <div
            key={node.id}
            style={{
              position: 'absolute',
              left: node.x - 110,
              top: node.y - 45,
              width: 220,
              backgroundColor: '#ffffff',
              borderRadius: 16,
              border: `1.5px solid ${node.color}55`,
              boxShadow: '0 16px 36px -8px rgba(58, 34, 17, 0.12), 0 0 0 1px rgba(0,0,0,0.04)',
              padding: '12px 16px',
              boxSizing: 'border-box',
              transform: `scale(${popSpring})`,
              opacity: popSpring,
              zIndex: 30,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
              <span style={{ color: '#64748b', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {node.title}
              </span>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: node.color,
                }}
              />
            </div>
            <div style={{ color: '#0f172a', fontSize: 18, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
              {node.value}
            </div>
            <div style={{ color: '#94a3b8', fontSize: 9.5, fontWeight: 600, marginTop: 2 }}>
              {node.sub}
            </div>
          </div>
        );
      })}

      {/* Floating Cherry Blossom Petals Particle System */}
      {petals.map((petal) => {
        const py = ((frame * petal.speed * 2.5 + petal.id * 40) % (height + 100)) - 50;
        const px = petal.baseX + Math.sin(frame * 0.05 + petal.id) * 35;
        const rot = frame * petal.rotSpeed;

        return (
          <div
            key={petal.id}
            style={{
              position: 'absolute',
              left: px,
              top: py,
              width: petal.size,
              height: petal.size * 0.75,
              borderRadius: '50% 50% 50% 0%',
              backgroundColor: '#fbcfe8',
              opacity: 0.65,
              transform: `rotate(${rot}deg)`,
              pointerEvents: 'none',
              filter: 'drop-shadow(0 2px 4px rgba(244, 114, 182, 0.2))',
            }}
          />
        );
      })}

      {/* Top Left Label: Monthly Operations Report */}
      <div
        style={{
          position: 'absolute',
          top: 60,
          left: 80,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          opacity: Math.min(1, frame / 20),
          zIndex: 40,
        }}
      >
        <div style={{ color: '#3a2211', fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>
          Monthly Operations Report
        </div>
        <div style={{ color: '#784d2b', fontSize: 13, fontWeight: 600 }}>
          Live Tax Slabs • Zero Discrepancy Reconciliation • 875 Invoices
        </div>
      </div>
    </div>
  );
};
