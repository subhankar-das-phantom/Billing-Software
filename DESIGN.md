---
name: Bharat Enterprise
description: Physical archival cotton, ledger, twill, and graphite design system for Indian distribution billing, GST, FIFO stock, and Customer Khata.
colors:
  archival-paper: "#F3F1EB"
  cotton-folio: "#F8F6F1"
  twill-linen: "#EAE7DF"
  matte-graphite: "#202326"
  graphite-plate: "#272B2F"
  graphite-recessed: "#2F3439"
  carbon-ink: "#202326"
  folio-ink: "#ECEAE2"
  secondary-slate: "#53585E"
  muted-ash: "#595F66"
  oxidized-copper: "#9B451D"
  copper-hover: "#853A17"
  copper-ember: "#DE8A5E"
  steel-blueprint: "#1E4E79"
  steel-light: "#78A8D8"
  hairline-rule: "#D8D4CA"
  interactive-rule: "#888176"
typography:
  display:
    fontFamily: "'Bricolage Grotesque', 'Archivo', system-ui, sans-serif"
    fontSize: "clamp(2.15rem, 4.9vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.03
    letterSpacing: "-0.03em"
  section:
    fontFamily: "'Bricolage Grotesque', 'Archivo', system-ui, sans-serif"
    fontSize: "clamp(1.875rem, 3.6vw, 2.65rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  body:
    fontFamily: "'Archivo', 'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
  mono:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "0.02em"
rounded:
  none: "0px"
  sm: "2px"
spacing:
  xs: "0.5rem"
  sm: "1rem"
  md: "1.5rem"
  lg: "2.5rem"
  section-y: "4rem"
components:
  button-copper:
    backgroundColor: "{colors.oxidized-copper}"
    textColor: "#FFFFFF"
    rounded: "{rounded.sm}"
    padding: "10px 24px"
    height: "44px"
  button-copper-hover:
    backgroundColor: "{colors.copper-hover}"
  button-paper:
    backgroundColor: "{colors.cotton-folio}"
    textColor: "{colors.carbon-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 24px"
    height: "44px"
  button-paper-hover:
    backgroundColor: "{colors.twill-linen}"
---

## Overview

**Creative North Star: "Intaglio Fiscal Folio"**

Bharat Enterprise's public surface replaces card-stacked SaaS boxes and generic product screenshots with a physical publication aesthetic grounded in Indian statutory ledgers, Form 20B/21B pharmaceutical documents, and wholesale counter instruments. Every rule across [landing-editorial.css](frontend/src/pages/Landing/landing-editorial.css) stays strictly scoped inside `.be-folio-root` so authenticated ERP workspaces keep their own application palette untouched.

**Key Characteristics:**
- Alternates physical paper and textile stock bands across the scroll cadence: laid cotton stock, diagonal book-cloth twill, ruled accounting ledger paper, and dark matte mineral graphite.
- Uses zero generic UI screenshots (`ProductWindow`), blurry orbs, eyebrow kickers above section titles, or decorative grid counters.
- Grounds interactive specimens directly in verified billing, FIFO batch-splitting, A5 12-row capacity checking, and chronological Customer Khata modules.

## Colors

**The Restraint & Directional Contrast Rule.** Warm neutral surfaces (archival cotton `#F3F1EB` in light mode, matte graphite `#202326` in dark mode and dedicated hardware zones) carry crisp high-contrast ink (`#202326` / `#ECEAE2`). Oxidized copper (`#9B451D` light, `#DE8A5E` dark) owns primary calls-to-action, statutory seals, and key ledger alerts, while technical steel (`#1E4E79` light, `#78A8D8` dark) handles diagram vectors, CGST/SGST breakdowns, and keyboard focus rings.

All primary and secondary ink pairs measure above `5.21:1` (light) and `4.71:1` (dark) across `--be-bg`, `--be-surface`, and `--be-surface-muted`; interactive rules clear `3.12:1` under WCAG 1.4.11.

## Typography

**The Functional Trio Rule.** Display statements (`Bricolage Grotesque`, `700`) command page presence without serif stereotypes or gradient ink; body prose (`Archivo`, `400–600`) carries optical legibility at dense wholesale copy lengths; `JetBrains Mono` (`tabular-nums`) is reserved exclusively for GSTIN strings, HSN codes, batch lot numbers, Khata `(Dr)`/`(Cr)` columns, and Indian rupee totals (`en-IN`).

## Layout

Alternates asymmetrical layout anchors rather than repeating split columns:
- Hero (`HeroSection.jsx`) uses a single DOM tree reordered with CSS Grid (`lg:grid-cols-12`) so compact mobile viewports (`360x800`) see headline, specimen folio, and dual actions above the fold while desktop (`lg+`) positions a bottom-left display lead counterweighted off-grid right.
- Connected workflows (`WorkflowConduitSection.jsx`) run horizontally across an unbroken hairline conduit bar with station trace output below.
- Interactive laboratories (`BillingPrintAtelier.jsx` 5/7 vs `BatchFifoAtelier.jsx` 7/5) invert focal weight and alternate paper vs dark matte mineral graphite ground.
- Customer Khata (`KhataSpreadSection.jsx`) pairs an open two-page book spread (`4/8`) with `overflow-x-auto` data tables (`0px` page horizontal overflow from `320px` up).

## Elevation & Depth

**The Raking Corner Light Rule.** Physical panels avoid soft SaaS drop halos. Each `.be-folio-plate` sits atop baked `280x280` seamless heightfield `.webp` tiles (`/textures/paper-archival.webp`, `/textures/editorial-twill.webp`, `/textures/paper-ledger.webp`, `/textures/graphite-mineral.webp`) illuminated by a `135deg` upper-left radial highlight pool, top-left `1px` specular bevel, right stacked fore-edge rules (`.be-fore-edge`), and tight directional shadows. Desktop fine pointers map `--tilt-x/y` and `--spotlight-x/y` directly via CSS variables (`applyPointerRakingLight`) with zero React re-renders.

## Shapes

Sharp architectural tolerances (`rounded-sm` = `2px` on interactive controls, `0px` square table/register frames) reinforced by continuous `1px` hairline structural rules (`--be-border`) and `1px` high-contrast interactive boundaries (`--be-border-strong`). Accordion disclosures expand strictly along CSS Grid tracks (`0fr -> 1fr`) rather than animating layout heights.

## Components

- **`be-btn-copper` & `be-btn-paper`:** Minimum `44px` mobile touch target height, `touch-action: manipulation`, subtle `0.985` scale press feedback, crisp `:focus-visible` `2px solid var(--be-steel)` outline.
- **Interactive Spec Labs:** WAI-ARIA `tablist` / `tabpanel` (`HeroSection`, `WorkflowConduitSection`, `KhataSpreadSection`) with roving `tabIndex`, `ArrowLeft/ArrowRight/Home/End` keyboard support, and interruptible GSAP entrance stagger (`animateSpecimenSettle`).
- **Tariff Columns (`PricingSection`):** Hairline-divided 3-column commercial specification matrix (`Starter`, `Business` flagged with a `3px` solid copper top border, `Professional`) wired cleanly to `useSubscriptionPlansQuery`.

## Do's and Don'ts

**Do:**
- Do keep `.be-folio-root` isolated inside landing routes so global `index.css` ERP styles stay intact.
- Do label illustrative GST/FIFO/telemetry examples explicitly (`Illustrative sample`) and tie math straight to [specimenLogic.js](frontend/src/pages/Landing/data/specimenLogic.js) and [calculations.js](frontend/src/utils/calculations.js).
- Do honor `prefers-reduced-motion` immediately across GSAP timelines, CSS Grid accordions, and pointer tilt surfaces.

**Don't:**
- Don't add uppercase eyebrow labels above section headings, numbered section decorators (`01 / 02`), macOS window traffic dots, or glowing blur divs.
- Don't claim inter-state IGST on sales invoices or "immutable" audit logs anywhere in public copy.
- Don't replace baked WebP heightfields with runtime SVG `<feTurbulence>` noise filters or animate `height: auto`.
