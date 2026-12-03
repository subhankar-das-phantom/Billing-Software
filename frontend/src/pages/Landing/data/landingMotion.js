import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

let pluginsRegistered = false;

export function ensureGsapPlugins() {
  if (!pluginsRegistered && typeof window !== 'undefined') {
    gsap.registerPlugin(ScrollTrigger);
    pluginsRegistered = true;
  }
}

export const MOTION_TOKENS = Object.freeze({
  easeExpoOut: 'power4.out',
  easeCrisp: 'power3.out',
  easeElastic: 'back.out(1.35)',
  durationFast: 0.16,
  durationStandard: 0.24,
  durationEmphasis: 0.34,
  staggerRow: 0.04,
});

/**
 * Attaches lightweight zero-re-render pointer physics onto an interactive paper/folio surface
 * via direct CSS custom properties (--tilt-x, --tilt-y, --shadow-x, --shadow-y, --spotlight-x, --spotlight-y).
 */
export function applyPointerRakingLight(e, isDisabled = false) {
  if (isDisabled || e.pointerType === 'touch') return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = (e.clientX - rect.left) / Math.max(1, rect.width);
  const py = (e.clientY - rect.top) / Math.max(1, rect.height);

  el.style.setProperty('--tilt-x', `${((0.5 - py) * 3.4).toFixed(2)}deg`);
  el.style.setProperty('--tilt-y', `${((px - 0.5) * 4.2).toFixed(2)}deg`);
  el.style.setProperty('--shadow-x', `${(6 - (px - 0.5) * 12).toFixed(1)}px`);
  el.style.setProperty('--shadow-y', `${(14 + (0.5 - py) * 8).toFixed(1)}px`);
  el.style.setProperty('--spotlight-x', `${(px * 100).toFixed(1)}%`);
  el.style.setProperty('--spotlight-y', `${(py * 100).toFixed(1)}%`);
}

export function resetPointerRakingLight(e) {
  const el = e.currentTarget;
  el.style.setProperty('--tilt-x', '0deg');
  el.style.setProperty('--tilt-y', '0deg');
  el.style.setProperty('--shadow-x', '6px');
  el.style.setProperty('--shadow-y', '16px');
}

/**
 * Interruptible GSAP micro-feedback for interactive specimen switches and mode toggles.
 */
export function animateSpecimenSettle(containerEl, shouldAnimate = true) {
  if (!shouldAnimate || !containerEl || typeof window === 'undefined') return;
  const rows = containerEl.querySelectorAll('[data-specimen-row]');
  if (!rows.length) {
    gsap.fromTo(
      containerEl,
      { opacity: 0.88, y: 4 },
      {
        opacity: 1,
        y: 0,
        duration: MOTION_TOKENS.durationFast,
        ease: MOTION_TOKENS.easeCrisp,
        overwrite: 'auto',
        clearProps: 'transform,opacity',
      }
    );
    return;
  }

  gsap.fromTo(
    rows,
    { opacity: 0.45, y: 6 },
    {
      opacity: 1,
      y: 0,
      duration: MOTION_TOKENS.durationStandard,
      stagger: MOTION_TOKENS.staggerRow,
      ease: MOTION_TOKENS.easeExpoOut,
      overwrite: 'auto',
      clearProps: 'transform,opacity',
    }
  );
}

/**
 * Scoped GSAP context lifecycle wrapper with automatic cleanup on unmount.
 */
export function createLandingContext(scopeRef, setupFn, shouldAnimate = true) {
  if (!shouldAnimate || !scopeRef?.current || typeof window === 'undefined') {
    return () => {};
  }
  ensureGsapPlugins();
  const ctx = gsap.context(() => {
    setupFn(gsap, ScrollTrigger);
  }, scopeRef.current);
  return () => ctx.revert();
}
