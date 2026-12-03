# Kinetic Motion Choreography, Pointer Physics & Mobile Optimization

Every motion pattern in this system obeys three engineering constraints:
1. **GPU-only properties (`transform`, `opacity`)** — zero width/height/top/left/box-shadow JS ticks.
2. **Hardware-tier separation** — spring physics on desktop pointers; brisk eased transitions on mobile; instant/static fallbacks under `prefers-reduced-motion: reduce`.
3. **Zero dead-zone Scroll Reveals** — elements never sit invisible (`opacity: 0`) waiting for bottom-pixel intersections.

---

## 1. SSR-Safe `useOptimizedAnimation` Hook

Use `useSyncExternalStore` instead of `useState` + `useEffect` when reading `(prefers-reduced-motion: reduce)` and mobile breakpoints so Next.js/React never flashes or throws hydration mismatch warnings:

```tsx
export const transitions = {
  instant: { duration: 0.1, ease: [0.22, 1, 0.36, 1] as const },
  fast: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const },
  standard: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
  emphasis: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const },
  slow: { duration: 0.48, ease: [0.16, 1, 0.3, 1] as const },
  rubberDesktop: { type: "spring" as const, stiffness: 380, damping: 26, mass: 0.7 },
  mobileCrisp: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const },
};

// Expose adaptiveSpring = isMobile ? transitions.mobileCrisp : transitions.rubberDesktop
```

---

## 2. Fixing Late-Triggering Scroll Reveals (`useInViewOnce`)

**The Bug in Default Framer/IntersectionObserver Usage:** Triggering an animation right when an element enters the bottom 1px of the viewport looks sluggish — users have to scroll to the very bottom edge to see content animate, or short final sections never reach threshold.

**The Fix (`-22%` to `-28%` Bottom Inset + Safety Fallbacks):**
- Configure `IntersectionObserver` with `rootMargin: "0px 0px -22% 0px"` on narrow mobile (`< 768px`) and `rootMargin: "0px 0px -28% 0px"` on desktop so animations trigger comfortably just below viewport center (~72–78% down the screen).
- Start revealed sections at subtle visible opacity (`opacity: 0.14`, small `y: 14–22px`, `scale: 0.986`) instead of invisible `opacity: 0`, so screenshots and fast scanners never hit blank voids.
- Run a passive scroll/mount safety check:
  - If `rect.top <= window.innerHeight * triggerLineRatio` -> reveal immediately (handles deep anchor links & Back/Forward jumps).
  - If user is within `28px` of document bottom (`window.scrollY + vh >= scrollHeight - 28`) and `rect.top < vh` -> reveal immediately (ensures footer sections always reveal on short viewports).
- Hero above-the-fold items (`MotionHeroItem`) MUST animate immediately on mount (`animate={{ opacity: 1, y: 0 }}`) and never wait for `IntersectionObserver`.

---

## 3. Zero-Re-Render Pointer Tilt, Directional Shadows & Spotlight Sheen

Calling React `setState` on `onPointerMove` causes 60–120fps component re-renders and stutters on mid-range CPUs. Instead, mutate CSS custom properties directly on `e.currentTarget.style` (desktop non-touch only):

```ts
const onCoverPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
  if (isReduced || isMobile) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = (e.clientX - rect.left) / Math.max(1, rect.width);
  const py = (e.clientY - rect.top) / Math.max(1, rect.height);
  el.style.setProperty("--tilt-x", `${((0.5 - py) * 4.0).toFixed(2)}deg`);
  el.style.setProperty("--tilt-y", `${((px - 0.5) * 4.8).toFixed(2)}deg`);
  el.style.setProperty("--shadow-x", `${(6 - (px - 0.5) * 14).toFixed(1)}px`);
  el.style.setProperty("--shadow-y", `${(14 + (0.5 - py) * 10).toFixed(1)}px`);
  el.style.setProperty("--spotlight-x", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--spotlight-y", `${(py * 100).toFixed(1)}%`);
};
```

Pair with `.book-cover-stage` inside `@media (hover: hover) and (pointer: fine)`:
- Card rotates around `perspective(1000px)`.
- Shadow shifts **away** from cursor side (`--shadow-x` inverse to `px`), simulating a real physical overhead lamp.
- A radial spotlight pseudo-element (`opacity: 0` -> `1` on hover) tracks `--spotlight-x / --spotlight-y`.

---

## 4. Pure-CSS High-Performance Motion Patterns

1. **Zero-JS Accordion Expand/Collapse:**
   Avoid animating `height: 0 -> auto`. Use CSS Grid tracks:
   ```css
   .accordion-content {
     display: grid;
     grid-template-rows: 0fr;
     transition: grid-template-rows 320ms var(--ease-standard), opacity 220ms var(--ease-standard);
     opacity: 0;
   }
   .accordion-content[data-open="true"] {
     grid-template-rows: 1fr;
     opacity: 1;
   }
   .accordion-inner {
     overflow: hidden;
     transform: translateY(-6px);
     transition: transform 320ms var(--ease-standard);
   }
   .accordion-content[data-open="true"] .accordion-inner {
     transform: translateY(0);
   }
   ```
2. **Staggered Column Cascade Without Motion Overhead (e.g., 52-week Heatmap):**
   Give each column an inline CSS index `--col-i` and flip a single `data-entered="true"` parent attribute so CSS cascades `transition-delay: calc(var(--col-i) * 4ms)` cleanly across 53 DOM nodes in one React render.
3. **Interactive Canvas Hygiene (`HeroDotMatrix` Pattern):**
   - Cap DPR (`Math.min(window.devicePixelRatio || 1, 2)`) — never render 3x/4x mobile retina pixels unnecessarily.
   - Use larger sampling step on desktop (`7px`) and tighter crisp step on compact mobile (`5px`), settling spring physics to zero CPU when idle, throttling passive ambient pulses to `~24fps` (`42ms`) ONLY while `IntersectionObserver` reports in-viewport visibility.
   - Always apply `className="touch-pan-y"` and ignore passive `pointerType === "touch"` moves (`handlePointerDown` triggers tap ripple on touch so vertical finger scrolling never jams!).
   - Observe dark/light root class changes via `MutationObserver` so Canvas palette repaints synchronously when toggled.
4. **Desktop Hover-Only Guard & Reduced Motion Reset:**
   Wrap `:hover` lift/underline transforms in `@media (hover: hover) and (pointer: fine)` and add global `@media (prefers-reduced-motion: reduce)` forcing `animation-duration: 0.01ms !important` and disabling sheen/spotlight pseudo-layers cleanly.
