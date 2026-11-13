import { Easing } from 'remotion';

export const theme = {
  colors: {
    // Cinematic Midnight Slate Canvas & Surface Architecture
    canvas: '#0a0e17',
    canvasSubtle: '#0f172a',
    surface: 'rgba(15, 23, 42, 0.85)',
    bg: '#0a0e17', // Alias for canvas
    bgAlt: '#0f172a', // Alias for subtle panels
    cardBg: 'rgba(15, 23, 42, 0.85)',
    cardBgDark: 'rgba(15, 23, 42, 0.85)',
    cardBgGlass: 'rgba(15, 23, 42, 0.75)',
    windowHeader: '#1e293b',
    windowHeaderBorder: 'rgba(255, 255, 255, 0.15)',
    windowBg: '#0f172a',

    // Authentic Indian Tri-Color (Tiranga) & Bharat Enterprise Tokens
    saffron: '#f97316', // Warm Indian Saffron / Kesari
    saffronGlow: 'rgba(249, 115, 22, 0.35)',
    saffronBg: 'rgba(249, 115, 22, 0.14)',
    indiaGreen: '#10b981', // Emerald Growth Green
    greenGlow: 'rgba(16, 185, 129, 0.35)',
    indiaGreenBg: 'rgba(16, 185, 129, 0.14)',
    ashokaBlue: '#2563eb', // Royal Navy Core
    ashokaBlueGlow: 'rgba(37, 99, 235, 0.35)',
    ashokaBlueBg: 'rgba(37, 99, 235, 0.14)',
    white: '#ffffff',

    // Neutral Structure & High-Contrast Typography (Crisp on Dark Slate)
    textPrimary: '#f8fafc',
    textHeadings: '#ffffff',
    textSecondary: '#cbd5e1',
    textMuted: '#94a3b8',
    textBody: '#e2e8f0',
    border: 'rgba(255, 255, 255, 0.12)',
    borderLight: 'rgba(255, 255, 255, 0.18)',
    borderActive: '#3b82f6',
    borderTriColor: 'linear-gradient(135deg, rgba(249,115,22,0.6), rgba(255,255,255,0.25), rgba(16,185,129,0.6))',

    // Brand & Accents
    brandPrimary: '#3b82f6',
    brandGradientEnd: '#8b5cf6',
    brandDark: '#1d4ed8',
    primary: '#3b82f6',
    accent: '#8b5cf6',
    sky: '#38bdf8',
    skyBg: 'rgba(56, 189, 248, 0.14)',

    // Semantic Status Colors
    success: '#10b981',
    successBg: 'rgba(16, 185, 129, 0.14)',
    emerald: '#10b981',
    emeraldBg: 'rgba(16, 185, 129, 0.14)',

    warning: '#f59e0b',
    warningBg: 'rgba(245, 158, 11, 0.14)',
    amber: '#f59e0b',
    amberBg: 'rgba(245, 158, 11, 0.14)',

    critical: '#f43f5e',
    criticalBg: 'rgba(244, 63, 94, 0.14)',
    rose: '#f43f5e',
    roseBg: 'rgba(244, 63, 94, 0.14)',

    info: '#38bdf8',
    infoBg: 'rgba(56, 189, 248, 0.14)',

    // Cinematic Dark Shadows & Atmospheric Rims
    shadowCard: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
    shadowMockup: '0 25px 60px -12px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(255, 255, 255, 0.12)',
    deepShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8)',
    cardRimGlow: '0 0 25px rgba(37, 99, 235, 0.18)',
    glowSaffron: '0 0 35px rgba(249, 115, 22, 0.25)',
    glowGreen: '0 0 35px rgba(16, 185, 129, 0.25)',
    glowBlue: '0 0 35px rgba(37, 99, 235, 0.25)',
  },

  // Easing Curves
  ease: {
    out: Easing.bezier(0.16, 1, 0.3, 1),      // easeOutExpo — Entrances
    inOut: Easing.bezier(0.83, 0, 0.17, 1),   // easeInOutQuint — Camera & Ken Burns
    in: Easing.bezier(0.7, 0, 0.84, 0),       // Exits only
  },

  // Physics Spring Presets
  spring: {
    hero: { stiffness: 120, damping: 16, mass: 1 },        // Major scene entrances
    smooth: { stiffness: 90, damping: 20, mass: 1 },       // Large panels & backgrounds
    snappy: { stiffness: 170, damping: 18, mass: 0.7 },    // UI cards & toggles
    pop: { stiffness: 220, damping: 20, mass: 0.6 },       // Micro-interactions & badges
    bouncy: { stiffness: 140, damping: 18, mass: 0.9 },    // Controlled landing
    gentle: { stiffness: 80, damping: 20, mass: 1 },
    overshoot: { stiffness: 130, damping: 17, mass: 0.9 },
  },
};

// Aliases for compatibility
export const COLORS = theme.colors;
export const SPRING_PRESETS = theme.spring;
