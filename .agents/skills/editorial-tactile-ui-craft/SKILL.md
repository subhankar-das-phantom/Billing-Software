---
name: editorial-tactile-ui-craft
description: >-
  Elevates web applications (React, Next.js, Tailwind CSS) from flat digital layouts into
  tactile, art-directed physical publications with light-and-shadow material surfaces,
  zero-re-render pointer physics, mid-viewport GPU motion choreography, honest accessibility,
  and customized above-the-fold mobile ergonomics. Use when the user asks to upgrade UI/UX,
  replace flat white/black backgrounds with textured materials, add refined responsive animations,
  fix dark-mode color harmony, optimize mobile fold layout, or audit visual contrast and motion.
---

# Editorial Tactile UI/UX Craft

A portable system distilled from transforming a developer portfolio into a responsive, physical-material editorial publication across desktop (`1440px`), tablet (`768px`), and compact mobile (`360x800` / `375x667`).

**Core Design Thesis:** Avoid generic SaaS gradients, neon purple glows, floating glass blurs over every box, heavy UI card borders everywhere, and sterile `#FFFFFF` / `#000000` slabs. Replace them with **calibrated natural lighting**, **baked directional micro-textures**, **disciplined 3-color + 1 technical-hue hierarchy**, and **GPU-composited motion tuned separately for pointer and touch**.

---

## Mandatory Workflow

Follow these five stages in order whenever upgrading a project's UI/UX:

### Phase 1: Baseline Design Audit (Read Before Editing)
Inspect the target codebase before changing styles or components:
1. Identify existing color tokens, background rules, typography hierarchy (`sans` / `serif` / `mono`), shadows, border contrast, and theme toggle architecture.
2. Flag flat white/pure-black surfaces, low-contrast dark-mode accents (e.g., saturated blues/greens clashing on warm dark surfaces), sticky hover bugs on touch screens, bottom-edge scroll reveals that fire too late, and mobile above-the-fold pushdowns.
3. Map out existing interactive workflows that must be preserved untouched.

### Phase 2: Material Surface & Color System
Apply the physical material tokens and lighting rules documented in [Material Surfaces & Lighting Reference](./references/material-surfaces-and-lighting.md):
- Replace `#FFFFFF` / `#000000` with **Warm Archival Paper (`#F3F1EB`)** and **Matte Graphite (`#202326`)**.
- Enforce the **Three-Color Publication Identity + Reserved Technical Channel** (matte ink, paper/graphite ground, warm primary accent, plus ~170° separated slate-blue reserved strictly for technical diagrams/telemetry).
- Differentiate adjacent sections using distinct physical textures (baked seamlessly-tiled WebP heightfields at `260–320px`) layered under raking directional key-light gradients and top-left `inset` bevel highlights — never noisy CSS `feTurbulence` filters.
- Synchronize data visualizations (contribution heatmaps, charts, code blocks) so dark mode uses lightness-stepped warm/primary palettes instead of jarring high-saturation primaries.

### Phase 3: Adaptive Motion & Pointer Physics
Implement hardware-friendly animations from [Kinetic Motion & Mobile UX Reference](./references/kinetic-motion-and-mobile-ux.md):
- Use SSR-safe `useReducedMotion` + `useIsMobile` hooks via `useSyncExternalStore` to disable spring bounce on touch screens (`mobileCrisp` ease) while keeping subtle physics (`rubberDesktop` spring) on fine pointers.
- Tune visibility reveals (`useInViewOnce`) to trigger comfortably below viewport center (`rootMargin: "0px 0px -22% 0px"` mobile / `"-28%"` desktop) with automatic fallback if already scrolled past or at document bottom — never stranding elements at `opacity: 0`.
- Drive 3D cover tilt, directional cast shadows, and spotlight sheen using **direct DOM CSS variables (`--tilt-x`, `--tilt-y`, `--shadow-x`, `--shadow-y`)** — zero React re-renders per mouse move.
- Use CSS Grid `0fr -> 1fr` accordions instead of JS height animations, gate hover transforms inside `@media (hover: hover) and (pointer: fine)`, and include `touch-action: manipulation` on interactive controls.

### Phase 4: Mobile Fold, Navigation & Reading Ergonomics
Apply the responsive architecture patterns in [Mobile Architecture & Reading Reference](./references/mobile-architecture-and-reading.md):
- Reorder hero CSS Grid rows (`grid-row` placement without duplicating DOM/Canvas instances) so mobile (`< 1024px`) frames headline, concise thesis, signature interactive artwork/canvas, and side-by-side (`grid-cols-2`) CTAs **above the `360x800` fold**.
- Replace heavy desktop two-page spreads or hover-reveal plates with native snap-scrolling mobile rails (`handleRailScroll` + prev/next buttons) and single-column expandable drawers preserving focus (`preventScroll: true`), `#hash` URL state, `Escape`/`Arrow` keys, and scroll position (`savedScrollYRef`).
- Fix cross-route SPA scroll retention (`RouteScrollReset` + `data-scroll-behavior="smooth"` on Next.js 16+ `<html>`).
- Give clipboard actions explicit failure states (`Copied` only when promise resolves; `Copy blocked` when denied) and wrap dense code/tables in inner `overflow-x-auto` containers (`0px` page horizontal overflow).

### Phase 5: Visual & Mechanical QA Gate (Mandatory Before Done)
Do **not** declare UI/UX polish complete from source reads alone. Build the production bundle and verify rendered output:
1. Run static checks (`npx tsc --noEmit`, `npm run lint`, `npm run build`).
2. Execute headless browser checks across `360x800`, `375x667`, `768px`, and `1440x900` (Light & Dark themes + `prefers-reduced-motion: reduce`), or run the bundled verification template [verify-ui-craft.mjs](./scripts/verify-ui-craft.mjs).
3. Visually inspect rendered screenshots for texture visibility in light mode, contrast in dark mode, mobile above-the-fold framing, and zero horizontal overflow.

---

## Bundled Resources

- [Material Surfaces & Lighting Reference](./references/material-surfaces-and-lighting.md) — Color variables, shadow elevation stacks, section surface variety, and dual-theme syntax/chart alignment.
- [Kinetic Motion & Mobile UX Reference](./references/kinetic-motion-and-mobile-ux.md) — `useOptimizedAnimation`, mid-viewport IntersectionObserver fallback, CSS-variable pointer depth, canvas throttling, and reduced-motion rules.
- [Mobile Architecture & Reading Reference](./references/mobile-architecture-and-reading.md) — Mobile fold Grid reordering, accessible interactive shelves, scroll-reset pattern, and honest copy/touch ergonomics.
- [Starter Tokens & Motion CSS](./examples/starter-surfaces-and-motion.css) — Portable drop-in CSS custom properties, tactile button physics, Grid-row accordions, and reduced-motion overrides.
- [Playwright UI Verification Script](./scripts/verify-ui-craft.mjs) — Automated desktop/mobile overflow, fold height, dark-mode toggle, and reduced-motion audit template.
