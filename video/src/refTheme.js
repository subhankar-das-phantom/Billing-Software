import { Easing } from 'remotion';

export const refTheme = {
  colors: {
    // Scene 1: Dark technical obsidian canvas
    obsidianBg: '#080a0f',
    canvasBg: '#090b10',
    gridLines: 'rgba(255, 255, 255, 0.08)',
    signalCyan: '#38bdf8',
    signalGlow: 'rgba(56, 189, 248, 0.65)',
    signalAmber: '#f59e0b',
    signalRose: '#f43f5e',
    signalGreen: '#10b981',

    // Scene 2: 3D Radial Wheel
    radialHub: '#2563eb',
    radialHubGlow: 'rgba(37, 99, 235, 0.45)',
    radialCardBg: '#0f172a',
    cardDeck: [
      { id: 'billing', title: '15s GST Invoicing', stat: '₹38,400.00', sub: 'HSN 8528 • 12-Col Math', color: '#f97316', tag: 'BILLING' },
      { id: 'khata', title: 'Live Khata Ledger', stat: '₹0.00 Drift', sub: 'Auto Self-Healing Balance', color: '#10b981', tag: 'KHATA' },
      { id: 'fifo', title: 'FIFO Batch Engine', stat: 'Oldest-First', sub: 'Lot Depletion & Margin Guard', color: '#2563eb', tag: 'FIFO LOTS' },
      { id: 'expiry', title: '6-Bucket Expiry Radar', stat: '0 - 90d+ Horizons', sub: 'Critical Near-Expiry Alerts', color: '#e11d48', tag: 'EXPIRY' },
      { id: 'print', title: 'Universal Print Engine', stat: 'A4 / A5 / 3" POS', sub: 'Direct Browser Rasterization', color: '#8b5cf6', tag: 'PRINT' },
      { id: 'tokens', title: 'Public Token Links', stat: 'AES-256 GCM', sub: 'Zero-Login Verified Invoices', color: '#0ea5e9', tag: 'TOKENS' },
      { id: 'sharding', title: 'Multi-Tenant Shard', stat: '100% Isolated', sub: 'Tenant-Partitioned B-Trees', color: '#f59e0b', tag: 'SHARDING' },
      { id: 'gst', title: 'GST Slab Breakdown', stat: '₹21,54,815.49', sub: '875 Invoices • 0/5/18% Slabs', color: '#6366f1', tag: 'GST SLABS' },
      { id: 'purchase', title: 'Purchase Telemetry', stat: 'Inward GRN', sub: 'Vendor Order & Stock Sync', color: '#06b6d4', tag: 'PURCHASE' },
      { id: 'audit', title: 'Cryptographic Audit', stat: 'SHA-256 Chain', sub: 'Monotonic Event Log Stream', color: '#334155', tag: 'AUDIT' },
    ],

    // Scene 3: High-Key Coastal Horizon & Frosted Pill
    horizonSky: '#e0f2fe',
    horizonSea: '#bae6fd',
    frostedPillBg: 'rgba(255, 255, 255, 0.92)',
    frostedPillBorder: 'rgba(255, 255, 255, 0.85)',
    pillShadow: '0 24px 60px -12px rgba(15, 23, 42, 0.22)',
    submitBlue: '#2563eb',

    // Scene 4: Enterprise Cryptographic Telemetry (Deep Slate-950, Anti-Vibecoded)
    telemetryBg: '#020617',
    telemetryPanel: '#0b1120',
    telemetryBorder: 'rgba(56, 189, 248, 0.22)',
    telemetryText: '#e2e8f0',
    telemetryHeader: '#0ea5e9',
    voxelViolet: '#8b5cf6',
    voxelCyan: '#06b6d4',
    voxelEmerald: '#10b981',

    // Scene 5: Warm Organic Tree Canvas
    treeCanvas: '#faf7f0',
    treeTrunk: '#3a2211',
    treeBarkHighlight: '#5a381f',
    treeBadgeBg: '#ffffff',
    treeBadgeBorder: 'rgba(58, 34, 17, 0.12)',
    treeLeaf: '#22c55e',
    treeBlossom: '#f472b6',
    treePetalSoft: '#fce7f3',

    // Scene 6: Azure Sky & Floral Meadow
    skyTop: '#38bdf8',
    skyBottom: '#bfdbfe',
    meadowGreen: '#22c55e',
    ctaPrimary: '#2563eb',
    ctaText: '#ffffff',
  },

  spring: {
    hero: { stiffness: 120, damping: 18, mass: 0.9 },
    snappy: { stiffness: 180, damping: 18, mass: 0.7 },
    bouncy: { stiffness: 140, damping: 14, mass: 0.8 },
    gentle: { stiffness: 75, damping: 22, mass: 1.1 },
    smooth: { stiffness: 100, damping: 24, mass: 1 },
  },

  easing: {
    outExpo: Easing.bezier(0.16, 1, 0.3, 1),
    inOutQuad: Easing.bezier(0.45, 0, 0.55, 1),
    anticipate: Easing.bezier(0.36, 0, 0.66, -0.56),
  },

  soundCues: {
    scene1Wave: 'audio/sfx_curated/whooshes_cinematic_low_whoosh.wav',
    scene1Fracture: 'audio/sfx_curated/ui sound effects_ui_glitch_click.wav',
    scene1Pulse: 'audio/sfx_curated/pop_sweet_ui_open.wav',

    scene2Zoom: 'audio/sfx_curated/whooshes_smooth_like_a_butter_whoosh.wav',
    scene2Spin: 'audio/sfx_curated/gear_smooth_and_premium_gear.wav',
    scene2Latch: 'audio/sfx_curated/clicks_cinematic_click.wav',

    scene3Horizon: 'audio/sfx_curated/risers_smooth_riser.wav',
    scene3Typing: 'audio/sfx_curated/ui sound effects_ui_typing.wav',
    scene3Enter: 'audio/sfx_curated/ui sound effects_ui_enter.wav',
    scene3Money: 'audio/sfx_curated/money_cinematic_money_2.wav',

    scene4Whoosh: 'audio/sfx_curated/whooshes_cinematic_fast_whoosh.wav',
    scene4Tick: 'audio/sfx_curated/ui sound effects_ui_click_digital_03.wav',
    scene4Data: 'audio/sfx_curated/data collect_cinematic_data.wav',

    scene5TreeGrow: 'audio/sfx_curated/whooshes_cinematic_long_whoosh.wav',
    scene5Pop: 'audio/sfx_curated/pop_premium_and_smooth_pop.wav',

    scene6Riser: 'audio/sfx_curated/risers_premium_riser.wav',
    scene6Impact: 'audio/sfx_curated/clicks_cinematic_click.wav',
  },
};
